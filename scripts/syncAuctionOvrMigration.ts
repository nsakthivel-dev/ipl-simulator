import { syncAllPlayerOvrsFromIntelligence } from '../server/services/ovrSyncService.js';
import { closeDb } from '../server/db/index.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const report = await syncAllPlayerOvrsFromIntelligence({ dryRun });
  console.log(JSON.stringify(report, null, 2));
  await closeDb();
}

main().catch((err) => {
  console.error('OVR migration failed:', err);
  process.exit(1);
});
