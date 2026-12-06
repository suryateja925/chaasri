# CHAASRI backend utilities

## Secure administrator promotion

The administrator web interface is disabled. Database role checks and security
policies remain active, and browser code cannot assign or change roles. To
grant the single administrator role:

1. Sign in as the intended Firebase account through the customer app so its
   Firebase UID is mapped to a store profile. For an existing Supabase Auth
   account, use its email instead.
2. Copy `Backend/.env.example` to `Backend/.env` and set `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, and exactly one of `CHAASRI_ADMIN_FIREBASE_UID`
   or `CHAASRI_ADMIN_EMAIL`. The service-role key is server-only and must
   never be copied into either Vite app.
3. From `Backend`, run `npm run promote-admin -- --confirm`.

The script requires explicit confirmation, refuses an unregistered identity,
and will not replace a different existing administrator. The database's
unique partial index provides a second single-admin safeguard. Do not run this
script with a service-role key you do not control.

The `Admin` app now serves only a disabled notice page; it has no sign-in or
dashboard.

## Supabase catalog seed

The current frontend checks the Supabase project. To initialize its catalog,
run the migration files in `supabase/migrations` in timestamp order in the
Supabase SQL Editor, then run `supabase/seed.sql`. The seed adds sixteen
repeatable example products with descriptions, specifications, sample stock
counts, and image URLs, alongside the category reference data. They are preview
examples, not verified live inventory.

## Legacy API local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `MONGODB_URI` to a local MongoDB or Atlas database.
3. Configure a long, private `ADMIN_PASSWORD` and `ADMIN_JWT_SECRET` before enabling admin features.
4. Start the API with `npm run dev`.

The legacy API listens on port `5000` by default. Configure browser origins
with the comma-separated `CLIENT_ORIGINS` variable. `GET /api/health` reports
whether MongoDB is connected.

Do not commit `.env` or use a MongoDB URI in frontend code. The current product
endpoints still use the existing JSON store; catalog persistence will move to
MongoDB as product management is implemented.
