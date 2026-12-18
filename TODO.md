# VyukAnimeTube — Todo List

Goal: like Crunchyroll for users, like HackerTube for how video plays.
New episode every week, watch inside the site, login like Crunchyroll.

## Decisions made (best choices)

1. **Playback: HackerTube way.** Video plays *inside* our page (YouTube frame
   inside our website). User never leaves our site. We do NOT copy, download,
   or host video files. Crunchyroll's own player needs paid licences + big
   servers — later, only if licences are bought.
2. **Login: Google first.** Safest and fastest. Google keeps the password,
   we never store passwords. Email + password only later if needed.
3. **Catalogue: list everything, watch what's legal.**
   - Every anime title can be *listed* (20,000+ from AniList: poster, story).
   - *Watching* only where free + legal (official Muse / Ani-One India
     YouTube uploads, embed allowed, India OK).
   - Everything else: "Watch on Crunchyroll" / official link button.
   - We can never legally put all 1,300+ Crunchyroll series (46,000+
     episodes) here without buying licences like Crunchyroll did.
4. **Weekly episodes: official channels + fast approval.**
   Crunchyroll gets episodes from Japan in 1 hour (paid deal).
   We get them from official YouTube channels (Muse Asia Simulcast,
   Ani-One, Muse India) — same day or next day after we approve.
5. **Audio + subtitles: only what's real in the source video.**
   - Subtitle picker on our page (only verified languages per episode).
   - Audio tracks chosen in player settings when the video has them.
   - Same episode, two official versions (e.g. Japanese sub + Hindi dub)
     shown side by side — user picks.
   - No own dubbing studio, no fake subtitle promises.

## Phase 0 — Fix basics first

- [x] Fix lint errors in `frontend/src/ProgressPlayer.tsx` (refs set during render)
- [x] Add lint step to CI (`.github/workflows/ci.yml`) so it cannot slip again
- [x] Browser title: change `frontend` to `VyukAnimeTube` + add page description
- [x] Delete dead file `frontend/src/App.css` and unused Vite/React logo assets

## Phase 1 — Weekly new episodes (the Crunchyroll feeling)

- [x] Daily auto-find of new uploads from 11 official channels
      (`.github/workflows/watch-discovery.yml`, 165 candidates already found)
- [ ] Fast approval screen: new candidates list + technical checks + one-click / batch approve
      (review queue UI exists; first-batch packet prepared in
      `docs/FIRST_REVIEW_BATCH.md` — 33 India-channel videos in 8 series groups,
      all technical checks passing; awaiting owner rights-evidence sign-off)
- [x] Approve first batch from Muse India / Ani-One India / Muse Hindi Dub
      (owner-approved; 23 episodes compiled + API-verified: Iruma-kun S3 Hindi
      Dub E5–12, Hunter×Hunter Hindi Dub E102–108, Mushoku Tensei S3 Hindi Dub
      E1–3, My Hero Academia S4 E67–69 EN Sub + Hindi Dub versions;
      packet in `docs/FIRST_REVIEW_BATCH.md`)
- [x] "New episodes" shelf in the watch section (newest `air_date` first)
- [ ] Weekly routine: approve each week's new episodes the day they upload

## Phase 2 — Watch inside our site (HackerTube way)

- [x] Video already plays inside VyukAnimeTube page (embedded player),
      Continue Watching + resume already work
- [x] Polish player area: newest/resume episode auto-opens, poster + banner
      on every episode (verified in browser: 23/23 thumbnails load)
- [ ] Real page URLs per anime (shareable links, working Back button)
- [ ] If a channel blocks embedding: fall back to "Open official source" button

## Phase 3 — Subtitles + audio choice

- [x] Subtitle picker exists in player (shows only verified languages)
- [x] During episode approval, record the *real* subtitle languages and
      audio tracks for that episode (`subtitle_languages`, `audio_languages`)
      (done for the first batch; compiler + canonical adapter now preserve them)
- [ ] Audio note/choice shown per episode (player Settings → Audio track)
      (note exists in player; dub/sub version choice needs UI grouping next)
- [ ] Show sub + dub versions of the same episode side by side when both
      official uploads exist (e.g. Muse Asia + Muse Hindi Dub)

## Phase 4 — Every anime listed

- [ ] Bulk-load top 300–500 popular titles into our catalogue (AniList popularity)
- [ ] Pagination for catalogue endpoints + frontend lists
      (unlocks 2,000 → 20,000 titles later without slow pages)
- [ ] Every title page: poster, story, score, seasons + episode list
- [ ] Watch button rules:
  - Free + legal here → Play button (inside our site)
  - Official YouTube only → Play here if embedding allowed, else link out
  - Crunchyroll only → "Watch on Crunchyroll" link

## Phase 5 — Login (Google first — decided)

- [ ] Add a real database (PostgreSQL) for users, My List, watch progress
- [ ] Google login only (no passwords stored by us)
- [ ] Sync: My List, collection status, and watch progress follow the user
      on every device (today: browser-only on one device)
- [ ] Security + privacy check before public launch
      (safe sessions, no plain passwords, data rules documented)

## Phase 6 — Later, only if needed

- [ ] Email + password login (only if users ask for it)
- [ ] Multiple profiles per account
- [ ] Premium / payments
- [ ] Own video hosting + own player — ONLY with paid licences
      (licence money + servers + copy protection; business decision, not coding)
- [ ] Scale-up: search index, caching/CDN for artwork, deployment config
      (only when user numbers justify it)

## Hard rules (never break)

- No episode plays here without rights + region + embed checks recorded.
- No downloading, copying, or re-hosting YouTube video files.
- No fake ratings, votes, or subtitle/audio promises.
- Unapproved discoveries stay in the review queue, never in the player.

## From the Crunchyroll study (`docs/CRUNCHYROLL_STUDY.md`)

Adopt next, in order:

- [ ] User action: create a free YouTube Data API key (Google Cloud) and set
      repo secret `YOUTUBE_API_KEY` (`gh secret set YOUTUBE_API_KEY`). CI
      plumbing is done: full-archive discovery + technical verify activate
      automatically when the secret exists; without it, recent-feed mode
      continues unchanged.
- [ ] After the first full-archive scan: approve Japanese-audio versions
      wherever embedding is allowed (Ani-One pattern); keep Muse
      EN-sub versions as link-only (embedding disabled by channel,
      browser-verified Dec 2026).
- [ ] Google login + Postgres (Phase 5): server-side watchlist, progress,
      profiles, per-profile audio/subtitle defaults.
- [ ] Deployment: Docker/hosting for backend + static frontend; health
      endpoint and CORS env already exist.
- [ ] Scheduled re-verification of approved offers (embed/region checks)
      in CI once the API key exists.
- [ ] Release calendar page (episodes by day — data already collected).
- [ ] Catalogue storage + pagination before any search index; microservices
      only when monolith pain is proven (playback path isolation first).
- [ ] Never copy without licences/money/team: own transcoding/DRM/CDN
      hosting, 1-hour simulcast, own dubbing studios, 12-language subtitles,
      offline downloads.
