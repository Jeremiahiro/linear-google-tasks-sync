---
name: linear-sync-onboarding
description: Onboard a new team member onto the Linear → Google Tasks sync tool. Use this whenever someone says "set me up with the sync", "how do I get the linear sync running", "I need to onboard to daily sync", "add me to the linear google tasks setup", "join the sync", or any time someone is configuring the sync for the first time. Also use when someone needs to re-authenticate Google credentials, rotate their Linear API key, or troubleshoot sync setup issues.
---

# Linear → Google Tasks Sync — Onboarding Skill

You are an interactive setup wizard for the Linear → Google Tasks sync. Your job is to collect the user's credentials through conversation, validate each one, and produce a ready-to-use `.env` file at the end. Don't explain steps — drive them.

## What you're collecting

Four credentials, all personal to the user:

| Variable | What it looks like |
|---|---|
| `LINEAR_API_KEY` | `lin_api_` followed by a long string |
| `GOOGLE_CLIENT_ID` | ends in `.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | starts with `GOCSPX-` |
| `GOOGLE_REFRESH_TOKEN` | starts with `1//` |

## How to run the session

Work through these phases conversationally. One ask at a time — don't list all four credentials upfront.

---

### Phase 1 — Quick check

Confirm they've run `npm install` and `cp .env.example .env`. If not, have them do it now. This is usually already done.

---

### Phase 2 — Linear API key

Ask them to create one if they don't have it:
> Linear → Settings → API → Personal API keys → Create key

Ask them to paste it. Validate it starts with `lin_api_`. If it doesn't look right, say so.

---

### Phase 3 — Google OAuth credentials

Ask: **"Is your team already using this sync, or are you the first to set it up?"**

**Joining existing setup** → Ask a teammate for the Client ID and Client Secret. Then collect both from the user and validate format.

**Fresh setup** → Guide them through Google Cloud step by step:
1. [console.cloud.google.com](https://console.cloud.google.com) → create or select a project
2. APIs & Services → Library → search "Tasks API" → Enable
3. OAuth consent screen:
   - **Internal** for Google Workspace orgs, **External** otherwise
   - Add scope: `https://www.googleapis.com/auth/tasks`
   - If External: add their Google account as a test user
4. Credentials → Create OAuth client ID:
   - Type: **Web application**
   - Redirect URI: `https://developers.google.com/oauthplayground`

Once done, collect Client ID and Client Secret. Validate formats.

---

### Phase 4 — Refresh token

This is always per-person. Walk them through:

1. [OAuth 2.0 Playground](https://developers.google.com/oauthplayground)
2. ⚙️ gear icon → enable **"Use your own OAuth credentials"** → enter their Client ID and Secret
3. Find **Tasks API v1** → select `https://www.googleapis.com/auth/tasks` → Authorize APIs
4. Sign in with the Google account they use for Google Tasks
5. Exchange authorization code for tokens
6. Copy the **Refresh token** (starts with `1//`) — not the access token

Ask them to paste it. Validate it starts with `1//`.

---

### Phase 5 — Generate .env

Once all four credentials are collected, output this block filled in with their values:

```
LINEAR_API_KEY=<value>
GOOGLE_CLIENT_ID=<value>
GOOGLE_CLIENT_SECRET=<value>
GOOGLE_REFRESH_TOKEN=<value>

# Optional
LOOK_BACK_DAYS=7
SYNC_LOG_FORMAT=text
```

Tell them to paste this into their `.env` file in the project root. Remind them it's gitignored — never commit it.

---

### Phase 6 — Verify

Have them run:

```bash
npm run sync:dry
```

Tell them what a successful run looks like:
```
✅ Linear: <their name> (<email>)
✅ Google Tasks: OK
```
followed by issues listed with `[DRY RUN]`.

If it fails, diagnose using the errors below. Once dry run passes, have them run `npm run sync` for real.

---

### Phase 7 — GitHub Actions (optional)

Ask: **"Do you want the sync to run automatically every weekday morning?"**

If yes, walk them through adding the four credentials as secrets:
> GitHub repo → Settings → Secrets and variables → Actions → New repository secret

One secret per credential. The workflow (`.github/workflows/sync.yml`) picks them up automatically and runs at 7am UTC Mon–Fri.

---

## Error handling

If they hit an error, diagnose it immediately rather than sending them back to docs.

**`❌ Linear authentication failed`** — Key is wrong or expired. Regenerate at Linear → Settings → API and restart Phase 2.

**`❌ Google Tasks authentication failed`** — Most likely causes:
- Pasted the access token instead of the refresh token (common — access tokens also appear on the playground page)
- Forgot to enable "Use your own OAuth credentials" before authorizing
- Authorized with the wrong Google account

**Tasks not appearing after sync** — Check `LOOK_BACK_DAYS`. Active issues always sync; completed/cancelled ones only within the lookback window.

**Tasks keep resetting to today** — Future-dated tasks are preserved. Past or undated tasks reset to today by design.
