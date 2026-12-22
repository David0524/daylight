# Daylight

A single-page news reader. `index.html` is the whole app — no build step, no
framework, served straight from GitHub Pages.

## How it gets its articles

A browser cannot fetch most news feeds. Publishers do not send CORS headers, so
the page is refused, and the public CORS proxies that used to paper over this
have become unreliable: measured from a real browser origin against the NYT,
WaPo and WSJ feeds, every one of them timed out, returned 401, or failed
outright — **one usable response in eighteen attempts**.

So the fetching happens on GitHub's servers instead:

```
.github/workflows/build-feed.yml     every 30 minutes
        │
        ├── scripts/build-feed.mjs   fetch → parse → rank → dedupe → read articles
        │        reads sources.json
        │
        └── force-pushes feed.json + a/<id>.json to the `data` branch
                 │
                 └── index.html reads it at load
```

GitHub's runners have an ordinary TLS stack and unblocked addresses, so the
papers answer normally. The page reads plain JSON, which sidesteps CORS
entirely, needs no third-party service, and renders in ~200ms instead of
spending ~30 seconds fetching.

The same build also publishes the market quotes and resolves `og:image` for
items whose feed carries no picture — both are cross-origin fetches a browser
cannot make, which is why the tiles used to read "—" and the cards were grey.

The `data` branch is force-pushed to a single commit each run, so the
repository never accumulates history from half-hourly builds.

**Nothing to set up.** The repo is public, so Actions minutes are free, and the
workflow runs on its own schedule.

### Article text

The same build reads every story in the feed, so tapping one opens at once —
one small file (`a/<id>.json` on the `data` branch) rather than a fetch through
a reader service from the phone. **No key is needed.** Each outlet is read the
way that actually works from a GitHub runner, measured with
`research/survey.mjs` (see `scripts/extract.mjs` for the per-site table):

| Route | Used for |
|---|---|
| The publisher's own page, parsed with Readability | most sites; WaPo answers Bing's crawler, The Hill Facebook's |
| The publisher's feed (`content:encoded`) | Politico, The Atlantic, Fortune, Tech Review, Substack-style newsletters |
| Licensed copies (Morningstar, Kanebridge, Livemint), free ones only | WSJ, MarketWatch, Barron's |
| Partners' own lists of what they republish (Yahoo Finance, Mint, Ars Technica, MSN) | Bloomberg, WSJ, FT, The Economist |
| MSN's licensed Dow Jones copies, by each paper's MSN page or a Bing News headline search (`scripts/msn.mjs`) | WSJ, MarketWatch, Barron's |
| Mint's subscriber-only copies, published sealed (needs `SEAL_KEY`) | WSJ, The Economist |
| Jina Reader, as Discord's link crawler | NYT (see Known gaps) |
| A partner's syndicated copy, found through Google News and credit-checked | Bloomberg, FT |
| Jina Reader | last resort for anything else |

Pictures, charts and graphics inside a story are kept between its paragraphs
(`scripts/images.mjs`, shared word for word with the page). Whichever route
read the text, the pictures are found in the page separately, each with the
paragraph it follows, and put back after that paragraph; one whose neighbours
are not both in the story (a sidebar's, a related link's) is left out, as are
logos, icons, author photos and tracking pixels. Datawrapper and Flourish
charts become pictures of themselves, and MSN copies get their pictures from
MSN's own image list.

**Send to Daylight.** Some sites let people read them but turn servers away
(Forbes, Politico, Reuters), and a paper the reader subscribes to shows its
whole story only in their own browser. The Send to Daylight bookmark, set up
under Saved, hands Daylight the page the browser has open: its body and
metadata, without scripts, compressed and put after the `#` of a Daylight
address, the part a browser never sends to a server. Daylight reads the story
out of it with the same extractor (pictures included), labels it "From your
browser", and keeps it on the device so the link opens it again. A bot-check
or "access denied" page is refused rather than shown. Tested in
`test/send.test.mjs`.

A story Daylight can only summarise says so and offers this route: read it on
the publisher's site, tap the bookmark. A library's WSJ pass link, saved in the
same section, is offered beside it.

### What makes the cut

Each build gathers every candidate its feeds offer, then decides what to show
(`scripts/editorial.mjs`, tested in `test/editorial.test.mjs`):

- **Not stories are dropped**: live streams, "how to watch" and betting
  previews, TV listings, podcasts, newsletter digests, puzzles, shopping
  deals, photo-of-the-day posts, link roundups, staff notices, and anything a
  feed itself labels Sponsored or Press Release. Feeds are read three times
  deeper than they contribute, so what is dropped is replaced, not lost.
- **Broad feeds are held to their category's topic.** A feed entry written
  `{ "url": …, "topic": true }` contributes only items matching the
  category's `topic` (The Atlantic's everything-feed in AI, CNBC's top news in
  Finance).
- **Coverage counts.** How many outlets report an event, measured over all
  ~400 candidates, lifts it. That works only once: further reports of an event
  that this or an earlier section already holds sink below other stories,
  since the page shows an event once and would otherwise hide them.
- **Freshness follows shelf life.** News categories keep stories two days
  and halve their freshness every six hours. Slower ones set `maxAgeDays`:
  Space keeps two weeks, History and Ideas a month, with the half-life
  stretched to match (`halfLife` in `feed.json`). A category's `exclude`
  lists URL patterns its feeds mix in that are not stories (Space.com's
  deals).
- **On the page**, each section leads with its most widely reported events,
  puts what opens in full ahead of what opens to a summary, and does not let
  one outlet take the first places in a row. Top Stories takes each event
  once, using the build's grouping (`ev` on each item).

The Deep tab's long reads (listed in `sources.json` under `deep`) are read the
same way, once, and kept for good. A few are walled now but were free when
published; for those the build reads the Internet Archive's capture from before
the wall went up, and the reader labels it as an archived copy.

Text is carried forward between builds while its story is live, so anything
read once stays readable. A story nothing could read is recorded as a miss and
retried a few hours later; the page shows its summary at once, with a live
retry and an archived-copy link, instead of half a minute of failed fetches.

### Sealed text

The `data` branch is public. Text from Mint's subscriber-only copies is
published encrypted (AES-GCM, key derived from a passphrase; `scripts/seal.mjs`),
so only the app can open it. To turn this route on:

1. Set the `SEAL_KEY` repository secret (Settings → Secrets and variables →
   Actions) to the app's password, the book key: one password opens the
   book and the sealed stories.
2. The app asks for that password once per device (the door, below), or it
   can be changed under Saved → Reading sources → Password. A device that
   still holds an older, separate unlock key tries it too, so nothing breaks
   while the secret is changed.

Without `SEAL_KEY` the route is off and nothing is published unsealed. Without
the key in the app, sealed stories show their summary like any other miss.

`JINA_API_KEY` (Settings → Secrets and variables → Actions; free key at
<https://jina.ai/reader>) is optional. With it, the Jina fallback is no longer
subject to the anonymous rate limit and to Jina's habit of blocking anonymous
access to whole domains — `nytimes.com` most of all — which is what makes NYT
reliable (see Known gaps). A key that runs out of balance is detected and
dropped for the rest of the run rather than failing every request.

### Sharing

The share button (↗ in the reader) sends a link to Daylight itself --
`…/daylight/?read=<article URL>` -- with the headline and the source. Opening
that link reads the story in Daylight; someone who opened it in a browser
rather than from the Home Screen is shown, once, how to add Daylight to theirs.

**Link previews.** Messages, Slack, WhatsApp and the rest preview a link from
its `og:` tags without running scripts, so a link to the static app always
previewed as the app. Each build renders a 1200×630 card per story -- its
photo, its headline and the Daylight mark in the corner, or the headline on
Daylight's paper when there is no usable photo (`scripts/cards.mjs`, published
to `data` as `card/<id>.jpg` and `s/<id>.json`). The share worker (`share/`)
answers a shared link with that story's tags and card and forwards whoever
taps it to the `?read=` link. To turn it on:

1. Cloudflare → Workers & Pages → Import a repository, root directory
   `share` (as for `cron/`).
2. Put its URL in `SHARE_BASE` in `index.html`.

Until then, shares use the plain `?read=` link and preview as the app.

## Fallbacks

The page degrades in order:

1. **Published feed** (`data` branch) — the normal path.
2. **Live fetching** — used if the published feed is missing or over 36 hours
   stale. Works for the feeds that allow browser access; the major papers will
   be thin or absent.
3. **Fetch service** — an optional Cloudflare Worker (`worker/`) whose URL can
   be pasted under the ⋯ tab. Predates the Actions build and is no longer
   needed for the feed, but it still helps the reader with arbitrary pasted
   URLs. See `worker/README.md`.

A published feed is used for up to 36 hours. GitHub runs scheduled workflows
late under load — builds land hours apart against the 30-minute schedule — and
the live fallback cannot reach the major papers at all, so an older prebuilt
feed is the better of the two. Run **Build feed** from the Actions tab to
refresh it on demand.

For an article that is not in the published set (a pasted link, or a story
newer than the last build) the page reads it live through Jina. The public
CORS proxies it once used (AllOrigins, codetabs, corsproxy) are all dead and
are no longer waited on.

A pasted link is read in this order, stopping at the first full text:

1. A `msn.com` link is read from MSN's own story JSON.
2. WSJ, Barron's and MarketWatch links look for the licensed copy on MSN
   (Bing News search, matched by MSN's `sourceHref`), then Kanebridge or
   Morningstar.
3. The fetch service (`worker/`, on Cloudflare's free plan), if its address is
   saved under Reading sources, reads the page itself. A WordPress site's post
   API (`/wp-json/wp/v2/posts?slug=…`) then gives the text of sites that fill
   it in with script after the page loads (the Tribune papers).
4. Everything else is read through Jina as Markdown; a read that ends at a
   subscription line or runs short is re-read as HTML, whose JSON-LD
   `articleBody` often holds the whole story (Vox, for one).
5. A read that is still cut short looks for a licensed copy: the publisher's
   own on MSN, or for wire stories (Reuters, AP, AFP, Bloomberg and the like)
   a syndicated copy on another site that credits the wire. The copy replaces
   the read only if it is clearly longer.

`research/paste-survey.mjs` pastes a list of links into the real page and
reports which read in full; the **Paste survey** workflow runs it on Actions.

## The morning paper

In the Day theme (the paper one, and the app's default; the theme button steps
through Day, Light, Dim and Dark in that order) the app also prints a newspaper, *The
Daylight*, once a day. It's set to the phone's own page, the way an e-reader
sets a periodical: you turn pages, you don't scroll.

**When.** An edition goes to press at 7:30 a.m. local time. Before then, the
paper is still yesterday's. It's composed on the phone from the feed the first
time it's needed after 7:30, then kept as it is (`localStorage`,
`paperEdition`) until the next 7:30, so it doesn't move under you during the
day. The first time the app opens in the Day theme after 7:30, it opens on the
paper. After that, a card under the masthead on Today opens it, and Close
leaves it for the live feed. Other themes don't show it.

**What's in it.** Every edition has these pages, in this order:

- **A1, the front page.** The day's lead story in full, with its photo and two
  secondary stories, plus an index of the inside.
- **A2, the Briefing.** The day's biggest stories, headline-only.
- **Sections.** World, Nation, Business, Technology, Science, Sports, and Arts &
  Ideas. Each one opens with a lead story in full, carried onto
  "Continued on Page …" jump pages, and its other stories run headline-only on
  "More in …" pages.
The features run among the news, as a paper runs them: the Daily Stoic closes
the A section (where the op-ed pages would be), 100 Years Ago closes the B
section, the Sky follows Science, and
the Comics close the C section after Arts & Ideas; the Almanac and the back
page end the paper. A feature with no section to follow that day falls in
before the Almanac.

- **The Daily Stoic.** The day's entry from *The Daily Stoic* (Ryan Holiday
  and Stephen Hanselman): its title, the ancient line it opens with, and the
  book's reading of it, on a page of its own (a long day runs on to a second).
  It's printed from the owner's copy, published sealed (below), and appears
  only once the book key is saved.

**The door.** The first time the app is opened on a device it asks for a
password, once: the book key. It's checked against the sealed book (and the
sealed stories, which it also opens if it's their key), and kept on the device
for good: in localStorage, mirrored to IndexedDB so either puts the other back,
with the browser asked to persist the site's storage. The password field is a
real one, so the phone's password manager can fill it on the next device. The
password can be changed or cleared under Saved › Reading sources › Password.
- **D, the Almanac.** The Merriam-Webster word of the day, a writing prompt (a
  thought experiment on Wednesdays and Sundays), the Morning Meditation (Marcus
  Aurelius or Epictetus; left out when the Daily Stoic runs), On This Day
  (Wikipedia), and the weather, sun and moon.
- **The Almanac's puzzle.** Lichess's chess puzzle of the day, as a diagram
  sized to the room on the page. Tap the board and the answer plays out a move
  at a time, written underneath; the last tap shows the puzzle's ideas.
- **100 Years Ago Today.** The front page printed on this day a century
  back (the Evening Star of Washington when it has one, else another daily),
  from the Library of Congress: its headlines and decks set again as text,
  read from the scan's OCR by the size of their type, with the page itself
  beside them. Tap a headline and the story is held up as it was printed, cut
  from the scan at full resolution and read down by dragging.
- **The Sky.** NASA's Astronomy Picture of the Day, printed like any
  picture, with its explanation. Tap the picture for the real one: in
  colour, off the paper, at full resolution.
- **Comics.** All on one page, scrolled down like a paper's comics page; a
  daily strip slides sideways on its own, at the size a paper prints it.
- **The back page.**

Tapping a headline opens the story in the reader, and Back returns you to the
same page. In the paper:

- Gestures stand in where a phone can be more like a paper than a static
  page can:
  - **Pull down** puts the paper down: it slides away over Today.
  - **Tap the page number** (bottom right) for a little contents: one line
    per section with the page it starts on; tap anywhere else to put it away.
  - **Tapping back** never opens a story by accident: the left edge only
    ever turns back, and a tap right after a turn the same way turns again.
  - **Press and hold** a story (its text, headline or brief) to clip it
    into Saved, with a dashed cut line around it; hold again to take it out.
    A right click does the same with a mouse.
  - **Pinch** a photo or panel cartoon to hold it up close (a tap opens it
    too). There it pinches and pans, a double tap zooms in or back, and
    pinching it small or a tap puts it down.
- Taps work like a Kindle: right side forward, left side back, top for the
  bar (Close, type size, Sections). Swipes and arrow keys work too.
- **Pages turn like paper.** Take the page by its edge (or by a corner, with
  a finger or a mouse) and it lifts and rolls over under your hand, back
  side up, the print showing faintly through. Hold it halfway, draw it back
  and forth, shake it: it follows with a little lag. Fling it and it
  billows; let it go and it springs over or falls back, and a page in the
  air can be caught again. Turning back, the last page comes over with its
  roll under your finger. Taps, keys and the contents skip the show and go
  straight to the page. How it's done, as a game would: while you read, the
  browser draws the page into a picture (the page, its styles and fonts put
  in an SVG, so the type is set exactly as it is on the page, hyphens, drop
  caps and all; the paper's grain is laid in after, from the tiles the page
  already holds), and that picture goes up to the graphics chip once. A
  turn bends a fine WebGL mesh of the page in the vertex shader — flat this
  side of the fold, round a roll (a cone when it's taken by a corner, as in
  the published page-curl models), lying back over past it — seen in
  perspective, and lights it per pixel in the fragment shader, lit from the
  upper left. Nothing on the page is drawn again during a turn. Pictures
  whose servers won't let a page read them come from copies the build keeps
  on the data branch (`scripts/mirror.mjs`). Without WebGL, or with reduced
  motion, a swipe simply changes the page.

  **Newsprint physics.** Let go of, the page is a real broadsheet page in
  SI units: 45 g/m² newsprint, 75 µm thick, about 3 GPa stiff, 30 cm wide.
  Its bending stiffness against its own weight gives the roll its size (the
  elasto-gravity length, about 6 cm, so the curl is a sixth of the page);
  hinged at the fold it swings by gravity, held back by quadratic air drag
  on a flat plate, with the air it must push aside counted in its inertia
  (about five times the paper's own: a newspaper page is mostly air). So a
  page let go past upright falls over in half a second to a second, one let
  go before it falls back, and its speed tops out near 0.8 m/s, as falling
  paper does. Moving fast, the air's push opens the roll; the roll rings at
  the sheet's first bending mode (about 4.6 Hz); it lands on a cushion of
  air that gives back 15% of its speed, and the haptic tick is as hard as
  the landing.

  **It keeps up with the phone.** Each turn times its own frames. A phone
  that draws three turns in a row slower than about 35 frames a second is
  stepped down to a plain change of page for the rest of that visit (never
  remembered, and turns drawn while a page's picture was being taken don't
  count). Add `#turnstats` to the address to see how each turn
  drew.

  References: Liesaputra & Witten's survey of page-turning models
  (researchcommons.waikato.ac.nz/handle/10289/760); Wolf et al., a book
  page simulation (Computer Graphics Forum 40:2); Hong, Card & Chen's
  conical page curl and the published curl implementations (XBPageCurl,
  StPageFlip, US patent 7,898,541); the mechanics of turning a page (APS
  March Meeting 2019, Y55); elasto-gravity curling of thin sheets
  (arXiv:2602.15574) and a curved strip under gravity (arXiv:1907.09414);
  Gosselin & de Langre on the drag of flexible plates (J. Fluid Mech.);
  falling and fluttering paper (Cornell; Physics World, "Flutter and tumble
  in fluids"); the clapping book (Buchak et al., PRL 2010); newsprint's
  grammage and caliper (paperindex.com; IPPTA); broadsheet page sizes.
- **Haptics.** Turning a page taps; a turn felt through the hand ticks as
  the sheet passes halfway and again when it's let go to land, and on
  Android it grains under a fast drag and settles when it lands. On an
  iPhone (iOS 18 or later) the system tick plays on taps and releases; the
  phone gives no way to play one during a drag. Clipping, saving, zooming,
  pull-down and the rest tap too.
- A daily strip runs across the page at about the size a paper prints it,
  off the page's edges, and slides along under your finger panel by panel
  (a bar beneath it shows how far you've read). It's never turned on its
  side. A panel cartoon opens larger with a tap. A swipe or tap on a strip
  reads the strip; it doesn't turn the page.

**How it's set.** Pages are measured, not scrolled: each one is a fixed box of
two justified columns, hyphenated by the TeX patterns the Day theme's stories use, and type is poured into it paragraph by
paragraph. A paragraph that won't fit is split at the last word that does
(binary search on a marker at its end), and the rest jumps to the next page.
The front page shrinks its photo, then drops a secondary story, until the lead
has room to open. A change of screen size or type size re-sets the edition. The Day theme's
matte finish (the still etched sheet and the dot screen on photographs) lies
over the paper as over the rest of the app, comics included: they print
grey through the same dot screen as the photographs, and only the zoom view
shows them clean.

**Where its parts come from.**

| Part | Source |
|---|---|
| Stories | the published feed and its article text (`a/<id>.json`) |
| Comics, word of the day | `paper.json` on the `data` branch, written by `scripts/paper.mjs` during the feed build: xkcd (JSON API), SMBC, Cyanide & Happiness, Poorly Drawn Lines and PBF (their feeds), GoComics strips (Calvin and Hobbes, Peanuts, Garfield, Pearls Before Swine; their pages answer only link previewers, so the build asks as one, for the `og:image`) and The New Yorker's daily cartoon when it answers, and Merriam-Webster's word-of-the-day feed. Each is carried over from the last build when it fails. |
| 100 Years Ago Today | Chronicling America (Library of Congress), read by `scripts/century.mjs` during the build for today's and tomorrow's date a century back: the day's front pages from the loc.gov search API, a preferred paper's OCR (ALTO XML, with each line's height and each word's confidence) and its IIIF image service, which also cuts out each story. Headlines are runs of tall lines, decks the smaller lines under them; OCR's usual slips in headline type are tidied. Kept a week in `paper.json`. |
| The Sky | NASA's Astronomy Picture of the Day, from its feed (`science.nasa.gov/feed/apod-basic/`), read into `paper.json` by the build: title, explanation, credit, a print-size copy from NASA's resizer and the full-size file for the zoom. A video day has no image and no page. |
| Chess | The Lichess puzzle of the day (`lichess.org/api/puzzle/daily`), into `paper.json`; `scripts/chess.mjs` writes its answer in standard notation with the board after each move. Dated by UTC, so the paper takes tomorrow's if today's isn't there. |
| The Daily Stoic | `paper/daily-stoic.sealed.json`: the book's 366 days as JSON, gzipped, then AES-GCM under a key derived from the book key (the same PBKDF2 as sealed text). The plain text is never committed; only the app, with the key, opens it |
| Meditation | `paper/stoic.json`: 415 passages from George Long's public-domain translations of the *Meditations* and the *Enchiridion* (Project Gutenberg #15877 and #10661), cut by `research/stoic-extract.mjs` |
| Prompts | `paper/prompts.json`: 60 writing prompts and 39 thought experiments, each credited |
| On This Day | Wikipedia's REST feed, fetched by the phone |
| Weather | Open-Meteo, for the phone's location (the last known one if it won't say) |

Anything that fails at press time is tried again in the background through the
day, and the paper picks it up the next time it's opened.

## Working on it

```sh
npm install

npm test                 # ranking, extraction, matching and wall-detection tests
npm run audit:feeds      # which feeds are reachable, and which have gone stale
node scripts/build-feed.mjs dist     # build the feed and article text locally
npm run survey           # which routes read which outlet from this machine

npm run serve            # serve index.html against a local worker on :8080
npm run e2e              # drive it in Chromium and report what rendered
```

### Known gaps

- **NYT is read through Jina, which a key makes reliable.** NYT refuses every
  GitHub runner (Ubuntu, ARM, macOS and Windows alike, measured) and gives
  everything but Discord's link crawler a metered preview. Jina, asked to
  fetch as Discord's crawler, gets the whole article — but Jina blocks
  *anonymous* access to `nytimes.com` for an hour at a time whenever someone
  abuses it, which is often. Without a key, NYT stories are read by whichever
  builds land between those blocks (a miss caused by a block is retried on the
  next build, and text once read is kept), and the rest show their summary.
  With `JINA_API_KEY` set, the blocks do not apply and every build reads them.
  A key pasted under ⋯ in the app does the same for NYT stories opened live,
  and stories the build missed are then fetched live automatically.
- **Bloomberg's tab lists the Bloomberg stories Yahoo Finance runs**
  (`finance.yahoo.com/topic/bloomberg`), each checked once for Bloomberg's
  credit and read from Yahoo: every one opens in full, but Yahoo chooses which
  of Bloomberg's stories they are, so its exclusives, newsletters and opinion
  are mostly absent. The Finance category takes its Bloomberg stories the same
  way. The rest of this note is about Bloomberg stories found anywhere else.
- **The FT** refuses every route, and Google News indexes its stories only at
  ft.com, so a search never finds a partner's copy. The one open licensee
  found is Ars Technica, which runs about two FT stories a week, mostly tech
  and business, and names each one's original in its page data. The build
  lists those (`ars-ft` in `scripts/partners.mjs`), matches them to FT stories
  by the FT's own id, and shows them in AI and Technology credited to the FT.
  Ars picks its FT stories days later and mostly not from markets, so FT's
  Finance stories almost never have a copy (none of 79 on a measured day) and
  show their summary. Sites that repost FT stories without a licence carry
  its copyright line too, so FT copies are taken from licensees only.
  With `SAME_STORY_COVERAGE=1` in the build's environment, an FT or WSJ story
  nothing could read is shown through another outlet's report of the same
  news, labelled "Same story, reported by …" (or "Related coverage from …"
  when only the topic matches). On a measured day that found a report for 3
  of 12 FT markets stories; most of that feed is analysis only the FT writes.
  It is off unless set.
- **Bloomberg** refuses every route, and so does Yahoo's search, so
  their stories are readable only where a partner republishes them openly --
  Yahoo Finance and Transport Topics for Bloomberg's wire, measured -- and
  credits the original. Partners often run Bloomberg's wire under a different
  headline, so copies are also searched for by the story's names and figures,
  and must carry most of them as well as Bloomberg's credit. Newsletters,
  opinion and most exclusives are never republished: on a measured day, 1 or 2
  of 13 Bloomberg stories had a copy anywhere, and the rest show their summary.
- **WSJ** is readable where Dow Jones licenses a copy. MSN runs most WSJ news
  stories whole and free ("The Wall Street Journal on MSN"); its pages come
  from a public JSON service (`assets.msn.com`), and each names its WSJ
  original, so it is matched exactly. Every build reads the WSJ provider's
  newest stories on MSN into the partner index, and a story that came and went
  between builds is found by its headline through Bing News: 23 of 29
  otherwise-unread WSJ stories on a measured day. Opinion pieces and some
  stories reach MSN late or not at all. Mint (sealed, see Sealed text),
  Morningstar and Kanebridge cover some of the rest. The WSJ tab adds the free
  copies Mint and Kanebridge publish and lists readable stories first.
  Every Dow Jones story its feeds carried in the last week, and those of the
  WSJ sections listed under `watch` in `sources.json`, is kept on a watch
  list (`scripts/watch.mjs`, published as `watch.json`), cut or not: the build
  looks for a copy hourly on a story's first day and every eight hours after,
  and a pasted link shows the feed's summary until one is found.
- **The Economist** refuses every runner request (Cloudflare, every user agent
  and Google's translation proxy alike). Mint runs its stories under licence
  (`livemint.com/economist`) about a week after The Economist publishes them,
  sealed like WSJ's, so only the older ones in the feed have a copy.
- **Web archives don't work from a runner.** The Wayback Machine has same-day
  captures of many walled stories, but answers a runner with 429s and dropped
  connections (`research/archive-survey.mjs`), and archive.today answers with a
  CAPTCHA page. Only the Deep tab's hand-picked pieces use the Wayback Machine,
  slowly. Morningstar's listing holds only a few hours
  of newswire, so each build adds to an index (`licensed-index.json`) that is
  carried forward.
- **AP and Reuters** have no feed that answers anywhere any more. AP's
  feedburner mirror returns nothing and `apnews.com` 403s; Reuters' feed host
  is gone. Publications with no items get no tab, so they are simply absent.
- **Index quotes need an API key.** Yahoo blocks cloud IP ranges, stooq's CSV
  export 404s, and CNBC, MarketWatch, Google Finance and slickcharts all refuse
  — there is no keyless source left that answers from a build runner or a
  browser. The market row hides itself rather than showing three dashes. To turn
  it on, take a free key from a quote provider, add it as a repo secret, and
  extend `marketQuotes()` in `scripts/build-feed.mjs`; note that most free tiers
  cover ETFs (DIA, SPY, QQQ) rather than the indices themselves.
- **Substack refuses GitHub's runner IP ranges**, so `*.substack.com` feeds come
  back empty from the build even though they work locally. The Ideas category
  uses the publications' own domains instead.

`npm run audit:feeds` is worth running occasionally. Feed URLs rot quietly, and
the failure is invisible — a category just thins out. It reports both dead feeds
and *abandoned* ones, which is the nastier case: WSJ's `feeds.a.dj.com`
endpoints answer 200 with a full payload whose newest item is from January 2025.

## Layout

| Path | |
|---|---|
| `index.html` | the entire app |
| `sources.json` | every feed URL and the Deep reading list, shared by the builder and the page |
| `scripts/build-feed.mjs` | the build that runs in Actions |
| `scripts/paper.mjs` | the paper's extras for the build: comics and the word of the day (`paper.json`) |
| `scripts/century.mjs` | 100 Years Ago Today: finds the day's front page a century back and reads its headlines from the OCR |
| `paper/` | the paper's Stoic passages and prompts, read by the page |
| `scripts/resolve.mjs` | reads one story: feed, licensed copy, then the site's routes |
| `scripts/extract.mjs` | per-site routes and cleanup; HTML to paragraphs |
| `scripts/licensed.mjs`, `scripts/syndicated.mjs`, `scripts/partners.mjs` | licensed and syndicated copies, and partners' lists of them |
| `research/survey.mjs` | which user agent reads which outlet, from wherever it runs |
| `.github/workflows/build-feed.yml` | schedule and publishing |
| `worker/` | optional Cloudflare Worker fallback |
| `test/` | unit tests, feed audit, local server, browser E2E |
