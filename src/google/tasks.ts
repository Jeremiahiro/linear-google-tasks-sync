import { google, tasks_v1 } from "googleapis";
import type { NormalizedIssue, SyncConfig, SyncResult } from "../types";
import {
  classifyStatus,
  buildTitle,
  buildNotes,
  extractLinearId,
} from "../classifier";

const TASKS_LIST_NAME = "Linear Tasks";
const WRITE_DELAY_MS = 100; // avoid Google API quota bursts

// ─── TasksWriter ──────────────────────────────────────────────────────────────

export class TasksWriter {
  private tasks: ReturnType<typeof google.tasks>;
  private config: SyncConfig;

  constructor(config: SyncConfig) {
    this.config = config;

    const auth = new google.auth.OAuth2(
      config.googleClientId,
      config.googleClientSecret
    );
    auth.setCredentials({ refresh_token: config.googleRefreshToken });
    this.tasks = google.tasks({ version: "v1", auth });
  }

  // ── Auth check ──────────────────────────────────────────────────────────────

  async verify(): Promise<void> {
    try {
      await this.tasks.tasklists.list({ maxResults: 1 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`❌ Google Tasks authentication failed: ${msg}`);
      console.error(
        "   Check GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN."
      );
      console.error(
        "   The refresh token may have expired — re-run the OAuth flow to get a new one."
      );
      process.exit(1);
    }
  }

  // ── Main sync ───────────────────────────────────────────────────────────────

  async sync(issues: NormalizedIssue[]): Promise<SyncResult> {
    const result: SyncResult = {
      created: 0,
      updated: 0,
      completed: 0,
      deleted: 0,
      skipped: 0,
      failures: [],
    };

    const listId = await this.findOrCreateList();
    const existingTasks = await this.fetchAllTasks(listId);

    // Build lookup maps
    const byLinearId = new Map(
      existingTasks
        .map((t) => {
          const lid = extractLinearId(t.notes);
          return lid ? ([lid, t] as const) : null;
        })
        .filter((x): x is [string, tasks_v1.Schema$Task] => x !== null)
    );

    const byIdentifier = new Map(
      existingTasks
        .map((t: tasks_v1.Schema$Task) => {
          if (!t.title) return null;
          const match = t.title.match(/\b([A-Z]+-\d+)\b/);
          return match ? ([match[1], t] as const) : null;
        })
        .filter((x): x is [string, tasks_v1.Schema$Task] => x !== null)
    );

    const seenIds = new Set<string>();

    for (const issue of issues) {
      seenIds.add(issue.id);

      const statusInfo = classifyStatus(issue.stateName, issue.stateType);
      const today = new Date().toISOString().split("T")[0];

      // Determine due date (explicit Linear due date always wins)
      const existingTask = byLinearId.get(issue.id) ?? byIdentifier.get(issue.identifier);
      const dueDate = this.resolveDueDate(issue, existingTask, today);
      const syncDue = dueDate ? dueDate.split("T")[0] : today;

      const title = buildTitle(issue.priority, issue.identifier, issue.title, statusInfo);
      const notes = buildNotes(issue.id, syncDue, issue.url, issue.description);

      if (this.config.debug) {
        console.log(
          `  [DEBUG] ${issue.identifier} | state: "${issue.stateName}" | type: "${issue.stateType}" | action: ${statusInfo.action} | existing: ${existingTask ? "found" : "NOT FOUND"}`
        );
      }

      try {
        await this.upsert(
          listId,
          issue,
          existingTask ?? null,
          statusInfo,
          title,
          notes,
          dueDate,
          result
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.warn(`${issue.identifier}: Google Tasks error — ${msg}`);
        result.failures.push({ identifier: issue.identifier, error: `google tasks: ${msg}` });
      }

      await delay(WRITE_DELAY_MS);
    }

    // Orphan sweep
    for (const [linearId, task] of byLinearId) {
      if (seenIds.has(linearId) || !task.id) continue;
      try {
        if (!this.config.dryRun) {
          await this.tasks.tasks.delete({ tasklist: listId, task: task.id });
        }
        this.log(`  - orphan removed: ${task.title ?? linearId}`);
        result.deleted++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.warn(`orphan delete failed (${linearId}): ${msg}`);
      }
      await delay(WRITE_DELAY_MS);
    }

    return result;
  }

  // ── Upsert logic ─────────────────────────────────────────────────────────────

  private async upsert(
    listId: string,
    issue: NormalizedIssue,
    existing: tasks_v1.Schema$Task | null,
    statusInfo: ReturnType<typeof classifyStatus>,
    title: string,
    notes: string,
    dueDate: string | undefined,
    result: SyncResult
  ): Promise<void> {
    const { action } = statusInfo;

    if (!existing) {
      if (action === "delete") {
        result.skipped++;
        return;
      }
      if (!this.config.dryRun) {
        await this.tasks.tasks.insert({
          tasklist: listId,
          requestBody: {
            title,
            notes,
            due: dueDate,
            status: action === "complete" ? "completed" : "needsAction",
          },
        });
      }
      this.log(`  + ${issue.identifier}: created${this.config.dryRun ? " [DRY RUN]" : ""}`);
      result.created++;
      return;
    }

    const taskId = existing.id!;

    if (action === "delete") {
      if (!this.config.dryRun) {
        await this.tasks.tasks.delete({ tasklist: listId, task: taskId });
      }
      this.log(`  - ${issue.identifier}: deleted (cancelled)${this.config.dryRun ? " [DRY RUN]" : ""}`);
      result.deleted++;
      return;
    }

    if (action === "complete") {
      if (existing.status !== "completed") {
        if (!this.config.dryRun) {
          await this.tasks.tasks.patch({
            tasklist: listId,
            task: taskId,
            requestBody: { status: "completed", title, notes, due: dueDate },
          });
        }
        this.log(`  ✓ ${issue.identifier}: marked complete${this.config.dryRun ? " [DRY RUN]" : ""}`);
        result.completed++;
      } else {
        result.skipped++;
      }
      return;
    }

    // Active / waiting — check if update needed
    const needsUpdate =
      existing.title !== title ||
      existing.notes !== notes ||
      existing.due !== dueDate ||
      existing.status !== "needsAction";

    if (needsUpdate) {
      if (!this.config.dryRun) {
        await this.tasks.tasks.patch({
          tasklist: listId,
          task: taskId,
          requestBody: { status: "needsAction", title, notes, due: dueDate },
        });
      }
      this.log(`  ~ ${issue.identifier}: updated${this.config.dryRun ? " [DRY RUN]" : ""}`);
      result.updated++;
    } else {
      result.skipped++;
    }
  }

  // ── Due date resolution ───────────────────────────────────────────────────
  // Rules:
  //   1. Explicit Linear due date always wins.
  //   2. If the existing task has a future date (manual move or prior sync),
  //      keep it — only overdue/today tasks get reset to today.
  //   3. No date or past/today date → default to today.

  private resolveDueDate(
    issue: NormalizedIssue,
    existing: tasks_v1.Schema$Task | null | undefined,
    today: string
  ): string | undefined {
    const { action } = classifyStatus(issue.stateName, issue.stateType);

    if (action === "complete" || action === "delete") return undefined;

    // Explicit Linear due date always wins
    if (issue.dueDate) return `${issue.dueDate}T00:00:00.000Z`;

    // Keep any future date (user-moved or previously synced)
    if (existing?.due) {
      const currentDate = existing.due.split("T")[0];
      if (currentDate > today) return `${currentDate}T00:00:00.000Z`;
    }

    // Past, today, or no date — reset to today
    return `${today}T00:00:00.000Z`;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async findOrCreateList(): Promise<string> {
    const { data } = await this.tasks.tasklists.list({ maxResults: 100 });
    const existing = (data.items ?? []).find((l) => l.title === TASKS_LIST_NAME);
    if (existing?.id) return existing.id;

    const created = await this.tasks.tasklists.insert({
      requestBody: { title: TASKS_LIST_NAME },
    });
    if (!created.data.id) throw new Error("Failed to create task list");
    this.log(`Created task list: "${TASKS_LIST_NAME}"`);
    return created.data.id;
  }

  private async fetchAllTasks(listId: string): Promise<tasks_v1.Schema$Task[]> {
    const all: tasks_v1.Schema$Task[] = [];
    let pageToken: string | undefined;

    do {
      const res = await this.tasks.tasks.list({
        tasklist: listId,
        showCompleted: true,
        showHidden: true,
        maxResults: 100,
        pageToken,
      });
      all.push(...(res.data.items ?? []));
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);

    return all;
  }

  private log(msg: string): void {
    if (this.config.logFormat === "json") {
      console.log(JSON.stringify({ msg, ts: new Date().toISOString() }));
    } else {
      console.log(msg);
    }
  }

  private warn(msg: string): void {
    if (this.config.logFormat === "json") {
      console.warn(JSON.stringify({ level: "warn", msg, ts: new Date().toISOString() }));
    } else {
      console.warn(`  ⚠ ${msg}`);
    }
  }
}

// ─── Utility ──────────────────────────────────────────────────────────────────

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
