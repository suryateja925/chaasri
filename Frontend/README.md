# CHAASRI storefront

The customer preview is built with React, Vite, Tailwind CSS, Firebase Auth,
and Supabase. It reads the seeded catalog from Postgres and includes Firebase
email/password, Google, and India phone-OTP sign-in, an editable profile, and
saved delivery addresses. Existing Supabase Auth accounts remain supported
during migration.

## Authentication and Supabase

Copy `.env.example` to `.env.local` and configure the Supabase URL and
publishable/anon key plus the Firebase web app's API key, auth domain, project
ID, and app ID. These Firebase web settings are public client configuration;
never put a Firebase service-account key or Supabase service-role key in either
browser app.

Supabase trusts Firebase project `chaasri-1805b` as a third-party auth provider.
The browser sends Firebase ID tokens to Supabase. The bridge migration maps
Firebase UIDs to internal UUID profiles and keeps legacy Supabase Auth users
working. Firebase tokens use the `anon` database role, so all customer/admin
RLS policies must validate the mapped identity; do not add a blanket
`authenticated` claim without updating those policies.

Apply `Backend/supabase/migrations` in timestamp order, then run
`Backend/supabase/seed.sql` to add or refresh the repeatable sample catalog.
The seed contains sixteen example products with descriptions, specifications,
stock counts, and product images. Replace sample inventory and pricing with
verified store data before accepting real customer orders.

Phone OTP is restricted to India in Firebase. The Firebase project is on the
Spark plan, whose console currently limits SMS to 10 messages per day. Use
Firebase test phone numbers or an authorized domain when testing; do not
upgrade billing just to test locally.

## Development

```sh
npm install
npm run dev
```

The storefront includes product search and collection filters, a device-saved
shopping bag, COD checkout through the database's stock-checking `place_order`
function, saved customer addresses, and order history. Online Razorpay payments
are not enabled. The standalone Admin interface remains disabled, while
database roles and security policies remain active.

The repeatable seed currently contains sample listings and stock values. Apply
`Backend/supabase/seed.sql` in the Supabase SQL Editor to add or refresh them;
replace sample product data with verified inventory before accepting real
orders.
