# Google integrations setup (Nobir clicks, ~10 min)
Code is live; it turns on when env vars exist. No keys in code.
1. console.cloud.google.com -> select/create project (Thawlo).
2. APIs & Services -> Library -> enable: Google Drive API, Google Sheets API, Google Docs API.
3. APIs & Services -> OAuth consent screen: External, app name Thawlo, support email, logo optional.
   Scopes: drive.file, spreadsheets, documents, openid, email. Add test users first; publish later (Google verification needed for public sensitive scopes).
4. Credentials -> Create credentials -> OAuth client ID -> Web application.
   Authorized redirect URI: https://thawlo.vercel.app/api/google/callback
   (add http://localhost:3000/api/google/callback for local dev if wanted)
5. Vercel thawlo -> Settings -> Environment Variables (Production):
   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
   GOOGLE_TOKEN_ENCRYPTION_KEY (long random string, e.g. openssl rand -hex 32)
6. Supabase SQL editor: run supabase/migrations/20261230000009_google.sql
7. Redeploy. Dashboard -> Integrations -> Connect Google.
Tokens are AES-256-GCM encrypted at rest, service-role only table, refresh auto.
Admin sheet backup (separate): see thawlo-admin/docs/google-sheet-backup.md
