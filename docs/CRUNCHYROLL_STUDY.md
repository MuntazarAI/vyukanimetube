# How Crunchyroll Is Built and Maintained — Study Notes for VyukAnimeTube

Plain-language study of Crunchyroll's history, content pipeline, streaming
architecture, backend, and maintenance habits, mapped honestly onto
VyukAnimeTube: what we already do the same way, what to adopt next, and what
cannot be copied without licences, money, and a team.

Sources are listed at the end. Facts from Sony's own engineering/business
posts are marked as first-party; the rest is secondary analysis or our own
live browser checks of Crunchyroll (font, series page, watch page, account
settings — checked directly in Chrome during this project).

## TL;DR

Crunchyroll is not one website. It is five systems working together:

1. A **licensing business** — per-title, per-country, per-window rights deals.
2. A **media supply chain** — masters, subtitles, dubs, artwork, and metadata
   reconciled into one trusted catalogue, then assembled per language/region
   at delivery time ("late binding").
3. A **weekly simulcast machine** — episodes processed ahead of Japan air
   time, released by flipping a time gate, subtitles live in about an hour,
   dubs weeks later.
4. A **streaming delivery engine** — transcode ladder, HLS/DASH packaging,
   DRM, CDN pre-warming, and an edge layer (Katana) that builds the playback
   session in one trip.
5. **One player everywhere** — Velocity, a universal React player shared by
   web/mobile/TV, with plugins for ads, analytics, DRM, and subtitles.

VyukAnimeTube already follows the same *shape* at indie scale: canonical
catalogue (series → season → episode → provider offers), a discovery →
technical-check → human-review → approved pipeline, region gating, and a
curated in-site player. The gaps are scale systems (accounts, database,
deployment, monitoring) and content rights — not page design any more.

## 1. History: how it was built over time

- **2006:** Founded by four UC Berkeley graduates (Kun Gao, James Lin,
  Vu Nguyen, Brandon Ooi) as a video upload/share site — initially a pirate
  anime host. It grew because fans were already there.
- **2008–2009:** Went legal: paid licences from Japanese rights holders,
  advertising + premium subscriptions. This is the moment the modern
  Crunchyroll model appears: free with ads, premium for early/simultaneous
  access.
- **2014:** AT&T (via Chernin Group) took majority ownership; the tech org
  became Ellation. Engineering blog posts from that era describe the painful
  move **monolith → microservices**: one failing component could take down
  playback, so they isolated the playback path first.
- **2017:** Sony acquired Funimation (anime distributor/dubbing).
- **2021:** Sony bought Crunchyroll from AT&T/WarnerMedia for about
  **$1.2 billion** and merged it with Funimation into one service and one
  joint venture with Aniplex (Sony Music Japan's anime arm).
- **2022:** The two libraries were unified on one platform.
- **2024–2026:** Sony reports **130M+ users across 200+ countries**, **21M+
  paid subscribers** (Mar 2026), and a catalogue of **50,000+ episodes**.
  Crunchyroll is also expanding beyond streaming: theatrical releases,
  games, merchandise, music, live events, news, and the Anime Awards
  (51M fan votes in 2025).

Lesson for us: Crunchyroll's durable asset was never the website skin. It
was (1) a fan community that arrived before the legal product, and (2) the
licensing + supply-chain machinery built to serve that community every week.

## 2. The content supply chain (how an episode becomes watchable)

An "episode" at Crunchyroll scale is not one file. It is a bundle:

- video master (sometimes several edits/versions)
- audio mixes (Japanese original, each dub)
- subtitle/caption files per language (SRT/ASS/TTML)
- artwork, text metadata, ratings/advisories
- rights rules (which countries, from when, which subscription tiers)
- delivery specs per destination (app, partner, region)

When Crunchyroll and Funimation merged, they had to reconcile **50,000+
episodes and 400,000+ localisation components in 90 days** (TMT Insights /
SDVI case study). The hard part was not moving files — it was deciding which
records described the same content, which version was authoritative, and how
every subtitle/dub/artwork piece belonged to which episode. Name conflicts,
duplicate IDs, and different season numbering across the two catalogues had
to be resolved into **one canonical model** before automation could be
trusted.

Their production supply chain (SDVI Rally + TMT Polaris) works in layers:

1. **Order & catalogue context** — title, languages needed, destinations,
   fulfilment state.
2. **Asset discovery** — find the existing master/components instead of
   regenerating copies.
3. **Orchestration** — provision exactly the apps/compute needed for
   inspection, transcoding, subtitling, dubbing, packaging.
4. **Operational visibility** — one shared view of progress/exceptions
   (what is blocked, where, and why) for ops teams.
5. **Delivery + evidence** — package reaches its destination; status proof
   is kept for diagnosis/audit.

Key idea: **late-binding localisation**. Masters and language components are
stored as reusable inventory; the exact package (which audios, which
subtitles, which region) is assembled when an order/destination is known,
instead of baking every combination in advance. This only works if metadata
(IDs, language codes, timing, rights) is trustworthy — "automation turns
clean metadata into speed, ambiguous metadata into faster mistakes."

**VyukAnimeTube mapping:** our canonical model (franchise/anime/season/
episode/provider offers with region, rights-review, embed-review fields)
and our pipeline (discovery → technical verify → manual review → approved
catalogue) are the same shape at indie scale. `docs/PLATFORM_ARCHITECTURE.md`
already encodes this. The missing pieces are volume and automation depth
(full-archive discovery with an API key, catalogue pagination/storage).

## 3. The weekly simulcast machine (how new episodes appear)

This is Crunchyroll's defining operation:

- **Licensing first:** per-title deals specify territory, window (how soon
  after Japan), tiers (premium early access), and which languages they may
  produce.
- **Delivery:** episode masters + scripts/style guides arrive from Japanese
  studios days before (sometimes before) broadcast.
- **Subtitles in ~1 hour:** translation teams distributed across time zones
  ("follow the sun" — someone is always awake), multiple reviewers per
  episode, studio-supplied reference material. Sony's engineering lead (Samir
  Ahmed, 2025) confirms: many series go live within one hour of Japanese
  broadcast; the work is transfer → transcode → prepare → publish.
- **Dubs later:** separate productions. Scripts are translated and adapted
  for tone/culture, recorded in Crunchyroll's own studios (Dallas and Los
  Angeles), mixed against the music/effects track, and released weeks after
  the subtitled simulcast (sometimes same-season, sometimes never for niche
  titles).
- **Time-gated release:** everything is processed, transcoded, and pushed
  to CDN caches *before* the release moment. At the scheduled second, a
  metadata flag flips and the episode becomes visible/streamable. Encoding
  is slow and offline; releasing is a fast metadata change. An early leak
  breaks licences; a late episode angers fans — both are treated as
  incidents.
- **Release calendar & notifications:** release events fan out to follower
  lists (push/email/in-app) through durable queues; delays of minutes are
  acceptable, misses are not.

**VyukAnimeTube mapping:** we cannot receive Japanese masters — no licence
deals. Our equivalent weekly machine is: official channels publish →
daily discovery workflow → technical checks → human approval batch →
compiler publishes to the site. Same-day/next-day instead of one hour, and
only for titles those channels carry. The *operating rhythm* (process early,
publish on a schedule, show "New episodes by anime") is already implemented.

## 4. Encoding and global delivery

- **Transcode ladder:** one master becomes 8–12 renditions (e.g. 1080p,
  720p, 480p, mobile sizes), each cut into 2–6 second segments. Codecs:
  H.264 baseline for compatibility, HEVC/AV1 where devices support them for
  bandwidth savings.
- **Packaging:** CMAF-first — one set of fragmented segments serves both
  HLS (Apple-style) and DASH (everyone else) players, avoiding duplicate
  storage.
- **Storage + CDN:** segments live in object storage (S3-class) and are
  pushed to edge caches **before** release ("pre-warming"), replicated per
  licensed region, with origin shielding so hundreds of edge nodes don't
  stampede the origin on a premiere.
- **Transport:** HTTP/3/QUIC and anycast routing to the nearest healthy edge
  cut startup time, especially on mobile networks.
- **The simulcast spike is the design center:** a flagship premiere can
  mean millions of viewers hitting play in the same five minutes
  (segment math works out to ~1.25M requests/sec and terabytes/sec at the
  edge in peak cases). Chainsaw Man's 2022 premiere is the famous stress
  example. Everything proactive (pre-warm, replicate, cache manifests)
  exists because of this spike shape.

**VyukAnimeTube mapping:** we host no video (legal embed model), so there is
nothing to transcode or pre-warm. Artwork hotlinks from AniList/YouTube
thumbnails are already edge-served by their CDNs. If Vyuk ever licenses and
hosts its own streams, this whole section becomes the required shopping
list — it is a money-and-licences project, not a coding project.

## 5. Playback: Velocity player + Katana edge

- **Velocity** is Crunchyroll's universal player: one React codebase running
  on web, mobile, and TV via native shells (Kotlin/Swift wrappers around the
  shared core). A plugin framework means player features (ads, analytics,
  DRM, subtitles, downloads) plug in without each platform reimplementing
  them; plugins don't need to know HLS/DASH/DRM/CMAF details.
- **Startup used to take 12+ third-party round-trips** before first frame:
  ad decisions, DRM licences, metrics vendors, manifest stitching across
  multiple CDNs, server-side ad insertion (SSAI). **Katana** moved session
  setup into **Lambda@Edge functions inside CloudFront**: the edge closest
  to the viewer builds a custom manifest (multi-CDN steering, ads, DRM,
  metrics) in one regional trip instead of a dozen. GraphQL is used for the
  session/response shaping.
- **Adaptive bitrate:** the client picks rendition quality from bandwidth
  and buffer health; the backend only authorizes and lists options. Startup
  target is 2–3 seconds to first frame.
- **DRM is non-negotiable** for licensed studio content: Widevine/FairPlay/
  PlayReady licences issued after entitlement checks; tokenized segment
  URLs so cached segments can't be hotlinked.

**VyukAnimeTube mapping:** our player is YouTube's IFrame API player inside
our page (the HackerTube model) with our own chrome around it: dub-version
buttons, subtitle-language preselection, resume/continue-watching, Up Next
overlay, and an error-boundary fallback. We inherit YouTube's startup
behaviour and cannot replace their controls — that is the legal ceiling of
the embed model. Crunchyroll's player only exists because they own the
streams it plays.

## 6. Backend services, data, and accounts

- **Evolution:** monolith first (Ellation era), then polyglot microservices
  when simulcast failures cascaded. Sony's engineering profile confirms the
  current mix: **Node.js** (API gateway/user-facing async services), **Go**
  (playback authorization, CDN orchestration — latency-critical), **Python**
  (data pipelines, recommendation batch jobs, tooling). Cloud: AWS + Google
  Cloud, multi-region.
- **Data stores by job:**
  - DynamoDB — watch state/sessions (high-write, low-latency; progress
    reported every 10–30s, async/batched, eventual consistency OK, loss not OK)
  - MongoDB — flexible content metadata (schema varies by type)
  - PostgreSQL — licensing/subscription transactional data
- **Catalogue & search:** series→season→episode hierarchy with release
  times, languages, regions; indexed for browse queries ("latest this week",
  "airing this season in action", "next unwatched episode"). Search needs
  fuzzy matching for misspelled Japanese titles, autocomplete (~100ms), and
  relevance ranking that boosts airing/popular titles. Typical stack:
  relational source-of-truth + document store + Elasticsearch with Japanese
  analyzers/n-gram tokenization (+ trie for prefix suggestions).
- **Licensing as a service:** one fast question on every play —
  *can this user, in this region, at this time, on this tier, watch this
  episode?* Answered from a **precomputed availability matrix**
  (content × region × tier), aggressively cached, invalidated only when
  deals change.
- **Accounts & entitlements:** profiles (multiple per account, PINs),
  per-profile language preferences (default audio/subtitle), watch history
  synced server-side, subscription tiers (free with ads; premium early
  access/ad-free/HD/offline; device limits), partner billing (e.g. Pay with
  PlayStation), connected apps (Discord status sharing).
- **Recommendations:** batch-computed per user + real-time blending. Unlike
  Netflix-style novelty engines, Crunchyroll prioritises **continuity**
  (next episode of your current series beats a random new show), then
  history/completion, genre/tag taste, and seasonal popularity. Product
  ideas like **Arc** (story-arc graph — prequels/sequels/side stories/films)
  and **Crunchyroll Arc** (year-in-review personas from watch data) come
  from treating anime structure seriously.
- **Notifications:** release events → follower resolution → push/email/in-app
  fan-out through durable queues; decoupled from playback so alert delays
  never break watching.

**VyukAnimeTube mapping:** our FastAPI monolith + JSON files + browser-local
library is the correct indie-scale version of this (our docs already plan
Postgres when volume/concurrency justifies it — the same trigger Crunchyroll
hit). Next adoptions in order: accounts with server sync (watch state is the
DynamoDB-shaped problem; Postgres is fine at our scale), catalogue storage +
pagination, then search indexing only when stored titles reach thousands.

## 7. How they maintain it (operations culture)

- **"Kaizen" (continuous improvement)** is the stated engineering culture:
  weekly/monthly data reviews, incident retrospectives, reliability work as
  a permanent programme, not a launch checklist.
- **Graceful degradation hierarchy:**
  - Tier 1 (must work): playback authorization, manifests, CDN delivery
  - Tier 2 (may degrade): recommendations → fall back to "popular this
    season"; notifications may lag
  - Tier 3 (may pause): settings, profile edits, payments
  - Circuit breakers + rate limits stop cascades; entitlement checks
    **fail open** on cached entitlements rather than stopping paying users.
- **Observability:** playback telemetry (startup latency, rebuffering,
  subtitle usage, completion, errors) streamed (Kafka-class) into minute-
  level dashboards during simulcasts; low-priority events sampled under
  load, errors always kept. Analytics never sits in the playback path.
- **Release discipline:** content staged early, time-gated publish,
  pre-warmed caches, targeted invalidation for release fields (a stale
  cache hiding a new episode is a sev-high incident class).
- **App maintenance:** shared player core amortises QA across platforms;
  device matrix testing, store release trains; localization ops improved
  from "months per new language" to "weeks" by building systems, not heroics.
- **Community operations:** Anime Awards voting at 51M-vote scale (peak
  capacity planning like a premiere), news editorial, events — fandom
  operations are part of the platform, with the same reliability bar.

**VyukAnimeTube mapping:** we have CI (backend tests + frontend lint/build),
a daily discovery workflow, and manual review gates. Missing Crunchyroll-
grade ops that matter at our next scale: deployment config (Docker/hosting),
secret-managed API keys, scheduled full technical re-verification of approved
offers (our `verified_at` fields exist for this), and structured logs/metrics
on the backend. Those are Phase 5/6 in `TODO.md`.

## 8. UI/UX inventory (verified live in browser, Dec 2026)

From direct Crunchyroll page checks this project (homepage, series page,
watch page, account settings):

- Font: **DM Sans** for UI text (headings/body/buttons) — now also
  VyukAnimeTube's font. Their logo/wordmark uses a separate custom font.
- Homepage: hero carousel (artwork, logo title, meta line, primary CTA,
  bookmark, dots) → poster shelves (Trending in India, Most Popular Dubbed,
  theme rows) → Continue Watching (16:9 cards, minutes-left, progress) →
  New Episodes by day with release calendar → promo banners → News/Manga.
- Series page: full-bleed banner, logo title, age badge + audio/sub icons +
  genre links, interactive star rating + average rating button, orange
  Up Next/Continue button, bookmark/+/share, synopsis with MORE/FEWER
  DETAILS, right-side Audio/Subtitles/Content Advisory lists, season
  sections with OLDEST/FILTER/OPTIONS, episode cards (still, play overlay,
  duration, watched/minutes-left, EN audio/CC badges, per-episode menu),
  Previous/Next Season, Show More, More Like This shelf.
- Watch page: giant centered player, advisory banner inside player,
  series+rating row, episode title, release date, NEXT EPISODE and
  PREVIOUS EPISODE cards in the rail, SEE MORE EPISODES button, synopsis
  with SHOW MORE, in-player controls (skip recap, speed, captions, audio
  tracks, quality, fullscreen).
- Account: avatar menu (Switch Profile, Settings, Watchlist, History,
  Notifications, Log Out); Settings = Preferences (display/audio/subtitle
  defaults per profile), Membership/payment (device limits, app-store
  billing), Email/Phone/Password, Profile PIN, Device Management, Connected
  Apps, Email notification toggles.

VyukAnimeTube now mirrors the homepage shelves, series page, and watch page
layouts from this inventory. Account pages remain Phase 5 (needs database +
Google sign-in).

## 9. What to adopt, in order (and what not to copy)

**Adopt next (no licences needed):**

1. Full-archive discovery in CI once a YouTube Data API key secret exists
   (plumbing added; user action: create free key, set repo secret). This is
   our ingest upgrade path from "latest 15 per channel" to complete
   channel archives — the precondition for Japanese versions of back-catalogue
   episodes *where embedding is allowed* (Ani-One), and for link-only
   Japanese versions elsewhere.
2. Scheduled technical re-verification of approved offers (embed/region
   checks in CI with the same key).
3. Accounts + Postgres: Google login first, server-side watchlist/progress/
   profiles, per-profile audio/subtitle defaults.
4. Deployment: Docker/hosting for backend + static frontend, CORS already
   env-driven, health endpoint exists.
5. Catalogue storage + pagination when stored titles pass ~1–2k; search
   index only after that.
6. Release calendar view (episodes by day — data already collected).

**Copy only with licences + money + team (do not fake):**

- Hosting/transcoding/DRM/CDN delivery and a Velocity-class player
  (requires owning licensed streams end-to-end).
- One-hour simulcast from Japanese broadcast (requires studio delivery +
  follow-the-sun translation teams).
- Own dubbing studios and 12-language subtitle production.
- Offline downloads, paywalls/entitlements beyond free accounts.

**Deliberately different (HackerTube model, keep):**

- Playback by official embed inside our page; discovery ≠ availability ≠
  permission to play; every playable episode carries rights/region/embed
  evidence. This is not a lesser Crunchyroll — it is the correct legal
  shape for an indie anime discovery service, and it already matches
  Crunchyroll's *user experience* structure (series/season/episode,
  continue watching, next episode, dub/subtitle choice where tracks exist).

## Sources

- Sony Group Portal — "Crunchyroll's Mission to be the Ultimate Destination
  for Anime Fans" (2024-07-03): https://sony.com/en/SonyInfo/blog/2024/07/03
- Sony Group Portal — "Engineering at Crunchyroll" interview, Samir Ahmed
  (2025): https://www.sony.com/en/SonyInfo/technology/stories/entries/crunchyroll_anime-award-2025/
- MediaLinkPro — "50,000 Episodes in 90 Days: Inside Crunchyroll's Global
  Anime Supply Chain" (2026-09-03, SDVI Rally / TMT Polaris case study):
  https://medialinkpro.net/blog/crunchyroll-global-anime-media-supply-chain-20260903
- The Broadcast Knowledge — "Edge Compute and the CDN" (Katana,
  Lambda@Edge, 12+ session requests): https://thebroadcastknowledge.com/2020/11/16/video-edge-compute-and-the-cdn
- Crunchyroll Engineering (Medium, via search snippets — direct fetch
  bot-blocked at research time): "Velocity — Crunchyroll's Universal React
  Player" (2020-02-03); "Katana: Lessons Learned from Slicing HLS and Dicing
  Dash on the FaaS Edge" (2020-11-10); "Stabilizing & Improving Crunchyroll
  Service" (Ellation-Tech, monolith→microservices history).
- Educative — "Crunchyroll System Design Explained" (2026-03-10, secondary
  synthesis): https://educative.io/blog/crunchyroll-system-design
- Polygon — "The future of fansubs in a simulcasts world" (2019-01-09,
  follow-the-sun translation operations):
  https://www.polygon.com/2019/1/9/18171014/anime-fansubs-translation-streaming-crunchyroll
- Live browser checks of crunchyroll.com during this project (Dec 2026):
  computed DM Sans UI font, series page (Black Clover / Heavy Knight),
  watch page playback (E172), account settings pages.
