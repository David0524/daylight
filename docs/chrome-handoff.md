# Handoff for Claude in Chrome: Daylight keys

Paste everything below the line into Claude in Chrome.

---

You're helping me finish setting up my personal news reader, Daylight. It's a
GitHub repo (`david0524/daylight`) whose build runs on GitHub Actions and
publishes to GitHub Pages. There are three tasks. Work in a new tab, and do
them in order.

**Ground rules**
- **Never type, read aloud, or repeat a passphrase or API key yourself.** When a
  secret has to go into a field, click into the field, then stop and ask me to
  type or paste it. Wait for me to say "done" before you continue.
- Don't pay for anything. If a step needs a payment, stop at the checkout and
  hand it to me.
- Don't change any other repo setting, secret or workflow. If a page doesn't
  look like what I describe below, stop and tell me what you see.

## 1. Add the `SEAL_KEY` repository secret

1. Open https://github.com/david0524/daylight/settings/secrets/actions
   (I'm signed in to GitHub. If you get a sign-in page or a 404, stop and tell me).
2. Check whether a secret named `SEAL_KEY` is already listed. If so, stop and ask
   me whether to replace it.
3. Click **New repository secret**. Type `SEAL_KEY` in **Name**.
4. Click into **Secret**, then ask me to type my passphrase. Remind me to
   choose something long that I'll remember, because I'll enter it again in step 2.
5. After I say done, click **Add secret**. Confirm `SEAL_KEY` now appears in the list.

## 2. Enter the same passphrase in the app

1. Open https://david0524.github.io/daylight/ (if that 404s, check the repo's
   Settings → Pages for the site address).
2. Open the **Saved** tab. Scroll to the bottom and expand **Reading sources**.
3. Find the **Unlock key** field. **If it isn't there, stop:** the update that
   adds it hasn't been merged to main yet. Tell me, and skip to step 3.
4. Click into the Unlock key field and ask me to type the same passphrase as in
   step 1. Once I say done, click its **Save** button.
5. Report the status line under it word for word:
   - "Saved…" means it worked.
   - "doesn't match the build's SEAL_KEY" means the passphrases differ.
   - "not checked" is expected until a build has run with the secret. That's fine.

## 3. Replace the exhausted Jina key

The build's Jina key has run out of balance.

1. Open https://jina.ai/reader. Find the API key section, or the
   dashboard/API key page if I'm signed in. Tell me which options it shows:
   a new free key, topping up the existing key, or a paid plan.
2. Don't buy anything. If I choose to top up, take me to the checkout and stop.
3. Once I have a working key, open
   https://github.com/david0524/daylight/settings/secrets/actions.
   - If `JINA_API_KEY` is listed, click it, then **Update**.
   - Otherwise click **New repository secret** and name it `JINA_API_KEY`.
4. Click into the value field and ask me to paste the key (it starts with
   `jina_`). After I say done, save it.
5. Optional: in the app, the **Reader key** field (same Reading sources panel)
   takes the same key, for stories opened live. Ask me to paste it there too,
   then click Save and report the status line.

## When you're done

Give me a short summary: which secrets now exist (names only, never values),
what the app's status lines said, and anything you skipped or that looked
different from these instructions.
