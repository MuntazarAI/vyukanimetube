# Approved watch-record adapter

`pipeline.catalog.adapters.build_catalog_from_approved_episodes` converts the
existing manually approved watch-record format into the canonical catalog
entities defined in `pipeline.catalog.schema`.

The adapter is deliberately one-way and conservative:

- It accepts only records already marked approved with every explicit review
  gate set to true.
- It requires an HTTPS rights-evidence URL and an explicit India region entry.
- It validates YouTube video IDs and episode metadata, and rejects duplicates.
- It groups episodes under a deterministic anime identity derived from the
  normalized title.
- It creates a provider offer only for records that passed those checks.
- It does not discover videos, infer rights from channel ownership, approve
  content, or write to the canonical catalog file.

The function returns a validated `CatalogStore` and a list of rejected-record
reasons. An empty approval list yields an empty catalog. The caller remains
responsible for persistence and any future human review of changed rights or
availability.
