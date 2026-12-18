# Adding an approved watch episode

The watch catalogue is intentionally empty until an individual video has passed review.

## Candidate official sources for India

These are discovery starting points, not automatic approval for every upload:

- Muse India: https://www.youtube.com/@MuseIndiaChannel
- Ani-One India: https://www.youtube.com/@AniOneIN
- Ani-One Asia: https://www.youtube.com/@AniOneAsia

Check the exact title, episode, language, and India availability on the provider's current channel or official distribution announcement. Rights for one title or episode do not imply rights for another.

## Required review for every video

Only add a record after an operator has verified all of the following:

1. The upload is from the rights-holder or its authorised distributor.
2. There is a specific HTTPS evidence URL supporting the distribution permission for that title/episode.
3. The provider permits embedding for that exact video; verify the embed setting/player, not just that the video page opens.
4. The video is available in India.
5. The content is appropriate for the intended audience and has been reviewed.

The boolean review fields are workflow gates, not legal proof. Keep the evidence URL and review record so a human can audit the decision. Re-check availability periodically because rights and regional windows can change.

## Record shape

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

Do not copy video files into this repository. The player embeds the provider's own video and links back to the source. If embedding is unavailable, do not try to work around the restriction; provide the provider's official watch page instead.
