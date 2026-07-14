# Linear → Google Tasks Sync

Automatically mirrors your assigned Linear issues into a dedicated **"Linear Tasks"** list in Google Tasks. Runs every weekday morning at 7am UTC via GitHub Actions, keeping your daily task list current without manual effort.

---

## What it does

- Fetches all active Linear issues assigned to you across all pages (auto-paginated)
- Upserts each issue as a Google Task with priority label, status prefix, and due time
- Defaults undated in-progress tasks to **today** so they surface in your daily view
- Respects manual date moves — if you reschedule a task, the next sync won't reset it
- Marks Google Tasks complete when the Linear issue reaches a terminal state
- Deletes Google Tasks for cancelled or duplicate issues
- Sweeps orphaned tasks (cancelled/unassigned outside the lookback window)
- Fully idempotent — safe to run multiple times without creating duplicates

---

## Title format

```
[🔴 Urgent] ENG-123: Fix login bug
[🟠 High] ENG-456: Refactor auth module
⏳ Waiting: In Review — [🟡 Medium] ENG-789: Dashboard redesign
⏳ Waiting: Blocked — [🔵 Low] ENG-101: Export fix
```

---

## Status mapping

| Linear Status | Google Task status | Title prefix |
|---|---|---|
| Backlog / To Do | `needsAction` | *(none)* |
| In Progress | `needsAction` | *(none)* |
| Blocked | `needsAction` | `⏳ Waiting: Blocked —` |
| Internal QA | `needsAction` | `⏳ Waiting: Internal QA —` |
| Client Review | `needsAction` | `⏳ Waiting: Client Review —` |
| In Review | `needsAction` | `⏳ Waiting: In Review —` |
| Done / Shipped | `completed` | *(marked complete)* |
| Canceled / Duplicate | deleted | *(removed)* |

---

## Priority labels

| Priority | Label |
|---|---|
| Urgent | 🔴 Urgent |
| High | 🟠 High |
| Medium | 🟡 Medium |
| Low | 🔵 Low |
| No priority | *(omitted)* |

Tasks with no due date in Linear default to today so they always surface in your daily view. If you manually reschedule a task, the next sync will respect your date.

---

## Setup

### 1. Clone and install

```bash
git clone <repo-url>
cd linear-google-tasks-sync
npm install
cp .env.example .env
```

### 2. Linear API key

1. Go to **Linear → Settings → API → Personal API keys**
2. Create a new key and copy the value
3. Set `LINEAR_API_KEY` in your `.env`

### 3. Google Cloud project & Tasks API

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a new project (or use an existing one)
2. Enable the **Google Tasks API**: APIs & Services → Library → search "Tasks API" → Enable
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal if you're in a Workspace org)
   - Fill in app name and support email
   - Add scope: `https://www.googleapis.com/auth/tasks`
   - Add your Google account as a test user
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorised redirect URI: `https://developers.google.com/oauthplayground`
5. Copy the **Client ID** and **Client Secret** into your `.env`

### 4. Obtain a refresh token (one-time per user)

1. Go to [OAuth 2.0 Playground](https://developers.google.com/oauthplayground)
2. Click the gear icon (⚙️) → enable **"Use your own OAuth credentials"**
3. Enter your Client ID and Client Secret
4. In Step 1, find **Tasks API v1** and select `https://www.googleapis.com/auth/tasks`, then click **Authorize APIs**
5. Sign in with your Google account and grant access
6. In Step 2, click **Exchange authorization code for tokens**
7. Copy the **Refresh token** → set as `GOOGLE_REFRESH_TOKEN` in your `.env`

> The refresh token doesn't expire unless revoked or unused for 6 months (consumer accounts).

### 5. Run locally

```bash
npm run sync          # normal run
npm run sync:dry      # dry run — logs all actions, writes nothing (CLI flag, not an env var)
npm run sync:debug    # per-issue debug output (CLI flag, not an env var)
```

### 6. Set up GitHub Actions

In your GitHub repository, go to **Settings → Secrets and variables → Actions** and add these secrets:

| Secret | Value |
|---|---|
| `LINEAR_API_KEY` | Your Linear personal API key |
| `GOOGLE_CLIENT_ID` | OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth Client Secret |
| `GOOGLE_REFRESH_TOKEN` | The refresh token from Step 4 |

The workflow (`.github/workflows/sync.yml`) runs automatically at **7am UTC, Monday–Friday**. Trigger it manually any time from the **Actions** tab → **Run workflow**.

---

## Configuration

All settings are optional beyond the four required credentials. Set them in `.env` or as GitHub Actions secrets.

| Variable | Default | Description |
|---|---|---|
| `LOOK_BACK_DAYS` | `7` | Days back to scan for completed/cancelled issues |
| `SYNC_LOG_FORMAT` | `text` | Set to `json` for structured logging pipelines |

---

## Project structure

```
bin/
  sync.ts               # CLI entry point
src/
  types.ts              # Shared interfaces (SyncConfig, SyncResult, etc.)
  config.ts             # Env validation and config loading
  classifier.ts         # Pure functions: status, title, notes, date logic
  sync.ts               # Orchestrator — wires fetcher and writer
  linear/
    client.ts           # LinearFetcher — auth, paginated issue fetch
  google/
    tasks.ts            # TasksWriter — upsert, date override, orphan sweep
.github/
  workflows/
    sync.yml            # GitHub Actions cron workflow
```

---

## Adding a new team member

A Claude skill is included to walk new members through setup interactively. Install it from `skills/linear-sync-onboarding/` and ask Claude:

> "Set me up with the sync"

Claude will collect your credentials one at a time, validate each one, and generate your `.env` file. Much faster than reading through the setup steps manually.

If you prefer to set up manually: each team member needs their own Linear API key and Google OAuth refresh token. The Google Cloud project and OAuth app credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) can be shared. Follow steps 2–4 above.

For teams running this on GitHub Actions, use [Environments](https://docs.github.com/en/actions/deployment/targeting-different-deployment-environments/using-environments-for-deployment) to scope secrets per user, or run separate workflow jobs using a matrix.

---

## Out of scope (v1)

- Bi-directional sync (completing a Google Task does not update Linear)
- Slack notifications
- GitHub issues/PRs sync
