# Catalog Domain Contracts

The canonical catalog is an additive domain layer. Existing ingestion records,
metadata exports, and approved YouTube episode files remain compatible and are
not automatically migrated.

## Entity relationships

- `FranchiseRecord` groups related works without merging their identities.
- `CatalogAnime` is the canonical identity for one series, film, OVA, ONA,
  special, or other anime work.
- `SeasonRecord` orders seasons, cours, specials, or collections for an anime.
- `EpisodeRecord` identifies an episode independently of its viewing source.
- `ProviderOffer` links an anime or episode to one provider's regional offer.

All IDs are stable application-owned identifiers. External metadata IDs remain
in `CatalogAnime.external_ids`; source provenance is retained in
`metadata_sources`.

## Playback safety

An episode record does not imply that it can be watched. A provider offer is
playable in a region only when its availability is marked available, that
region is listed, rights and audience suitability are reviewed, and rights
evidence is present. Embed offers additionally require an embed URL and an
explicit embedding review. Provider-page offers do not require an embed URL.

Technical discovery checks and an official channel designation are not rights
clearance. Existing human approval workflows remain authoritative until a
deliberate migration unifies them with these contracts.

## Compatibility and migration

The existing `pipeline.ingestion.schema.AnimeRecord` and
`StreamingOffer` remain unchanged for current ingestion adapters. New code
should use `pipeline.catalog.schema` for canonical catalog entities. A future
migration should map source records into canonical entities with explicit
identity matching, conflict handling, and regression tests; it must not infer
season or episode relationships from ambiguous upload titles.


## Canonical catalog read API

The validated aggregate is stored at `data/catalog/catalog.json` (or the
path supplied through `VYUK_CANONICAL_CATALOG_PATH`). The store validates
unique IDs and every franchise, season, episode, and provider-offer reference
before serving data.

- `GET /api/v1/canonical/anime` lists canonical anime identities.
- `GET /api/v1/canonical/anime/{anime_id}` returns one anime with ordered
  seasons, episodes, and only provider offers that pass the requested region's
  availability, rights, evidence, and audience gates. The `region` query
  parameter defaults to `IN`.

The initial data file is intentionally empty. Existing demo titles, external
metadata records, and discovered YouTube uploads are not silently promoted
into canonical anime or playable episodes. They require explicit identity
matching and rights review before migration.
