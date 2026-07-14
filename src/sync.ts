import type { SyncConfig, SyncResult } from "./types";
import { LinearFetcher } from "./linear/client";
import { TasksWriter } from "./google/tasks";

// ─── sync() ───────────────────────────────────────────────────────────────────

export async function sync(config: SyncConfig): Promise<SyncResult> {
  const fetcher = new LinearFetcher(config);
  const writer = new TasksWriter(config);

  // Verify credentials before doing any work
  console.log("Verifying credentials…");
  const me = await fetcher.verify();
  await writer.verify();
  console.log(`✅ Linear: ${me.name} (${me.email})`);
  console.log("✅ Google Tasks: OK\n");

  if (config.dryRun) {
    console.log("⚠️  DRY RUN — no writes will be made\n");
  }

  // Fetch
  console.log("Fetching Linear issues…");
  const issues = await fetcher.fetchIssues();
  console.log(`Found ${issues.length} issues to process\n`);

  // Sync
  const result = await writer.sync(issues);

  // Summary
  const summary = `Sync complete — ${result.created} created, ${result.updated} updated, ${result.completed} completed, ${result.deleted} deleted, ${result.skipped} unchanged`;

  if (config.logFormat === "json") {
    console.log(JSON.stringify({ summary, ...result, ts: new Date().toISOString() }));
  } else {
    console.log(`\n${summary}`);
  }

  if (result.failures.length > 0) {
    console.error(`\n❌ ${result.failures.length} issue(s) failed to sync:`);
    for (const f of result.failures) {
      console.error(`   • ${f.identifier}: ${f.error}`);
    }
  }

  return result;
}
