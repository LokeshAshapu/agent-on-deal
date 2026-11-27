import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;

  getClient(): Redis | null {
    if (process.env.SKIP_REDIS_CONNECT === 'true' || !process.env.REDIS_URL) {
      return null;
    }
    if (!this.client) {
      this.client = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        enableReadyCheck: false,
      });
      this.client.on('error', (err) => {
        this.logger.warn(`Redis connection warning: ${err.message}`);
      });
    }
    return this.client;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const client = this.getClient();
    if (!client) return null;
    try {
      const val = await client.get(key);
      return val ? (JSON.parse(val) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
    const client = this.getClient();
    if (!client) return;
    try {
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache write failure must never break authoritative database flows
    }
  }

  async del(key: string): Promise<void> {
    const client = this.getClient();
    if (!client) return;
    try {
      await client.del(key);
    } catch {
      // Ignore cache invalidation error when Redis is temporarily unavailable
    }
  }

  async ping(): Promise<'ok' | 'unconfigured' | 'down'> {
    if (!process.env.REDIS_URL) return 'unconfigured';
    const client = this.getClient();
    if (!client) return 'unconfigured';
    try {
      const res = await client.ping();
      return res === 'PONG' ? 'ok' : 'down';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
