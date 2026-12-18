import pytest
from pydantic import ValidationError

from pipeline.catalog.schema import (
    CatalogAnime,
    EpisodeRecord,
    FranchiseRecord,
    ProviderOffer,
    SeasonRecord,
)


def test_catalog_entities_model_franchise_series_season_and_episode():
    franchise = FranchiseRecord(id="franchise-1", name="Example Universe")
    anime = CatalogAnime(
        id="anime-1",
        franchise_id=franchise.id,
        title="Example Anime",
        kind="tv",
        status="completed",
        release_year=2024,
        metadata_sources=["kitsu"],
    )
    season = SeasonRecord(
        id="season-1",
        anime_id=anime.id,
        title="Season 1",
        season_number=1,
    )
    episode = EpisodeRecord(
        id="episode-1",
        anime_id=anime.id,
        season_id=season.id,
        title="The Beginning",
        episode_number=1,
        duration_seconds=1440,
    )

    assert anime.franchise_id == franchise.id
    assert season.anime_id == anime.id
    assert episode.season_id == season.id
    assert episode.episode_number == 1


def test_episode_requires_positive_episode_number():
    with pytest.raises(ValidationError):
        EpisodeRecord(
            id="episode-1",
            anime_id="anime-1",
            title="Invalid",
            episode_number=0,
        )


def test_provider_offer_is_not_playable_without_all_review_gates():
    offer = ProviderOffer(
        id="offer-1",
        anime_id="anime-1",
        episode_id="episode-1",
        provider="YouTube",
        region_codes=["in"],
        offer_type="free",
        playback_mode="embed",
        official_url="https://www.youtube.com/watch?v=abcdefghijk",
        embed_url="https://www.youtube-nocookie.com/embed/abcdefghijk",
        availability_status="available",
    )

    assert offer.region_codes == ["IN"]
    assert offer.is_playable_in("IN") is False


def test_provider_offer_becomes_playable_only_after_review_and_region_match():
    offer = ProviderOffer(
        id="offer-1",
        anime_id="anime-1",
        episode_id="episode-1",
        provider="YouTube",
        region_codes=["in"],
        offer_type="free",
        playback_mode="embed",
        official_url="https://www.youtube.com/watch?v=abcdefghijk",
        embed_url="https://www.youtube-nocookie.com/embed/abcdefghijk",
        availability_status="available",
        rights_reviewed=True,
        embedding_reviewed=True,
        audience_suitable=True,
        rights_evidence_url="https://example.org/rights-review",
    )

    assert offer.is_playable_in("IN") is True
    assert offer.is_playable_in("US") is False


def test_provider_page_does_not_require_an_embed_url():
    offer = ProviderOffer(
        id="offer-2",
        anime_id="anime-2",
        provider="Example Provider",
        region_codes=["GB"],
        offer_type="subscription",
        official_url="https://example.org/anime",
        playback_mode="provider_page",
    )

    assert offer.embed_url is None
    assert offer.is_playable_in("GB") is False


def test_embed_offer_requires_embed_url():
    with pytest.raises(ValidationError):
        ProviderOffer(
            id="offer-3",
            anime_id="anime-3",
            provider="Example Provider",
            region_codes=["IN"],
            offer_type="free",
            official_url="https://example.org/anime",
            playback_mode="embed",
        )


def test_provider_offer_rejects_invalid_region_codes():
    with pytest.raises(ValidationError):
        ProviderOffer(
            id="offer-4",
            anime_id="anime-4",
            provider="Example Provider",
            region_codes=["IND"],
            offer_type="free",
            official_url="https://example.org/anime",
        )
