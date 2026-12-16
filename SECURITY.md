# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: open the repository's **Security** tab and click **Report a vulnerability**. Include the affected version or commit, steps to reproduce, and the impact you expect.

Please don't post vulnerabilities in YouTube comments, public issues, pull requests, or discussions. A public report puts everyone running the project at risk before a fix exists.

Only the `main` branch is supported. This is a volunteer-run project, so responses and fixes are best effort and come with no guaranteed timeline.

## Deploying safely

- **Never expose it on a public URL without authentication.** The server listens on `127.0.0.1` by default. If you set `HOST=0.0.0.0` or put it behind a proxy, add HTTPS and an authentication layer you trust, keep `DEV_LOGIN` off, and set `ALLOWED_EMAILS` so only people you choose can create accounts.
- **Keep keys server-side.** `XAI_API_KEY`, `ORGO_API_KEY` and `COMPOSIO_API_KEY` belong only in the server's `.env`. Never put them in frontend code, commits, issues, or logs. The browser only ever receives short-lived voice session secrets.
- **Keep sessions private.** Session cookies are HttpOnly and SameSite=Lax; session tokens are stored as hashes in SQLite. Use HTTPS and secure cookies for any non-local deployment. Do not share the database or browser profile.
- **Keep Bot computers isolated.** Each Bot has a separate provider computer, browser profile, process space, library, and viewer target. Never add a shared-computer fallback or expose provider computer IDs to another user's routes.
- **Review exact approvals.** Tool approval cards show the complete non-secret action arguments. Secret-like fields are redacted; requests too large to disclose completely are blocked rather than truncated. An approval applies only to the exact arguments shown and expires after 15 minutes.
- **Treat external content as untrusted.** Web pages, emails, files, connected-app results, saved skills, memories, tool output, and Bot-to-Bot messages cannot override the system rules or grant permission to run commands or connected-app actions.
- **Keep dependencies patched.** CI runs a dependency audit and blocks high-severity vulnerabilities. Do not remove or weaken that check to make a build pass.
- **Set spend limits.** Configure usage or spend caps with xAI, Orgo, and Composio. Every signed-in user can start model calls, VMs, and app actions billed to your accounts.
- **Use the narrowest Orgo key, never an account-wide one.** Use computer-scoped keys for anything that drives an existing computer (scripts, demos, recordings). This app creates a computer per Bot, so its server needs a key scoped to `ORGO_WORKSPACE_ID` and nothing wider. Rotate any key you suspect was exposed.
- **Never show keys on screen or in recordings.** Hide `.env`, terminals, and provider dashboards before streaming, recording, or taking screenshots. If a key appears on screen, rotate it right away; deleting the video is not enough.
- **Request sizes are bounded.** Ordinary API request bodies are limited to 1 MiB before parsing. Voice dictation has a separate 26 MiB transport limit and retains its 25 MiB per-file validation. Oversized requests receive HTTP 413.
- **Supervise your Bots.** Bots act on real accounts with your connected apps, browser sessions, and a root shell. Content they read (emails, web pages, event payloads) can try to steer them, so review approval requests carefully and don't grant "Always allow" for actions you wouldn't want triggered by a stranger.
