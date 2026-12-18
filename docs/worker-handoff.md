# Handoff for Claude in Chrome: Daylight's free fetch service

Paste everything below the line into Claude in Chrome.

---

You're helping me set up a free fetch service for my personal news reader,
Daylight. The reader is a GitHub repo (`david0524/daylight`) served on GitHub
Pages. The repo's `worker/` folder holds a small Cloudflare Worker that fetches
news pages for the reader. Cloudflare will deploy it straight from GitHub, so no
terminal is needed. There are three tasks. Work in a new tab, and do them in order.

**Ground rules**
- **Never type, read aloud, or repeat a password, API key or token yourself.**
  When a secret has to go into a field, click into the field, then stop and ask
  me to type or paste it. Wait for me to say "done" before you continue.
- Don't pay for anything, and don't enter card details. Everything here is on
  Cloudflare's **Free** plan. If a page asks for payment or a paid plan, stop
  and tell me.
- When Cloudflare asks for access to GitHub, give it access to **only** the
  `daylight` repository, not all repositories.
- Don't change any other setting. If a page doesn't look like what I describe
  below, stop and tell me what you see.

## 1. Sign in to Cloudflare

1. Open https://dash.cloudflare.com/.
2. If I'm signed in, go on to task 2.
3. If not, click **Sign up**. Click into the email and password fields and ask me
   to fill them in. Choose the **Free** plan if asked. If Cloudflare asks to add
   a website or domain, skip it: a domain isn't needed.
4. If Cloudflare sends me a verification email, ask me to confirm it, and wait
   until I say done.

## 2. Deploy the worker from GitHub

1. In the Cloudflare dashboard's left sidebar, open **Compute (Workers)** →
   **Workers & Pages**. (It may just say **Workers & Pages**.)
2. Click **Create** (or **Create application**). Choose **Import a repository**
   (it may say **Connect to Git** or **Continue with GitHub**).
3. Connect GitHub when asked. On GitHub's page, choose **Only select
   repositories**, pick `daylight`, and approve. If GitHub asks for my password or
   a code, ask me to enter it.
4. Back in Cloudflare, select the repository `david0524/daylight`, then fill in:
   - **Project name / Worker name:** `daylight-worker` (it must be exactly this).
   - **Production branch:** `main`
   - **Root directory** (may be under **Advanced settings** or **Build
     settings**): `worker`
   - **Build command:** leave empty.
   - **Deploy command:** `npx wrangler deploy` (leave it if already filled in).
   - Leave any environment variables empty. Don't add any.
5. Click **Create and deploy** (or **Deploy**). Wait for the build to finish. It
   takes a minute or two.
6. If the build fails, open its log and copy its last 30 lines to me word for word.
   Then stop.
7. When it succeeds, find the Worker's address. It looks like
   `https://daylight-worker.<something>.workers.dev`. Tell me the address.
8. Open that address followed by `/health` in a new tab, for example
   `https://daylight-worker.<something>.workers.dev/health`. Tell me what it shows.
   It should say `"ok":true` and `"service":"daylight-worker"`.

## 3. Put the address in the app

1. Open https://david0524.github.io/daylight/
2. Open the **Saved** tab. Scroll to the bottom and expand **Reading sources**.
3. In the **Fetch service** field (placeholder
   `https://daylight-worker.<you>.workers.dev`), type the worker's address from
   task 2, with no `/health` and no trailing slash. This isn't a secret, so you
   can type it yourself.
4. Click its **Save** button. Report the status line under it word for word.
5. Test it. In another tab, open https://www.aljazeera.com/news/ and copy the
   link of the newest story. Back in the app, close the panel, paste that link
   into the search box at the top, and press Enter. Report whether the story
   opened with its full text and pictures. If it didn't, report the lines under
   **METHOD LOG** word for word.

When you're done, give me:
- the worker's address;
- the `/health` result;
- the app's status line;
- the test result.
