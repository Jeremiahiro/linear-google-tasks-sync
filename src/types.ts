// ─── Sync action ──────────────────────────────────────────────────────────────

export type SyncAction = "active" | "waiting" | "complete" | "delete";

export interface StatusInfo {
  action: SyncAction;
  waitingLabel?: string;
}

// ─── Normalized Linear issue ──────────────────────────────────────────────────

export interface NormalizedIssue {
  id: string;
  identifier: string;
  title: string;
  url: string;
  priority: number;
  dueDate?: string;
  description?: string;
  stateName: string;
  stateType: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

export interface SyncConfig {
  linearApiKey: string;
  googleClientId: string;
  googleClientSecret: string;
  googleRefreshToken: string;
  /** How many days back to scan for completed/cancelled issues. Default: 7 */
  lookBackDays: number;
  /** Log actions without writing anything. Default: false */
  dryRun: boolean;
  /** Per-issue debug output. Default: false */
  debug: boolean;
  /** Log format. Default: "text" */
  logFormat: "text" | "json";
}

// ─── Sync result ──────────────────────────────────────────────────────────────

export interface SyncResult {
  created: number;
  updated: number;
  completed: number;
  deleted: number;
  skipped: number;
  failures: Array<{ identifier: string; error: string }>;
}
