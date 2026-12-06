-- Firebase UIDs are strings; map them to the store's internal UUID account IDs.
create table if not exists public.firebase_identities (
  firebase_uid text primary key,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.firebase_identities enable row level security;
revoke all on public.firebase_identities from public, anon, authenticated;
grant select on public.firebase_identities to service_role;

-- Ensure every legacy Supabase Auth user has an internal profile before moving
-- the account-owned foreign keys away from auth.users.
insert into public.profiles (id, email, full_name, phone)
select
  u.id,
  u.email,
  nullif(trim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''),
  nullif(trim(coalesce(u.raw_user_meta_data->>'phone', '')), '')
from auth.users u
on conflict (id) do nothing;

insert into public.user_roles (user_id, role)
select id, 'customer'::public.user_role from public.profiles
on conflict (user_id) do nothing;

insert into public.carts (user_id)
select id from public.profiles
on conflict (user_id) do nothing;

alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.user_roles drop constraint if exists user_roles_user_id_fkey;
alter table public.carts drop constraint if exists carts_user_id_fkey;
alter table public.wishlists drop constraint if exists wishlists_user_id_fkey;
alter table public.addresses drop constraint if exists addresses_user_id_fkey;
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.payments drop constraint if exists payments_user_id_fkey;
alter table public.reviews drop constraint if exists reviews_user_id_fkey;
alter table public.inventory_logs drop constraint if exists inventory_logs_created_by_fkey;

alter table public.user_roles
  add constraint user_roles_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete cascade;
alter table public.carts
  add constraint carts_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete cascade;
alter table public.wishlists
  add constraint wishlists_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete cascade;
alter table public.addresses
  add constraint addresses_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete cascade;
alter table public.orders
  add constraint orders_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete set null;
alter table public.payments
  add constraint payments_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete set null;
alter table public.reviews
  add constraint reviews_user_id_fkey foreign key (user_id)
  references public.profiles(id) on delete cascade;
alter table public.inventory_logs
  add constraint inventory_logs_created_by_fkey foreign key (created_by)
  references public.profiles(id) on delete set null;

create or replace function public.current_user_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_subject text;
  v_user_id uuid;
begin
  v_subject := v_claims->>'sub';

  if v_claims->>'iss' = 'https://securetoken.google.com/chaasri-1805b'
     and v_claims->>'aud' = 'chaasri-1805b' then
    select fi.user_id into v_user_id
    from public.firebase_identities fi
    where fi.firebase_uid = v_subject;
    return v_user_id;
  end if;

  if v_subject ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_subject::uuid;
  end if;

  return null;
end
$$;

create or replace function public.ensure_firebase_user()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_firebase_uid text;
  v_user_id uuid;
  v_email text;
  v_name text;
  v_phone text;
  v_avatar_url text;
begin
  if v_claims->>'iss' is distinct from 'https://securetoken.google.com/chaasri-1805b'
     or v_claims->>'aud' is distinct from 'chaasri-1805b'
     or nullif(v_claims->>'sub', '') is null then
    raise exception 'A valid CHAASRI Firebase sign-in is required'
      using errcode = '28000';
  end if;

  v_firebase_uid := v_claims->>'sub';
  v_email := nullif(trim(coalesce(v_claims->>'email', '')), '');
  v_name := nullif(trim(coalesce(v_claims->>'name', '')), '');
  v_phone := nullif(trim(coalesce(v_claims->>'phone_number', '')), '');
  v_avatar_url := nullif(trim(coalesce(v_claims->>'picture', '')), '');

  perform pg_advisory_xact_lock(hashtextextended(v_firebase_uid, 0));

  select fi.user_id into v_user_id
  from public.firebase_identities fi
  where fi.firebase_uid = v_firebase_uid;

  if v_user_id is null then
    v_user_id := gen_random_uuid();

    insert into public.profiles (id, email, full_name, phone, avatar_url)
    values (v_user_id, v_email, v_name, v_phone, v_avatar_url);

    insert into public.firebase_identities (firebase_uid, user_id)
    values (v_firebase_uid, v_user_id);

    insert into public.user_roles (user_id, role)
    values (v_user_id, 'customer')
    on conflict (user_id) do nothing;

    insert into public.carts (user_id)
    values (v_user_id)
    on conflict (user_id) do nothing;
  else
    update public.profiles
    set email = coalesce(v_email, email),
        updated_at = now()
    where id = v_user_id;
  end if;

  return v_user_id;
end
$$;

revoke all on function public.current_user_id() from public;
revoke all on function public.ensure_firebase_user() from public;
grant execute on function public.current_user_id() to anon, authenticated;
grant execute on function public.ensure_firebase_user() to anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = public.current_user_id() and role = 'admin'
  );
$$;

create or replace function public.has_purchased(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.product_id = p_product_id
      and o.user_id = public.current_user_id()
      and o.status = 'delivered'
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.has_purchased(uuid) to anon, authenticated;

-- Firebase tokens default to the anon database role. Keep every policy
-- identity-scoped and safe for both Firebase and legacy Supabase Auth tokens.
drop policy if exists "categories admin write" on public.categories;
create policy "categories admin write" on public.categories
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "products admin write" on public.products;
create policy "products admin write" on public.products
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "product images admin write" on public.product_images;
create policy "product images admin write" on public.product_images
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "product variants admin write" on public.product_variants;
create policy "product variants admin write" on public.product_variants
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles
  for select to anon, authenticated
  using (public.current_user_id() = id or public.is_admin());

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles
  for insert to anon, authenticated
  with check (public.current_user_id() = id);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update to anon, authenticated
  using (public.current_user_id() = id)
  with check (public.current_user_id() = id);

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "roles read own or admin" on public.user_roles;
create policy "roles read own or admin" on public.user_roles
  for select to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin());

drop policy if exists "carts own" on public.carts;
create policy "carts own" on public.carts
  for all to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin())
  with check (public.current_user_id() = user_id);

drop policy if exists "cart items own" on public.cart_items;
create policy "cart items own" on public.cart_items
  for all to anon, authenticated
  using (
    exists (
      select 1 from public.carts c
      where c.id = cart_id
        and (c.user_id = public.current_user_id() or public.is_admin())
    )
  )
  with check (
    exists (
      select 1 from public.carts c
      where c.id = cart_id and c.user_id = public.current_user_id()
    )
  );

drop policy if exists "wishlists own" on public.wishlists;
create policy "wishlists own" on public.wishlists
  for all to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin())
  with check (public.current_user_id() = user_id);

drop policy if exists "addresses own" on public.addresses;
create policy "addresses own" on public.addresses
  for all to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin())
  with check (public.current_user_id() = user_id);

drop policy if exists "coupons admin write" on public.coupons;
create policy "coupons admin write" on public.coupons
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "orders read own" on public.orders;
create policy "orders read own" on public.orders
  for select to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin());

drop policy if exists "orders admin update" on public.orders;
create policy "orders admin update" on public.orders
  for update to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "order items read own" on public.order_items;
create policy "order items read own" on public.order_items
  for select to anon, authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = public.current_user_id()
    )
  );

drop policy if exists "payments read own" on public.payments;
create policy "payments read own" on public.payments
  for select to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin());

drop policy if exists "reviews public read" on public.reviews;
create policy "reviews public read" on public.reviews
  for select
  using (is_approved or public.current_user_id() = user_id or public.is_admin());

drop policy if exists "reviews insert verified buyers" on public.reviews;
create policy "reviews insert verified buyers" on public.reviews
  for insert to anon, authenticated
  with check (
    public.current_user_id() = user_id
    and public.has_purchased(product_id)
  );

drop policy if exists "reviews update own" on public.reviews;
create policy "reviews update own" on public.reviews
  for update to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin())
  with check (public.current_user_id() = user_id or public.is_admin());

drop policy if exists "reviews delete own" on public.reviews;
create policy "reviews delete own" on public.reviews
  for delete to anon, authenticated
  using (public.current_user_id() = user_id or public.is_admin());

drop policy if exists "inventory admin read" on public.inventory_logs;
create policy "inventory admin read" on public.inventory_logs
  for select to anon, authenticated
  using (public.is_admin());

drop policy if exists "settings admin write" on public.store_settings;
create policy "settings admin write" on public.store_settings
  for all to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin upload store images" on storage.objects;
create policy "admin upload store images" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id in ('product-images', 'category-images', 'store-assets')
    and public.is_admin()
  );

drop policy if exists "admin update store images" on storage.objects;
create policy "admin update store images" on storage.objects
  for update to anon, authenticated
  using (
    bucket_id in ('product-images', 'category-images', 'store-assets')
    and public.is_admin()
  )
  with check (
    bucket_id in ('product-images', 'category-images', 'store-assets')
    and public.is_admin()
  );

drop policy if exists "admin delete store images" on storage.objects;
create policy "admin delete store images" on storage.objects
  for delete to anon, authenticated
  using (
    bucket_id in ('product-images', 'category-images', 'store-assets')
    and public.is_admin()
  );

-- Explicit grants let the anon Postgres role reach only the RLS-guarded paths.
grant select, insert, update on public.profiles to anon;
grant select on public.user_roles to anon;
grant select, insert, update, delete on public.carts, public.cart_items,
  public.wishlists, public.addresses to anon;
grant select, update on public.orders to anon;
grant select on public.order_items, public.payments, public.inventory_logs to anon;
grant select, insert, update, delete on public.reviews to anon;
grant insert, update, delete on public.categories, public.products,
  public.product_images, public.product_variants, public.coupons,
  public.store_settings to anon;
grant insert, update, delete on storage.objects to anon;

create or replace function public.place_order(
  p_items jsonb,
  p_shipping_address jsonb,
  p_payment_method public.payment_method,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_coupon_code text default null,
  p_notes text default null
) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.current_user_id();
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_shipping numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_settings public.store_settings%rowtype;
  v_coupon public.coupons%rowtype;
  v_coupon_id uuid;
  v_coupon_code text;
  v_image text;
  v_order public.orders;
begin
  if v_user is null then
    raise exception 'Please sign in to place an order' using errcode = '28000';
  end if;
  if p_payment_method is null then
    raise exception 'Please choose a payment method';
  end if;
  if p_shipping_address is null or jsonb_typeof(p_shipping_address) <> 'object' then
    raise exception 'A delivery address is required';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found then raise exception 'Store settings are missing'; end if;

  if p_payment_method = 'cod' and not v_settings.cod_enabled then
    raise exception 'Cash on delivery is currently unavailable';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    if v_qty < 1 or v_qty > 99 then
      raise exception 'Invalid quantity for one of the items';
    end if;

    select * into v_product from public.products
    where id = (v_item->>'product_id')::uuid for update;
    if not found then
      raise exception 'A product in your cart is no longer available';
    end if;
    if not v_product.is_visible then
      raise exception '% is not available right now', v_product.name;
    end if;
    if v_product.stock < v_qty then
      raise exception 'Only % left in stock for %', v_product.stock, v_product.name;
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_qty);
  end loop;

  if p_coupon_code is not null and length(trim(p_coupon_code)) > 0 then
    select * into v_coupon from public.coupons
    where lower(code) = lower(trim(p_coupon_code)) for update;
    if not found or not v_coupon.is_active then
      raise exception 'That coupon code is not valid';
    end if;
    if v_coupon.starts_at is not null and v_coupon.starts_at > now() then
      raise exception 'That coupon is not active yet';
    end if;
    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'That coupon has expired';
    end if;
    if v_coupon.usage_limit is not null and v_coupon.used_count >= v_coupon.usage_limit then
      raise exception 'That coupon has reached its usage limit';
    end if;
    if v_subtotal < v_coupon.min_order_value then
      raise exception 'Add % more to use this coupon',
        to_char(v_coupon.min_order_value - v_subtotal, 'FM9999990.00');
    end if;

    if v_coupon.discount_type = 'percentage' then
      v_discount := round(v_subtotal * v_coupon.discount_value / 100.0, 2);
      if v_coupon.max_discount is not null then
        v_discount := least(v_discount, v_coupon.max_discount);
      end if;
    else
      v_discount := least(v_coupon.discount_value, v_subtotal);
    end if;

    v_coupon_id := v_coupon.id;
    v_coupon_code := v_coupon.code;
  end if;

  if v_settings.free_shipping_threshold is not null
     and (v_subtotal - v_discount) >= v_settings.free_shipping_threshold then
    v_shipping := 0;
  else
    v_shipping := coalesce(v_settings.delivery_charge, 0);
  end if;

  v_total := greatest(v_subtotal - v_discount + v_shipping, 0);

  insert into public.orders (
    user_id, status, subtotal, discount_total, shipping_total, total,
    coupon_id, coupon_code, payment_method, payment_status,
    shipping_address, contact_email, contact_phone, notes
  ) values (
    v_user, 'pending', v_subtotal, v_discount, v_shipping, v_total,
    v_coupon_id, v_coupon_code, p_payment_method, 'pending',
    p_shipping_address, p_contact_email, p_contact_phone, p_notes
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;
    select pi.url into v_image
    from public.product_images pi
    where pi.product_id = v_product.id
    order by pi.is_primary desc, pi.sort_order asc
    limit 1;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug, image_url,
      unit_price, quantity, line_total, customization, variant_name, sku
    ) values (
      v_order.id, v_product.id, v_product.name, v_product.slug, v_image,
      v_product.price, v_qty, v_product.price * v_qty,
      nullif(trim(coalesce(v_item->>'customization', '')), ''),
      nullif(trim(coalesce(v_item->>'variant_name', '')), ''),
      v_product.sku
    );

    update public.products
    set stock = stock - v_qty, sold_count = sold_count + v_qty
    where id = v_product.id;

    insert into public.inventory_logs (
      product_id, change_qty, reason, reference_order_id, stock_after, created_by
    ) values (
      v_product.id, -v_qty, 'order_placed', v_order.id, v_product.stock - v_qty, v_user
    );
  end loop;

  delete from public.cart_items ci
  using public.carts c
  where ci.cart_id = c.id and c.user_id = v_user;

  if v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_coupon_id;
  end if;

  return v_order;
end
$$;

revoke all on function public.place_order(jsonb, jsonb, public.payment_method, text, text, text, text)
  from public, anon;
grant execute on function public.place_order(jsonb, jsonb, public.payment_method, text, text, text, text)
  to anon, authenticated;

create or replace function public.cancel_order(p_order_id uuid, p_reason text default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_item public.order_items;
  v_stock integer;
  v_user_id uuid := public.current_user_id();
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if v_user_id is null or not (v_order.user_id = v_user_id or public.is_admin()) then
    raise exception 'You are not allowed to cancel this order' using errcode = '42501';
  end if;

  if v_order.status in ('shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned', 'refunded') then
    raise exception 'This order can no longer be cancelled';
  end if;

  for v_item in
    select * from public.order_items where order_id = p_order_id and product_id is not null
  loop
    update public.products
    set stock = stock + v_item.quantity,
        sold_count = greatest(sold_count - v_item.quantity, 0)
    where id = v_item.product_id
    returning stock into v_stock;

    insert into public.inventory_logs (
      product_id, change_qty, reason, reference_order_id, stock_after, created_by
    ) values (
      v_item.product_id, v_item.quantity, 'order_cancelled', p_order_id, v_stock, v_user_id
    );
  end loop;

  update public.orders
  set status = 'cancelled',
      cancelled_at = now(),
      payment_status = case when payment_status = 'paid' then 'refunded' else 'cancelled' end,
      notes = nullif(concat_ws(E'\n', notes, nullif('Cancellation: ' || coalesce(p_reason, 'requested by customer'), '')), '')
  where id = p_order_id
  returning * into v_order;

  return v_order;
end
$$;

revoke all on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to anon, authenticated;

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_change integer,
  p_reason text default 'manual adjustment'
)
returns public.products
language plpgsql security definer set search_path = '' as $$
declare
  v_product public.products;
  v_user_id uuid := public.current_user_id();
begin
  if not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  update public.products
  set stock = stock + p_change
  where id = p_product_id
  returning * into v_product;
  if not found then raise exception 'Product not found'; end if;

  insert into public.inventory_logs (product_id, change_qty, reason, stock_after, created_by)
  values (p_product_id, p_change, coalesce(p_reason, 'manual adjustment'), v_product.stock, v_user_id);

  return v_product;
end
$$;

revoke all on function public.adjust_stock(uuid, integer, text) from public, anon;
grant execute on function public.adjust_stock(uuid, integer, text) to anon, authenticated;

create or replace function public.handle_auth_user_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.profiles where id = old.id;
  return old;
end
$$;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
after delete on auth.users
for each row execute function public.handle_auth_user_deleted();
