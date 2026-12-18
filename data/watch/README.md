# VyukAnimeTube YouTube watch catalogue

## Official channel discovery

The project tracks uploads from official distributor, studio, and franchise channels listed in `official_channels.json`. Channel identity is a discovery starting point only; it does not approve every video or prove India distribution rights.

Refresh discovery locally:

```bash
python pipeline/watch_discovery.py
YOUTUBE_API_KEY='your-key' python pipeline/watch_discovery.py
```

The API-key mode scans channel upload playlists; without a key, the public Atom feed provides recent uploads. The key is read from the environment and must never be committed.

## Technical checks

Run optional YouTube API checks:

```bash
YOUTUBE_API_KEY='your-key' python pipeline/watch_verify.py
```

The verifier checks channel identity, public status, embedding, India region availability, and age restriction. A technical pass is not rights clearance, episode identification, or audience approval.

## Manual approval workflow

Every discovery starts as `pending_review`. The approved player reads only `approved_episodes.json`. Do not copy all technically passing candidates into that file.

1. Review the exact upload and confirm it is a complete, correctly identified episode from the rights-holder or its authorised distributor.
2. Confirm the rights announcement or licence specifically covers the title, video, territory (India), and embedding/distribution use. Record the exact HTTPS evidence page.
3. Verify that the video can be embedded and played in India.
4. Review the episode's audience suitability.
5. Add one record for that exact video to `manual_reviews.json`, using the fields below.
6. Run `python pipeline/watch_review.py`. The script checks the technical gates, registered channel identity, and every explicit human-review field before adding the episode to the approved catalogue.

Example manual review record (replace every example value only after checking the actual video and rights evidence):

```json
[
  {
    "video_id": "abcdefghijk",
    "anime_title": "Verified anime title",
    "episode_number": 1,
    "episode_title": "Verified episode title",
    "season_title": "Season 1",
    "season_number": 1,
    "episode_synopsis": "A synopsis verified by the reviewer.",
    "duration_seconds": 1440,
    "air_date": "2024-01-05",
    "thumbnail_url": "https://images.example/verified-episode-thumbnail.jpg",
    "rights_reviewed": true,
    "embedding_reviewed": true,
    "audience_suitable": true,
    "rights_evidence_url": "https://rights-holder.example/actual-title-announcement",
    "available_regions": ["IN"],
    "reviewed_by": "reviewer name"
  }
]
```

Season title/number, synopsis, runtime, air date, and thumbnail are optional. Supply them only when verified for that exact episode; the compiler rejects malformed dates, invalid values, and non-HTTPS thumbnails. The example is a schema illustration, not an approval. Never mark a review true based only on the channel name, YouTube API result, or a search snippet. If any evidence is missing or unclear, leave the video out of `manual_reviews.json`.

The review compiler preserves existing approved records, rejects duplicate video IDs, and reports rejected entries. It does not fetch, copy, download, or bypass videos.

## Approved episode record

The compiler writes the fields consumed by the watch API, plus reviewer and review timestamp metadata. The backend independently filters records and exposes only those meeting its playback gates.

## Artwork, subtitles, and audio

Approved records may include `poster_url`, `banner_url`, `subtitle_languages`, and `audio_languages` only when those assets/tracks are verified for the exact episode. YouTube's IFrame Player API does not provide programmatic audio-track selection; viewers use the YouTube player's own audio settings.
