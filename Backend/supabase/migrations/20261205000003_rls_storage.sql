-- ============================================================
-- CHAASRI · 0003 Row Level Security + storage buckets
-- ============================================================

alter table public.categories      enable row level security;
alter table public.products        enable row level security;
alter table public.product_images  enable row level security;
alter table public.product_variants enable row level security;
alter table public.profiles        enable row level security;
alter table public.user_roles      enable row level security;
alter table public.carts           enable row level security;
alter table public.cart_items      enable row level security;
alter table public.wishlists       enable row level security;
alter table public.addresses       enable row level security;
alter table public.coupons         enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;
alter table public.payments        enable row level security;
alter table public.reviews         enable row level security;
alter table public.inventory_logs  enable row level security;
alter table public.store_settings  enable row level security;

-- ---------- categories ----------
drop policy if exists "categories public read" on public.categories;
create policy "categories public read" on public.categories
  for select using (is_active or public.is_admin());

drop policy if exists "categories admin write" on public.categories;
create policy "categories admin write" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- products ----------
drop policy if exists "products public read" on public.products;
create policy "products public read" on public.products
  for select using (is_visible or public.is_admin());

drop policy if exists "products admin write" on public.products;
create policy "products admin write" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- product images / variants ----------
drop policy if exists "product images public read" on public.product_images;
create policy "product images public read" on public.product_images
  for select using (true);

drop policy if exists "product images admin write" on public.product_images;
create policy "product images admin write" on public.product_images
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "product variants public read" on public.product_variants;
create policy "product variants public read" on public.product_variants
  for select using (true);

drop policy if exists "product variants admin write" on public.product_variants;
create policy "product variants admin write" on public.product_variants
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- profiles ----------
drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- roles (read-only to clients: no insert/update/delete policies) ----------
drop policy if exists "roles read own or admin" on public.user_roles;
create policy "roles read own or admin" on public.user_roles
  for select using (auth.uid() = user_id or public.is_admin());

-- ---------- cart ----------
drop policy if exists "carts own" on public.carts;
create policy "carts own" on public.carts
  for all to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

drop policy if exists "cart items own" on public.cart_items;
create policy "cart items own" on public.cart_items
  for all to authenticated
  using (
    exists (select 1 from public.carts c where c.id = cart_id and (c.user_id = auth.uid() or public.is_admin()))
  )
  with check (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
  );

-- ---------- wishlist ----------
drop policy if exists "wishlists own" on public.wishlists;
create policy "wishlists own" on public.wishlists
  for all to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- ---------- addresses ----------
drop policy if exists "addresses own" on public.addresses;
create policy "addresses own" on public.addresses
  for all to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- ---------- coupons ----------
drop policy if exists "coupons public read active" on public.coupons;
create policy "coupons public read active" on public.coupons
  for select using (
    public.is_admin()
    or (
      is_active
      and (starts_at is null or starts_at <= now())
      and (expires_at is null or expires_at >= now())
      and (usage_limit is null or used_count < usage_limit)
    )
  );

drop policy if exists "coupons admin write" on public.coupons;
create policy "coupons admin write" on public.coupons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- orders (customers read only; writes go through RPCs) ----------
drop policy if exists "orders read own" on public.orders;
create policy "orders read own" on public.orders
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "orders admin update" on public.orders;
create policy "orders admin update" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "order items read own" on public.order_items;
create policy "order items read own" on public.order_items
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- ---------- payments (read only for the owner; server writes with service role) ----------
drop policy if exists "payments read own" on public.payments;
create policy "payments read own" on public.payments
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- ---------- reviews ----------
drop policy if exists "reviews public read" on public.reviews;
create policy "reviews public read" on public.reviews
  for select using (is_approved or auth.uid() = user_id or public.is_admin());

drop policy if exists "reviews insert verified buyers" on public.reviews;
create policy "reviews insert verified buyers" on public.reviews
  for insert to authenticated
  with check (auth.uid() = user_id and public.has_purchased(product_id));

drop policy if exists "reviews update own" on public.reviews;
create policy "reviews update own" on public.reviews
  for update to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "reviews delete own" on public.reviews;
create policy "reviews delete own" on public.reviews
  for delete to authenticated using (auth.uid() = user_id or public.is_admin());

-- ---------- inventory audit (admin only) ----------
drop policy if exists "inventory admin read" on public.inventory_logs;
create policy "inventory admin read" on public.inventory_logs
  for select to authenticated using (public.is_admin());

-- ---------- store settings ----------
drop policy if exists "settings public read" on public.store_settings;
create policy "settings public read" on public.store_settings
  for select using (true);

drop policy if exists "settings admin write" on public.store_settings;
create policy "settings admin write" on public.store_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- storage buckets ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images',  'product-images',  true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']),
  ('category-images', 'category-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']),
  ('store-assets',    'store-assets',    true, 5242880, array['image/jpeg','image/png','image/webp','image/avif','image/svg+xml'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read store images" on storage.objects;
create policy "public read store images" on storage.objects
  for select using (bucket_id in ('product-images', 'category-images', 'store-assets'));

drop policy if exists "admin upload store images" on storage.objects;
create policy "admin upload store images" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('product-images', 'category-images', 'store-assets') and public.is_admin());

drop policy if exists "admin update store images" on storage.objects;
create policy "admin update store images" on storage.objects
  for update to authenticated
  using (bucket_id in ('product-images', 'category-images', 'store-assets') and public.is_admin())
  with check (bucket_id in ('product-images', 'category-images', 'store-assets') and public.is_admin());

drop policy if exists "admin delete store images" on storage.objects;
create policy "admin delete store images" on storage.objects
  for delete to authenticated
  using (bucket_id in ('product-images', 'category-images', 'store-assets') and public.is_admin());
