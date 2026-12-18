# VyukAnimeTube Platform Architecture

## Purpose

Build an anime-first discovery and viewing experience that borrows proven product and engineering ideas from Crunchyroll and HackerTube while keeping VyukAnimeTube's own identity, code, and scale.

This is an architecture direction, not a claim that this prototype already has production-scale streaming infrastructure.

## Design references

- **Crunchyroll's public engineering approach:** client applications backed by scalable backend services; anime-aware content structures that connect series, seasons, arcs, and films; language and subtitle metadata; reusable playback behavior; operational reliability and continuous improvement. See [Sony's 2025 engineering interview](https://www.sony.com/en/SonyInfo/technology/stories/entries/crunchyroll_anime-award-2025/) and [Crunchyroll's Velocity player article](https://medium.com/crunchyroll/velocity-crunchyrolls-universal-react-player-e70a61b6dfa7).
- **HackerTube's public product approach:** curated video discovery, evidence and context for why an item is recommended, useful topic shelves, transparent ranking, and a calmer interface than an engagement-maximizing feed. See [HackerTube](https://hackertube.org/) and [Andrej Karpathy's project description](https://karpathy.bearblog.dev/hacker-tube/).

We adopt the ideas, not proprietary code, branding, datasets, or undocumented internal systems.

## Architecture principles

1. **Anime is the domain.** Model franchises, series, seasons, cours, specials, films, and episodes explicitly. Do not infer a complete series structure from a YouTube upload title.
2. **Discovery is separate from availability.** Finding a video never makes it an approved episode or a playable source.
3. **Provenance travels with data.** Store where metadata and recommendation signals came from, when they were checked, and what review status applies.
4. **Playback is provider-neutral.** The application talks to a playback adapter; each provider integration handles its own URL, embed, region, and capability rules.
5. **Local-first personalization.** Begin with browser-local watchlist, progress, and preferences. Add accounts and server sync only when there is a clear need and a secure design.
6. **Modular monolith first.** Keep a clean separation between domains inside the current FastAPI backend. Do not split into microservices until traffic, team ownership, or operational evidence justifies it.
7. **Fan-first, safe-by-default.** Clear age suitability, region, language, and provider availability. Avoid autoplay traps, misleading thumbnails, fabricated ratings, and unverified social proof.
8. **Continuous improvement.** Tests, source freshness, API health, accessibility, and playback success are release criteria—not afterthoughts.

## Target system

```text
 React web client
 ├── Home / curated shelves
 ├── Search and browse
 ├── Anime detail / season / episode pages
 ├── Watch page and provider player
 └── My Library (local-first)
          |
          v
       FastAPI
 ├── Catalog domain
 ├── Discovery and search domain
 ├── Availability and rights domain
 ├── Playback adapter domain
 ├── Personal library API (later, when accounts exist)
 └── Health and operational endpoints
          |
          +-------------------------------+
          |                               |
          v                               v
 Curated content pipeline          Approved data stores
 ├── Source connectors              ├── Anime metadata
 ├── Raw candidate staging          ├── Series / season / episode
 ├── Normalization                  ├── Provider availability
 ├── Identity matching              ├── Review evidence
 ├── Deduplication                  └── Search / discovery exports
 ├── Quality and suitability checks
 └── Human approval gates
          |
          v
 Official provider playback
 (privacy-conscious embed or provider page;
  no unauthorized video hosting)
```

## Domain boundaries

### 1. Catalog

Canonical entities and relationships:

- **Franchise:** umbrella identity connecting related works.
- **Anime:** a distinct series or film entry with canonical and alternate titles.
- **Season / cour:** ordered grouping within a series; optional when source metadata does not support it.
- **Episode:** stable episode identity, number, title, synopsis, duration, and ordering.
- **Asset metadata:** poster, banner, still, credits, and language labels, each with its own source and usage permission.

Keep external IDs and source records alongside canonical IDs. A sequel or film must not be silently merged into the wrong season.

### 2. Availability and rights

Represent each viewing option as a separate provider offer:

- provider and canonical provider URL;
- linked episode or film identity;
- supported regions and last-checked time;
- audio and subtitle languages;
- playback mode (approved embed or provider-site link);
- technical checks and human review evidence;
- age-suitability status and review state.

Only records that pass all required technical and human review gates may appear as playable embeds. If embedding is unavailable, show the legitimate provider page when verified. A public upload or official-looking channel is not, by itself, rights clearance.

### 3. Discovery and recommendations

Use a HackerTube-inspired curation pipeline:

- Build shelves from verified catalog data and explicitly permitted recommendation sources.
- Preserve the reason and source behind each recommendation.
- Deduplicate by canonical work and episode identity, not just title text.
- Show useful categories and editorial collections.
- Prefer explainable ranking signals over opaque engagement optimization.
- Never invent community votes, reviews, popularity, or recommendation evidence.

### 4. Playback

The UI should not contain provider-specific assumptions throughout the application. Use a small provider adapter contract that returns:

- whether the offer can be embedded;
- a validated provider URL or embed descriptor;
- region and age-suitability result;
- available audio/subtitle options;
- provider fallback URL and clear error state.

The first implementation should support only the already-reviewed YouTube embed flow. Add other providers only after their official integration and permission requirements are reviewed. Do not proxy, download, or re-host third-party video.

### 5. Personal library

Start without requiring accounts:

- watchlist;
- recently watched;
- episode progress where the provider and browser permit it;
- preferred audio/subtitle language;
- hidden categories and simple recommendation preferences.

Keep this data in browser storage initially, with clear reset/export behavior. If accounts are introduced later, add authentication, authorization, retention rules, and secure synchronization as a separate project phase.

## Repository mapping today

The current repository is a prototype and already has useful foundations:

| Existing area | Responsibility |
|---|---|
| `frontend/` | React + TypeScript application |
| `backend/app/` | FastAPI endpoints and read models |
| `pipeline/ingestion/` | Metadata ingestion and validation |
| `pipeline/deduplication/` | Duplicate detection |
| `pipeline/ranking/` | Recommendation ranking |
| `pipeline/recommendations/` | Related-item exports |
| `pipeline/watch_*.py` | YouTube discovery, technical checks, and manual review |
| `data/watch/` | Channel registry, candidate queue, reviews, approved episodes |
| `tests/` | Backend and pipeline regression tests |

Keep this structure working while introducing clearer domain contracts. Avoid a large rewrite.

## Phased implementation plan

### Phase 1 — Domain contracts and documentation
- Define canonical franchise/anime/season/episode identities.
- Define provider-offer and review-state contracts.
- Document API ownership and data provenance.
- Add contract tests before migrating existing data.

### Phase 2 — Anime detail and season navigation
- Add a canonical anime detail API and page.
- Add season/cour and episode navigation.
- Show metadata source and provider availability clearly.
- Keep unreviewed candidates out of the playable episode list.

### Phase 3 — Discovery quality
- Add curated home shelves and meaningful topic/category pages.
- Add explainable recommendation reasons and source links.
- Improve search across canonical titles, alternate titles, episodes, and genres.
- Add freshness and duplicate monitoring to the ingestion pipeline.

### Phase 4 — Playback experience
- Extract provider-specific playback into adapters.
- Add accessible loading, unavailable, region-blocked, and provider-fallback states.
- Add subtitle/audio metadata only when verified.
- Add playback telemetry that avoids collecting unnecessary personal data.

### Phase 5 — Personal library
- Persist watchlist and progress locally.
- Add continue-watching and resume behavior only when reliable.
- Consider accounts and sync only after a security and privacy review.

### Phase 6 — Scale when justified
- Add PostgreSQL for canonical catalog and user data when the data volume or concurrency needs it.
- Add a dedicated search index only when database search is insufficient.
- Add background workers/queues for ingestion and refresh jobs when schedules and volume require them.
- Add caching, CDN delivery, and service separation only with measured performance requirements.
- Define service-level indicators for API availability, search latency, metadata freshness, and playback handoff success.

## Non-goals for the current prototype

- Reproducing Crunchyroll's private internal architecture or proprietary player.
- Launching a microservice fleet on a small development machine.
- Hosting or distributing copyrighted anime video.
- Treating all YouTube uploads as legal or available for playback.
- Claiming global availability without checking each provider and region.
- Building account, payment, or subscription systems before core catalog and playback behavior are reliable.

## Release gates

Every meaningful change should pass:

1. Backend test suite.
2. Frontend TypeScript and production build.
3. Regression tests for approval and region gates.
4. No secrets in source control or frontend bundles.
5. No unreviewed video promoted to playable status.
6. Documentation updated when API or data contracts change.
