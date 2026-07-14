import type { StatusInfo, SyncAction } from "./types";

// ─── Priority labels ──────────────────────────────────────────────────────────

export const PRIORITY_LABEL: Record<number, string> = {
  1: "🔴 Urgent",
  2: "🟠 High",
  3: "🟡 Medium",
  4: "🔵 Low",
};

// ─── Status classification ────────────────────────────────────────────────────

export function classifyStatus(
  statusName: string,
  stateType: string
): StatusInfo {
  const lower = statusName.toLowerCase();
  const type = stateType.toLowerCase();

  // State type is the primary signal for terminal states
  if (type === "completed") return { action: "complete" };
  if (type === "cancelled" || type === "canceled") return { action: "delete" };

  // Name-based classification for waiting / intermediate states
  if (lower === "duplicate") return { action: "delete" };
  if (lower === "blocked") return { action: "waiting", waitingLabel: "Blocked" };
  if (lower.includes("client review"))
    return { action: "waiting", waitingLabel: "Client Review" };
  if (lower.includes("review"))
    return { action: "waiting", waitingLabel: "In Review" };
  if (lower === "internal qa" || lower.includes("qa") || lower.includes("testing"))
    return { action: "waiting", waitingLabel: "Internal QA" };

  // Backlog, To Do, In Progress, Triage, etc.
  return { action: "active" };
}

// ─── Title builder ────────────────────────────────────────────────────────────

export function buildTitle(
  priority: number,
  identifier: string,
  issueTitle: string,
  statusInfo: StatusInfo
): string {
  const label = PRIORITY_LABEL[priority];
  const priorityPrefix = label ? `[${label}] ` : "";
  const core = `${priorityPrefix}${identifier}: ${issueTitle}`;

  if (statusInfo.action === "waiting" && statusInfo.waitingLabel) {
    return `⏳ Waiting: ${statusInfo.waitingLabel} — ${core}`;
  }
  return core;
}

// ─── Notes builder / parsers ──────────────────────────────────────────────────

const LINEAR_ID_MARKER = "linear-id:";
const SYNC_DUE_MARKER = "sync-due:";

export function buildNotes(
  linearId: string,
  syncDueDate: string,
  url: string,
  description: string | undefined
): string {
  const snippet = description?.slice(0, 200) ?? "";
  const descLine =
    snippet
      ? `\n\n${snippet}${(description?.length ?? 0) > 200 ? "…" : ""}`
      : "";
  return `${LINEAR_ID_MARKER}${linearId}\n${SYNC_DUE_MARKER}${syncDueDate}\n${url}${descLine}`;
}

export function extractLinearId(
  notes: string | null | undefined
): string | null {
  return extractMarker(notes, LINEAR_ID_MARKER);
}

export function extractSyncDue(
  notes: string | null | undefined
): string | null {
  return extractMarker(notes, SYNC_DUE_MARKER);
}

function extractMarker(
  notes: string | null | undefined,
  marker: string
): string | null {
  if (!notes) return null;
  const line = notes.split("\n").find((l) => l.startsWith(marker));
  return line ? line.slice(marker.length).trim() : null;
}
