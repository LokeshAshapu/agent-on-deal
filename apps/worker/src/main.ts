import * as path from 'node:path';
import { loadRootEnv } from '@aod/config/load-env';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@prisma/client';
import {
  dispatchExternalNotification,
  processAgentMatchingSweep,
  processCoreMatchExpiry,
  processListingLifecycleSweep,
  processUnitReservationExpiry,
  type NotificationDispatchJob,
} from './processors';

loadRootEnv({ appDir: path.resolve(__dirname, '..') });

async function bootstrap() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.error('REDIS_URL is required to start the AGENT ON DEAL BullMQ worker.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

  const lifecycleQueue = new Queue('listing-lifecycle', { connection });
  await lifecycleQueue.upsertJobScheduler(
    'hourly-lifecycle-sweep',
    { every: 60 * 60 * 1000 },
    { name: 'sweep' },
  );

  const lifecycleWorker = new Worker(
    'listing-lifecycle',
    async () => {
      const lifecycle = await processListingLifecycleSweep(prisma);
      const reservations = await processUnitReservationExpiry(prisma);
      return { ...lifecycle, ...reservations };
    },
    { connection },
  );

  const notificationWorker = new Worker<NotificationDispatchJob>(
    'notifications-dispatch',
    async (job) => dispatchExternalNotification(prisma, job.data),
    { connection, concurrency: 5 },
  );

  const mediaWorker = new Worker<{ propertyListingId: string; mediaId: string }>(
    'media-processing',
    async (job) => {
      await prisma.propertyMedia.updateMany({
        where: { id: job.data.mediaId, propertyListingId: job.data.propertyListingId },
        data: { processedStatus: 'READY' },
      });
      return { processed: true };
    },
    { connection },
  );

  const matchingQueue = new Queue('agent-matching', { connection });
  await matchingQueue.upsertJobScheduler(
    'periodic-matching-sweep',
    { every: 30 * 60 * 1000 },
    { name: 'recompute-matches', data: { triggeredByUserId: 'system-scheduler' } },
  );
  await matchingQueue.upsertJobScheduler(
    'core-match-expiry-sweep',
    { every: 60 * 1000 },
    { name: 'expire-core-matches', data: { triggeredByUserId: 'system-scheduler' } },
  );

  const matchingWorker = new Worker(
    'agent-matching',
    async (job) => {
      if (job.name === 'expire-core-matches') {
        return processCoreMatchExpiry(prisma);
      }
      return processAgentMatchingSweep(prisma);
    },
    { connection, concurrency: 1 },
  );

  console.log(
    'AGENT ON DEAL BullMQ workers started (listing-lifecycle, notifications-dispatch, media-processing, agent-matching)',
  );

  const shutdown = async () => {
    await Promise.all([
      lifecycleWorker.close(),
      notificationWorker.close(),
      mediaWorker.close(),
      matchingWorker.close(),
    ]);
    await Promise.all([lifecycleQueue.close(), matchingQueue.close()]);
    await connection.quit();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Worker startup failed:', err);
  process.exit(1);
});
