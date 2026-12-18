# Handoff for Claude in Chrome: a working Jina key for Daylight

Paste everything below the line into Claude in Chrome.

---

You're helping me get a working Jina Reader key for my personal news reader,
Daylight, and put it in the three places that use it. My current key has run
out of balance. Work in a new tab, and do the tasks in order.

**Ground rules**
- **Never type, read aloud, or repeat an API key, password or card number
  yourself.** When a secret has to go into a field, click into the field, then
  stop and ask me to type or paste it. Wait for me to say "done" before you
  continue.
- **Don't pay for anything.** In task 1, find out what the options cost and stop
  at the checkout. I'll decide and pay myself.
- Don't change any other setting. If a page doesn't look like what I describe
  below, stop and tell me what you see.

## 1. Find out what a working key costs

1. Open https://jina.ai/reader. Find the API key section, or the dashboard
   page for my existing key if I'm signed in.
2. Tell me exactly which options it offers and what each costs:
   - topping up my existing key, with the smallest top-up amount and price;
   - any paid plan, with its price and what it includes;
   - anything else it offers.
3. Stop here. Wait for me to choose, or to say I've paid.
4. If I end up with a new key rather than a topped-up one, note that the
   remaining tasks need it. If I topped up the existing key, skip to task 4
   (the key is already in place everywhere).

## 2. Put the key in GitHub (only if it's a new key)

1. Open https://github.com/david0524/daylight/settings/secrets/actions
2. Click `JINA_API_KEY`, then **Update**. If it isn't listed, click **New
   repository secret** and name it `JINA_API_KEY`.
3. Click into the value field and ask me to paste the key. After I say done,
   save it.

## 3. Put the key in the fetch service and the app (only if it's a new key)

1. Open https://dash.cloudflare.com/ → **Workers & Pages** → `daylight-worker`
   → **Settings** → **Variables and Secrets**.
2. Click **Add**. Choose type **Secret**, name `JINA_API_KEY`, click into the
   value field and ask me to paste the key. After I say done, click **Deploy** (or
   **Save and deploy**).
3. Open https://david0524.github.io/daylight/ → **Saved** tab → expand
   **Reading sources**. Click into the **Reader key** field and ask me to paste
   the key. After I say done, click its **Save** button and report the status line
   word for word.

## 4. Check it

1. Open `https://daylight-worker.drudd524.workers.dev/health` and tell me what it
   shows. With the key added to the worker, it should say `"jinaKey":true`. If
   I only topped up, `false` is expected and fine.
2. In the app, paste this link into the search box at the top and press Enter:
   `https://www.politico.com/news/2026/12/18/trumps-top-aide-set-up-special-units-in-europe-to-deny-visa-applications`
   Tell me whether the story opened in full. If it didn't, report the lines under
   **METHOD LOG** word for word.

When you're done, give me:
- the options and prices from task 1, and what I chose;
- which tasks you did;
- the `/health` result;
- the app's status line;
- the Politico result.
