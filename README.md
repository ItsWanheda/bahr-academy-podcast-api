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
4. Set `MONGODB_URI`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `FRONTEND_ORIGINS`, and `ADMIN_ORIGINS`.
5. Run `npm run dev`.

The API listens on port 4000 locally. The health endpoint is `/api/v1/health`.

## Data services

MongoDB stores podcast series, episodes, categories, chapters, timestamped transcript segments, waveform peaks, playback state, listening history, bookmarks and admin audit events.

Supabase Storage bucket `academy-podcasts` is used only for academy-owned audio. Upload URLs are issued by the API after validating the existing Admin Panel session. External podcast audio stays on its publisher's original enclosure URL.

## Authentication

The Admin Panel uses its existing sign-in flow and stored Bahr Academy bearer token for Podcast Management. Its Podcast API client sends that token automatically. The API validates the same token against the configured legacy profile endpoint; there is no separate Podcast login and no manually maintained `PODCAST_ADMIN_IDS` allowlist.

Listener endpoints also validate the existing Bahr Academy bearer token when user-specific data is requested. Public catalog and playback endpoints remain public.

## Security and deployment

The API uses optional origin allowlisting, Helmet, request rate limiting, JSON body limits, and verified bearer identity for protected management and listener routes. The Admin Panel continues to enforce its existing panel-access rules at sign-in. When no origin list is configured, CORS permits browser origins because the public catalog is intended to be embeddable; protected management and listener routes still require a verified bearer token. Cookie credentials are not used. Secrets are server-side environment variables and must not be added to frontend bundles or committed files.

Vercel deploys the `api/index.js` entry point. The project is configured for the Frankfurt region. MongoDB Atlas network access must permit the Vercel function egress path before database-backed endpoints can be used.
