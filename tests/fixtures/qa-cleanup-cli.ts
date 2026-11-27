import { cleanupQaRecordsByTag, resetReservationForUnit } from './qa-cleanup';

async function main() {
  const [, , mode, tag, extra] = process.argv;
  if (mode === 'tag' && tag) {
    await cleanupQaRecordsByTag(tag);
    return;
  }
  if (mode === 'unit' && tag && extra) {
    await resetReservationForUnit(extra, tag);
    return;
  }
  throw new Error('Usage: qa-cleanup-cli.ts <tag|unit> <qaTag> [unitReference]');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
