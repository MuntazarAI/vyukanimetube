# VyukAnimeTube

**An anime-first discovery and viewing experience.** Explore series, browse seasons and episodes, keep a personal watchlist, and find legitimate places to watch — with a cinematic orange-and-black interface.

VyukAnimeTube takes inspiration from the anime-focused browsing experience of Crunchyroll and the evidence-led discovery approach of HackerTube. It has its own identity and implementation; it does not use their proprietary code, branding, or private systems.

> **Project status:** active development prototype. The core browsing, local library, discovery pipeline, and reviewed-provider playback foundations are implemented. This is not yet a public production streaming service.

## What works today

- **Anime-first interface:** featured artwork, search, genre browsing, live paginated anime metadata discovery, series details, season-aware episode navigation, and a poster-led library.
- **My List:** save and remove titles locally in the browser.
- **Continue Watching:** save supported YouTube playback progress locally and resume where the provider permits.
- **Library backup:** export and restore My List and watch progress using versioned JSON backups.
- **Provider-aware watch catalogue:** only explicitly approved episode offers can appear as playable embeds; unapproved discoveries remain external review candidates.
- **Discovery review queue:** inspect discovered uploads, suggested categories, technical-check results, and manual-review requirements.
- **Live metadata discovery:** read-only AniList GraphQL search with title/genre filters, pagination, bounded response sizes, and short in-memory caching. Results are clearly marked metadata-only and never grant playback rights.
- **Data pipeline:** metadata validation, canonical anime/season/episode models, duplicate detection, explainable recommendation ranking, and related-anime exports.
- **FastAPI + React:** a modular-monolith backend and TypeScript frontend with automated tests.

## Important catalogue status

The app deliberately separates **discovery**, **technical availability**, and **permission to play**. A public YouTube upload, an official-looking channel, or a successful technical check does not prove that an episode is authorised for embedding or distribution in India.

The approved playback list is populated only after the required human review evidence is recorded. The repository's current approved episode data is empty, so a fresh checkout may show no playable episodes. This is intentional: the project must not invent approvals or expose unreviewed videos as playable.

## Screens and experience

- Home and curated anime discovery
- Search and genre browsing
- Anime details and My List
- Personal collection statuses: Plan to Watch, Watching, Completed, On Hold, and Dropped
- Series / season / episode browser
- Continue Watching and playback progress
- Versioned library backups that preserve collection statuses and accept older version-1 backups
- Official-source playback handoff and discovery review

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Python, FastAPI, Pydantic |
| Data | JSON / JSONL catalog and pipeline artifacts |
| Testing | pytest, TypeScript compiler, Vite production build |

## Run locally

### 1. Backend

From the repository root:

```bash
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

API health: http://127.0.0.1:8000/api/health  
Interactive API docs: http://127.0.0.1:8000/docs

### 2. Frontend

In a second terminal:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:5173.

The frontend reads `VITE_API_BASE_URL` from its environment. The default is `http://127.0.0.1:8000`. Set it to the backend origin when the frontend and API are hosted separately. Restart Vite after changing the value.

For a separately hosted frontend, configure the backend's `VYUK_CORS_ORIGINS` environment variable with a comma-separated list of exact frontend origins (for example, `https://app.example.com`). The local Vite origins remain the defaults when this variable is unset. Do not use `*` for a credentialed or private deployment.

## Tests and production build

From the repository root:

```bash
backend/.venv/bin/python -m pytest tests -q
cd frontend
npm run build
npm run lint
```

## API overview

The backend exposes these read endpoints:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | API health |
| `GET /api/v1/catalog` | Seed catalogue (demo fallback) |
| `GET /api/v1/metadata/catalog` | Explicitly approved metadata |\n| `GET /api/v1/discovery/anime?search=&genre=&page=1&per_page=24` | Live, read-only AniList metadata discovery (not playback approval) |
| `GET /api/v1/canonical/anime` | Canonical anime identities |
| `GET /api/v1/canonical/anime/{anime_id}` | Anime, seasons, episodes, and region-filtered offers |
| `GET /api/v1/canonical/watch?region=IN` | Region-filtered canonical playback catalogue |
| `GET /api/v1/watch/episodes` | Reviewed official video episodes |
| `GET /api/v1/watch/discovered` | Unapproved discovery candidates |
| `GET /api/v1/recommendations/rankings` | Built recommendation rankings |
| `GET /api/v1/anime/{anime_id}/related` | Related-anime results |
| `GET /api/v1/taxonomy` | Recommendation reason tags |

Pipeline-backed endpoints return an explicit empty / not-built status until their approved inputs and exports exist. Pending metadata sources are not exposed as approved catalogue entries.

## Repository map

```text
backend/app/       FastAPI routes and catalog read models
data/              Seed, canonical, watch-review, and export data
docs/              Architecture and project decisions
frontend/src/      React application and playback experience
pipeline/          Ingestion, validation, deduplication, ranking, discovery
tests/             Backend and pipeline regression tests
```

See [docs/PLATFORM_ARCHITECTURE.md](docs/PLATFORM_ARCHITECTURE.md) for domain boundaries, review gates, and the phased architecture.

## Safety, permissions, and privacy

- Use metadata, artwork, and recommendation inputs only where their terms and licences permit.
- Do not download, proxy, host, or redistribute third-party anime video.
- Verify individual episode identity, rights evidence, India availability, embedding permission, and audience suitability before approving playback.
- Technical checks are not legal clearance; internal review flags are not legal proof.
- Use official provider pages when embedding is unavailable or not permitted.
- Watchlist and playback progress are browser-local. The current prototype has no user accounts or server-side library sync.
- Never commit API keys, credentials, private user data, or unreviewed source dumps.

## Current limitations

- No production deployment or production security review.
- No persistent user accounts, subscriptions, payments, or cloud library sync. Collection statuses remain local to the browser until exported.
- Live AniList metadata discovery is available; locally approved metadata feeds remain separate and require source review.
- No approved playable episode records are currently bundled.
- Discovery suggestions and synthetic fixtures are not endorsements or verified community recommendations.
- Availability and embed support can change at the provider.

## Roadmap

1. Improve catalog metadata quality and anime identity matching.
2. Make the human rights / region / age-suitability review workflow clearer and auditable.
3. Expand legitimate provider integrations without bypassing provider restrictions.
4. Improve accessibility, responsive behavior, and frontend/API deployment configuration.
5. Add persistent storage and accounts only after a separate privacy and security design.

## License

No open-source licence is currently declared. All rights remain with their respective owners unless a licence is added to this repository.
