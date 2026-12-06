-- ============================================================
-- CHAASRI · 0001 core schema
-- Single-seller stationery & fancy goods store
-- ============================================================
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------- enums ----------
do $$ begin create type public.user_role as enum ('customer', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'pending', 'confirmed', 'processing', 'packed', 'shipped',
    'out_for_delivery', 'delivered', 'cancelled',
    'return_requested', 'returned', 'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('pending', 'authorized', 'paid', 'failed', 'refunded', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('razorpay', 'cod');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.discount_type as enum ('percentage', 'fixed');
exception when duplicate_object then null; end $$;

-- ---------- order numbering ----------
create sequence if not exists public.order_number_seq start 1001;

-- ---------- categories (self-referencing: parent = category, child = subcategory)
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  description text,
  image_url   text,
  parent_id   uuid references public.categories(id) on delete set null,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint categories_no_self_parent check (parent_id is null or parent_id <> id)
);

create index if not exists categories_parent_idx on public.categories(parent_id);
create index if not exists categories_active_idx on public.categories(is_active, sort_order);

-- ---------- products ----------
create table if not exists public.products (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  slug                text not null unique,
  sku                 text not null unique,
  description         text not null default '',
  short_description   text,
  category_id         uuid not null references public.categories(id) on delete restrict,
  subcategory_id      uuid references public.categories(id) on delete set null,
  price               numeric(10,2) not null check (price >= 0),
  original_price      numeric(10,2) check (original_price is null or original_price >= 0),
  discount_percent    numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  stock               integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  brand               text,
  tags                text[] not null default '{}',
  specifications      jsonb not null default '{}'::jsonb,
  weight_grams        numeric(10,2),
  is_featured         boolean not null default false,
  is_new_arrival      boolean not null default true,
  is_visible          boolean not null default true,
  is_customizable     boolean not null default false,
  customization_label text,
  rating_avg          numeric(3,2) not null default 0,
  rating_count        integer not null default 0,
  sold_count          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists products_category_idx on public.products(category_id);
create index if not exists products_subcategory_idx on public.products(subcategory_id);
create index if not exists products_visible_idx on public.products(is_visible, created_at desc);
create index if not exists products_price_idx on public.products(price);
create index if not exists products_featured_idx on public.products(is_featured) where is_featured;
create index if not exists products_new_idx on public.products(is_new_arrival) where is_new_arrival;
create index if not exists products_sold_idx on public.products(sold_count desc);
create index if not exists products_name_trgm_idx on public.products using gin (name gin_trgm_ops);

-- ---------- product media & variants ----------
create table if not exists public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  url         text not null,
  storage_path text,
  alt         text,
  sort_order  integer not null default 0,
  is_primary  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists product_images_product_idx on public.product_images(product_id, sort_order);
create unique index if not exists product_images_one_primary on public.product_images(product_id) where is_primary;

create table if not exists public.product_variants (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  name        text not null,           -- e.g. "Colour"
  value       text not null,           -- e.g. "Blush Pink"
  sku         text unique,
  price_delta numeric(10,2) not null default 0,
  stock       integer not null default 0 check (stock >= 0),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists product_variants_product_idx on public.product_variants(product_id);

-- ---------- accounts ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  email      text,
  phone      text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  role       public.user_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- hard guarantee: at most one administrator in the whole database
create unique index if not exists user_roles_single_admin on public.user_roles ((role)) where role = 'admin';

-- ---------- cart & wishlist ----------
create table if not exists public.carts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cart_items (
  id            uuid primary key default gen_random_uuid(),
  cart_id       uuid not null references public.carts(id) on delete cascade,
  product_id    uuid not null references public.products(id) on delete cascade,
  variant_id    uuid references public.product_variants(id) on delete set null,
  quantity      integer not null default 1 check (quantity between 1 and 99),
  customization text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists cart_items_unique_line
  on public.cart_items (cart_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.wishlists (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create table if not exists public.addresses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  label       text,
  full_name   text not null,
  phone       text not null,
  line1       text not null,
  line2       text,
  city        text not null,
  state       text not null,
  postal_code text not null,
  country     text not null default 'India',
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists addresses_user_idx on public.addresses(user_id);
create unique index if not exists addresses_one_default on public.addresses(user_id) where is_default;

-- ---------- coupons ----------
create table if not exists public.coupons (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,
  description    text,
  discount_type  public.discount_type not null,
  discount_value numeric(10,2) not null check (discount_value > 0),
  min_order_value numeric(10,2) not null default 0 check (min_order_value >= 0),
  max_discount   numeric(10,2) check (max_discount is null or max_discount > 0),
  starts_at      timestamptz,
  expires_at     timestamptz,
  usage_limit    integer check (usage_limit is null or usage_limit > 0),
  used_count     integer not null default 0 check (used_count >= 0),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint coupons_window check (expires_at is null or starts_at is null or expires_at > starts_at),
  constraint coupons_percentage_range check (discount_type <> 'percentage' or discount_value <= 100)
);
create index if not exists coupons_code_lower_idx on public.coupons (lower(code));

-- ---------- orders ----------
create table if not exists public.orders (
  id               uuid primary key default gen_random_uuid(),
  order_number     text not null unique
                   default ('CHA-' || to_char(now(), 'YYMMDD') || '-' ||
                            lpad(nextval('public.order_number_seq')::text, 4, '0')),
  user_id          uuid references auth.users(id) on delete set null,
  status           public.order_status not null default 'pending',
  subtotal         numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_total   numeric(12,2) not null default 0 check (discount_total >= 0),
  shipping_total   numeric(12,2) not null default 0 check (shipping_total >= 0),
  tax_total        numeric(12,2) not null default 0 check (tax_total >= 0),
  total            numeric(12,2) not null default 0 check (total >= 0),
  coupon_id        uuid references public.coupons(id) on delete set null,
  coupon_code      text,
  payment_method   public.payment_method not null,
  payment_status   public.payment_status not null default 'pending',
  shipping_address jsonb not null,
  contact_email    text,
  contact_phone    text,
  notes            text,
  tracking_number  text,
  carrier          text,
  placed_at        timestamptz not null default now(),
  delivered_at     timestamptz,
  cancelled_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders(user_id, created_at desc);
create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_created_idx on public.orders(created_at desc);

create table if not exists public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders(id) on delete cascade,
  product_id    uuid references public.products(id) on delete set null,
  product_name  text not null,
  product_slug  text,
  image_url     text,
  unit_price    numeric(10,2) not null check (unit_price >= 0),
  quantity      integer not null check (quantity > 0),
  line_total    numeric(12,2) not null check (line_total >= 0),
  customization text,
  variant_name  text,
  sku           text,
  created_at    timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items(order_id);
create index if not exists order_items_product_idx on public.order_items(product_id);

create table if not exists public.payments (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders(id) on delete cascade,
  user_id            uuid references auth.users(id) on delete set null,
  provider           text not null default 'razorpay',
  razorpay_order_id  text unique,
  razorpay_payment_id text unique,
  amount             numeric(12,2) not null check (amount >= 0),
  currency           text not null default 'INR',
  status             public.payment_status not null default 'pending',
  method             text,
  idempotency_key    text unique,
  raw                jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists payments_order_idx on public.payments(order_id);

-- ---------- reviews ----------
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  rating      integer not null check (rating between 1 and 5),
  title       text,
  body        text,
  is_verified boolean not null default false,
  is_approved boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists reviews_product_idx on public.reviews(product_id, created_at desc);

-- ---------- inventory audit ----------
create table if not exists public.inventory_logs (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references public.products(id) on delete cascade,
  change_qty         integer not null,
  reason             text not null,
  reference_order_id uuid references public.orders(id) on delete set null,
  stock_after        integer not null,
  created_by         uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now()
);
create index if not exists inventory_logs_product_idx on public.inventory_logs(product_id, created_at desc);

-- ---------- store settings (single row) ----------
create table if not exists public.store_settings (
  id                      smallint primary key default 1 check (id = 1),
  store_name              text not null default 'CHAASRI',
  logo_url                text,
  description             text,
  announcement_text       text default 'Free shipping on orders above ₹999 · Handpicked stationery, made personal',
  contact_email           text,
  contact_phone           text,
  address                 text,
  instagram               text,
  currency                text not null default 'INR',
  delivery_charge         numeric(10,2) not null default 49 check (delivery_charge >= 0),
  free_shipping_threshold numeric(10,2) not null default 999 check (free_shipping_threshold >= 0),
  cod_enabled             boolean not null default true,
  razorpay_enabled        boolean not null default true,
  low_stock_threshold     integer not null default 5,
  return_policy           text,
  shipping_info           text,
  privacy_policy          text,
  terms                   text,
  updated_at              timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;
