# VyukAnimeTube

A data-driven anime discovery platform focused on anime metadata, recommendation analysis, and finding legitimate streaming sources.

## Project status

**Development prototype — not production-ready.** The current catalogue contains fictional demo entries. They are not real anime recommendations.

## Architecture

The platform is being developed as an anime-first modular monolith, with clear domain boundaries for catalog, discovery, availability, playback, and personal library. See [Platform Architecture](docs/PLATFORM_ARCHITECTURE.md) for the target design inspired by public Crunchyroll engineering practices and HackerTube's curated-discovery approach.

```text
Permitted metadata + recommendation evidence
                  |
                  v
        Ingestion and validation
                  |
                  v
       Deduplication and provenance
                  |
                  v
      Recommendation ranking engine
                  |
          +-------+--------+
          |       |        |
       Rankings Related  Taxonomy
          |       |        |
          +-------+--------+
                  |
            JSONL / JSON
                  |
                  v
             FastAPI
                  |
                  v
        React + TypeScript UI
```

## Current features

- React + TypeScript frontend
- FastAPI backend
- Demo anime catalogue, search, and genre filtering
- Embedded player and episode selector for reviewed official video sources\n- Browser-local Continue Watching progress and resume for supported YouTube embeds\n- JSON export/import backups for My List and watch progress
- Metadata ingestion and validation pipeline
- Duplicate detection and recommendation ranking
- Related-anime similarity export
- Recommendation reason-tag taxonomy
- Source approval and consent safeguards
- Automated tests

## Run locally

### Backend

From the repository root:

```bash
backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

API docs: http://127.0.0.1:8000/docs

### Frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend: http://localhost:5173

## Build recommendation exports

The pipeline writes rankings, related-anime results, and taxonomy files to the output directory:

```bash
backend/.venv/bin/python -m pipeline.export.build tests/fixtures/recommendations.jsonl data/exports
```

The fixture is synthetic test data. Do not present its output as real community recommendations.

To serve exports from another directory, set `VYUK_DATA_DIR` before starting the API.

## Data-engine API

- `GET /api/v1/catalog` — current catalogue (demo seed fallback)
- `GET /api/v1/canonical/anime` — canonical anime identities
- `GET /api/v1/canonical/anime/{anime_id}` — canonical detail, seasons, episodes, and region-cleared provider offers
- `GET /api/v1/metadata/catalog` — metadata records from production-approved sources only
- `GET /api/v1/watch/episodes` — reviewed official video episodes only
- `GET /api/v1/recommendations/rankings` — processed recommendation rankings
- `GET /api/v1/anime/{anime_id}/related` — related-anime results
- `GET /api/v1/taxonomy` — recommendation reason tags
- `GET /api/health` — API health

Pipeline endpoints return empty results with a `not_built` source status until exports exist. The metadata catalogue returns `no_approved_metadata` until at least one metadata source is explicitly approved in the source registry. Pending sources are never exposed by this endpoint.

## Run tests

```bash
backend/.venv/bin/python -m pytest tests -v
```

## Data permissions and safety

- Use metadata and recommendation material only when its use is permitted.
- Independently review source terms, licences, and applicable requirements.
- The internal source registry is a safeguard, not proof of legal permission.
- User submissions require consent, moderation, privacy protections, and withdrawal controls.
- Do not treat synthetic fixtures or demo records as real community evidence.
- Streaming availability must point to legitimate, authorised providers.
- This project does not host or distribute anime video files.
- Video entries must be reviewed for rights, official-channel status, and embedding availability before being added. The review flags are an internal workflow safeguard, not legal proof.
- YouTube age-restricted videos may not play on third-party websites; use the provider's own playback page when embedding is unavailable.

## Current limitations

Persistent user accounts, PostgreSQL storage, production-approved data sources, public submission workflows, deployment, and production security reviews are not implemented.
