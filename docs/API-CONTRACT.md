# Podcast API Contract

Base path: `/api/v1`

## Public catalog
- `GET /podcasts` — published series with category, search, featured and pagination filters.
- `GET /podcasts/:slug` — published series and paginated episodes.
- `GET /episodes/:id` — public episode details, chapters and timestamped transcript.
- `GET /categories` — active categories.
- `GET /episodes/:id/stream` — resolves the canonical external or Supabase audio URL. The client audio element streams the source directly.

## Listener state
- `GET /me/playback` — last active episode and position.
- `PUT /me/playback` — upserts current episode, position and playback rate.
- `GET /me/progress` — listening progress by episode.
- `GET /me/bookmarks` — saved episodes.
- `PUT /me/bookmarks/:episodeId` — saves an episode.
- `DELETE /me/bookmarks/:episodeId` — removes a saved episode.

Authenticated listeners use the Bahr Academy access token. Guest progress and bookmarks remain in browser storage.

## Administration
- `GET /admin/podcasts`
- `POST /admin/podcasts`
- `GET /admin/podcasts/:id`
- `PATCH /admin/podcasts/:id`
- `DELETE /admin/podcasts/:id`
- `GET /admin/podcasts/:podcastId/episodes`
- `POST /admin/podcasts/:podcastId/episodes`
- `PATCH /admin/episodes/:id`
- `DELETE /admin/episodes/:id`
- `POST /admin/uploads/sign` — creates a short-lived Supabase signed upload URL.
- `GET /admin/categories`
- `POST /admin/categories`
- `PATCH /admin/categories/:id`
- `DELETE /admin/categories/:id`
- `GET /admin/audit-logs`
- `POST /admin/rss/sync/:podcastId`

## Media and source rules
External episodes retain the publisher's original enclosure URL and are never copied into Academy storage. Academy-exclusive audio is uploaded to the private write path of the `academy-podcasts` bucket and streamed through its public read URL. Upload and delete permissions are server-side only.

## Player behavior
The player is mounted once in the website's main layout. Route changes do not replace the audio element. Chapter navigation and transcript cues seek against the episode timeline. Timestamped transcript segments are optional.

## Security
All admin mutations require server-verified administrator authorization. Listener progress and bookmarks require a verified user identity. The API applies origin allowlisting, request size limits, security headers and rate limits. Secrets remain server-side.
