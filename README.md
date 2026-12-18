# VyukAnimeTube

A data-driven anime discovery platform focused on anime metadata, recommendation analysis, and finding legitimate streaming sources.

## Project status

**Development prototype — not production-ready.**

The current catalogue contains fictional demo entries. They are marked as demo data and are not real anime recommendations.

## Features

- React + TypeScript frontend
- FastAPI backend
- Anime catalogue API
- Search and genre filtering
- Saved anime collection (currently in browser memory)
- Metadata ingestion pipeline
- Duplicate detection
- Recommendation ranking and related-anime analysis
- Data provenance and source approval checks
- Local recommendation submission prototype
- Automated test suite

## Architecture

```text
VyukAnimeTube/
├── backend/       # FastAPI application
├── frontend/      # React + TypeScript interface
├── data/
│   ├── seed/      # Demo catalogue
│   ├── sources/   # Source approval registry
│   └── private/   # Local private submission storage
├── pipeline/
│   ├── ingestion/
│   ├── deduplication/
│   ├── recommendations/
│   ├── ranking/
│   ├── export/
│   ├── sources/
│   └── submissions/
├── docs/          # Project documentation
└── tests/         # Automated tests
```

## Requirements

- Python 3.12
- Node.js and npm
- Git

## Run locally

### Backend

From the project root:

```bash
backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

Backend: http://127.0.0.1:8000  
API documentation: http://127.0.0.1:8000/docs

### Frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend: http://localhost:5173

## Run tests

From the project root:

```bash
backend/.venv/bin/python -m pytest tests -v
```

## Data and permissions

The project is designed to use metadata and recommendation information only when its use is permitted.

- Source approval must be reviewed before production ingestion.
- User submissions require consent and moderation.
- Unverified sources must not be treated as approved.
- Demo records are not real catalogue entries.
- Streaming availability should use legitimate, authorised providers.
- This project does not host or distribute anime video files.

The source registry is an internal project safeguard, not proof of legal permission. Each source still requires independent review of its terms, licences, and applicable requirements.

## Current limitations

- The catalogue currently uses fictional demo records.
- Persistent user accounts are not implemented.
- Saved anime are not yet stored in a database.
- Public submission workflows need stronger consent, privacy, moderation, and withdrawal controls.
- Production data sources have not yet been approved.
- Deployment and production security reviews remain outstanding.

## Development

This repository is actively evolving. Features and architecture may change as the project develops.
