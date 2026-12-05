# Bahr Academy Podcast API

Standalone API for the Bahr Academy podcast library.

## Runtime

- Node.js 22
- Express 5
- MongoDB Atlas with Mongoose
- Supabase Storage for academy-owned audio
- Vercel Functions

## Local setup

1. Install Node.js 22.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `MONGODB_URI`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `FRONTEND_ORIGINS`, `ADMIN_ORIGINS`, and `PODCAST_ADMIN_IDS`.
5. Run `npm run dev`.

The API listens on port 4000 locally. The health endpoint is `/api/v1/health`.

## Data services

MongoDB stores podcast series, episodes, categories, chapters, timestamped transcript segments, waveform peaks, playback state, listening history, bookmarks and admin audit events.

Supabase Storage bucket `academy-podcasts` is used only for academy-owned audio. Upload URLs are issued by the API after administrator verification. External podcast audio stays on its publisher's original enclosure URL.

## Authentication

Listener endpoints validate the existing Bahr Academy bearer token against the configured legacy profile endpoint. Admin endpoints additionally require the verified user ID to appear in `PODCAST_ADMIN_IDS`.

The admin ID list must be populated with verified Bahr Academy administrator IDs before admin API access is enabled. No default administrator is granted access.

## Security and deployment

The API uses optional origin allowlisting, Helmet, request rate limiting, JSON body limits, verified bearer identity for listener data, and an explicit administrator allowlist. When no origin list is configured, CORS permits browser origins because the public catalog is intended to be embeddable; protected listener and admin routes still require verified bearer identity. Cookie credentials are not used. Secrets are server-side environment variables and must not be added to frontend bundles or committed files.

Vercel deploys the `api/index.js` entry point. The project is configured for the Frankfurt region. MongoDB Atlas network access must permit the Vercel function egress path before database-backed endpoints can be used.
