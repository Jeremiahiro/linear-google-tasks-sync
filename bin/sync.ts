import { loadConfig } from "../src/config";
import { sync } from "../src/sync";

const config = loadConfig();

sync(config).then((result) => {
  process.exit(result.failures.length > 0 ? 1 : 0);
}).catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\n❌ Sync failed: ${msg}`);
  if (err instanceof Error && err.stack) console.error(err.stack);
  process.exit(1);
});
