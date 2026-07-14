import { LinearClient, Issue } from "@linear/sdk";
import type { NormalizedIssue, SyncConfig } from "../types";

// ─── LinearFetcher ────────────────────────────────────────────────────────────

export class LinearFetcher {
  private client: LinearClient;
  private config: SyncConfig;

  constructor(config: SyncConfig) {
    this.config = config;
    this.client = new LinearClient({ apiKey: config.linearApiKey });
  }

  // ── Auth check ──────────────────────────────────────────────────────────────

  async verify(): Promise<{ id: string; name: string; email: string }> {
    try {
      const me = await this.client.viewer;
      if (!me?.id) throw new Error("Empty viewer response");
      return { id: me.id, name: me.name, email: me.email };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`❌ Linear authentication failed: ${msg}`);
      console.error("   Check that LINEAR_API_KEY is a valid personal API key.");
      process.exit(1);
    }
  }

  // ── Fetch all assigned issues ───────────────────────────────────────────────

  async fetchIssues(): Promise<NormalizedIssue[]> {
    const me = await this.client.viewer;
    const lookbackDate = new Date(
      Date.now() - this.config.lookBackDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const [activeNodes, completedNodes, cancelledNodes] = await Promise.all([
      this.fetchAllPages((cursor) =>
        this.client.issues({
          filter: {
            assignee: { id: { eq: me.id } },
            state: { type: { nin: ["cancelled", "canceled", "completed"] } },
          },
          first: 100,
          after: cursor,
        })
      ),
      this.fetchAllPages((cursor) =>
        this.client.issues({
          filter: {
            assignee: { id: { eq: me.id } },
            state: { type: { eq: "completed" } },
            updatedAt: { gt: lookbackDate },
          },
          first: 100,
          after: cursor,
        })
      ),
      this.fetchAllPages((cursor) =>
        this.client.issues({
          filter: {
            assignee: { id: { eq: me.id } },
            state: { type: { in: ["cancelled", "canceled"] } },
            updatedAt: { gt: lookbackDate },
          },
          first: 100,
          after: cursor,
        })
      ),
    ]);

    const allIssues = [...activeNodes, ...completedNodes, ...cancelledNodes];
    return this.normalizeIssues(allIssues);
  }

  // ── Auto-paginate ───────────────────────────────────────────────────────────

  private async fetchAllPages(
    fetchFn: (cursor?: string) => Promise<{
      nodes: Issue[];
      pageInfo: { hasNextPage: boolean; endCursor?: string | null };
    }>
  ): Promise<Issue[]> {
    const all: Issue[] = [];
    let cursor: string | undefined;

    do {
      const page = await fetchFn(cursor);
      all.push(...page.nodes);
      cursor = page.pageInfo.hasNextPage
        ? (page.pageInfo.endCursor ?? undefined)
        : undefined;
    } while (cursor);

    return all;
  }

  // ── Normalize ───────────────────────────────────────────────────────────────

  private async normalizeIssues(issues: Issue[]): Promise<NormalizedIssue[]> {
    const normalized: NormalizedIssue[] = [];

    for (const issue of issues) {
      let state;
      try {
        state = await issue.state;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  ⚠ ${issue.identifier}: state fetch failed, skipping — ${msg}`);
        continue;
      }

      normalized.push({
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        url: issue.url,
        priority: issue.priority,
        dueDate: issue.dueDate ?? undefined,
        description: issue.description ?? undefined,
        stateName: state?.name ?? "Todo",
        stateType: state?.type ?? "started",
      });
    }

    return normalized;
  }
}
