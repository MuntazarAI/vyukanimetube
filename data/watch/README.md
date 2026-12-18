# VyukAnimeTube YouTube watch catalogue

## Official channel discovery

The project tracks public upload feeds from these India-focused official distributor channels:

- Muse India: https://www.youtube.com/@MuseIndiaChannel
- Muse India - Best Anime Collection: https://www.youtube.com/@MuseINCollection
- Ani-One India: https://www.youtube.com/@AniOneIN
- Ani-Mi Asia: https://www.youtube.com/@AnimiforAsia (selected titles only; check each video's territory announcement)
- Anime! on TMS Official Channel: https://www.youtube.com/@AnimeonTMSOfficialChannel (studio channel; check each video's India rights and availability)
- GUNDAM CHANNEL INTL: https://www.youtube.com/@GundamInfo (franchise channel; check each video's India rights and availability)

Channel identity is only a discovery starting point. A channel's verified status does not automatically approve every video for embedding or guarantee that every upload is an anime episode.

Run a discovery refresh locally:

```bash
# Recent uploads (no API key required)
python pipeline/watch_discovery.py

# Full channel archives (API key configured locally)
YOUTUBE_API_KEY='your-key' python pipeline/watch_discovery.py
```

The script reads the channels in `official_channels.json` and collects uploads into `discovered_candidates.json`. It keeps earlier discoveries and deduplicates by video ID. By default it uses YouTube's public Atom feed, which only exposes recent uploads. For full channel archives, set `YOUTUBE_API_KEY` in your local shell before running the script; it then uses the YouTube Data API uploads playlist and follows every page. Keep the API key local and never commit it. If the API request fails, discovery falls back to the recent public feed.

GitHub Actions also refreshes the candidate queue daily and can be run manually from the Actions tab. The workflow only records public upload metadata; it does not download or copy videos.\n\nRun optional technical checks on the discovered queue with a YouTube Data API key configured locally:\n\n```bash\nYOUTUBE_API_KEY='your-key' python pipeline/watch_verify.py\n```\n\nThe verifier checks that each video is still returned by YouTube, belongs to the expected official channel, is public, allows embedding, is not flagged as age-restricted, and is not region-blocked in India. It processes IDs in batches of 50. Results are stored under each candidate's `technical_review` field. A technical pass is only a triage result: it does not establish distribution rights, confirm that the upload is a complete anime episode, or approve playback. Manual review remains mandatory. The API key is read from the environment and is never written to the queue.

## Candidate review and playback approval

Every discovered upload starts as `pending_review`. It is not automatically playable. Before adding an episode to `approved_episodes.json`, verify:

1. The exact upload is from the rights-holder or its authorised distributor.
2. A specific HTTPS source supports the title/episode distribution permission.
3. The exact video allows embedding.
4. Playback is available in India.
5. The episode is appropriate for the intended audience.

The review booleans are workflow gates, not legal proof. If embedding is unavailable, keep the official YouTube link as an external source rather than trying to bypass the restriction.

## Approved episode record

```json
[
  {
    "id": "unique-episode-id",
    "anime_title": "Anime title",
    "episode_number": 1,
    "episode_title": "Episode title",
    "provider": "youtube",
    "youtube_video_id": "11CharacterID",
    "channel_name": "Official distributor channel",
    "approved": true,
    "rights_reviewed": true,
    "official_channel": true,
    "embedding_reviewed": true,
    "rights_evidence_url": "https://official-provider.example/rights-announcement",
    "available_regions": ["IN"]
  }
]
```


## Artwork, subtitles, and audio language metadata

Approved episode records may include:

- `poster_url` and `banner_url`: HTTPS artwork URLs supplied by an approved metadata/rightsholder source.
- `subtitle_languages`: language codes for subtitle tracks that have been checked for that exact video.
- `audio_languages`: language codes for alternate audio tracks verified on that exact video.

The watch UI uses the poster/banner fields when present. Discovery cards use YouTube's own video thumbnail as an episode preview; this is not represented as official series key art.

Subtitle preference is passed to the YouTube embed using its documented caption language parameters. A caption track must actually exist on the source video; the UI must not invent one.

Important audio limitation: YouTube's public IFrame Player API does not expose methods to enumerate or programmatically select multi-language audio tracks. Viewers must use the embedded YouTube player's own Settings → Audio track menu when the source offers alternate audio. A true Crunchyroll-style in-app audio selector requires a separately licensed media source/player that exposes selectable audio tracks.
