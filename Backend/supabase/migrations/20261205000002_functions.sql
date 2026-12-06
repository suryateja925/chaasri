-- ============================================================
-- CHAASRI · 0002 functions, triggers and secure RPCs
-- ============================================================

-- ---------- updated_at ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'categories','products','profiles','user_roles','carts','cart_items',
    'addresses','coupons','orders','payments','reviews','store_settings'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ---------- derived product pricing ----------
create or replace function public.sync_product_pricing()
returns trigger language plpgsql as $$
begin
  if new.original_price is not null and new.original_price > new.price then
    new.discount_percent := round(((new.original_price - new.price) / new.original_price) * 100, 2);
  else
    new.discount_percent := 0;
  end if;
  if new.slug is null or length(trim(new.slug)) = 0 then
    new.slug := lower(regexp_replace(new.name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(new.id::text, 1, 6);
  end if;
  return new;
end $$;

drop trigger if exists sync_product_pricing on public.products;
create trigger sync_product_pricing
before insert or update of price, original_price, slug, name on public.products
for each row execute function public.sync_product_pricing();

-- ---------- profile + role provisioning on signup ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    nullif(trim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), '')
  )
  on conflict (id) do nothing;

  -- every new account is a customer; admin is assigned only by a trusted process
  insert into public.user_roles (user_id, role) values (new.id, 'customer')
  on conflict (user_id) do nothing;

  insert into public.carts (user_id) values (new.id)
  on conflict (user_id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- admin check used by every RLS policy ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.has_purchased(p_product_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.product_id = p_product_id
      and o.user_id = auth.uid()
      and o.status = 'delivered'
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.has_purchased(uuid) to authenticated;

-- ---------- rating aggregation ----------
create or replace function public.refresh_product_rating()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_product uuid;
begin
  v_product := coalesce(new.product_id, old.product_id);

  update public.products p
     set rating_avg = coalesce(s.avg_rating, 0),
         rating_count = coalesce(s.total, 0)
    from (
      select round(avg(rating)::numeric, 2) as avg_rating, count(*)::int as total
      from public.reviews
      where product_id = v_product and is_approved
    ) s
   where p.id = v_product;

  return null;
end $$;

drop trigger if exists refresh_product_rating on public.reviews;
create trigger refresh_product_rating
after insert or update or delete on public.reviews
for each row execute function public.refresh_product_rating();

-- ---------- mark verified purchase on review insert ----------
create or replace function public.set_review_verified()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_verified := public.has_purchased(new.product_id);
  return new;
end $$;

drop trigger if exists set_review_verified on public.reviews;
create trigger set_review_verified
before insert on public.reviews
for each row execute function public.set_review_verified();

-- ---------- atomic order placement ----------
create or replace function public.place_order(
  p_items jsonb,
  p_shipping_address jsonb,
  p_payment_method public.payment_method,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_coupon_code text default null,
  p_notes text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_user      uuid := auth.uid();
  v_item      jsonb;
  v_product   public.products%rowtype;
  v_qty       integer;
  v_subtotal  numeric(12,2) := 0;
  v_discount  numeric(12,2) := 0;
  v_shipping  numeric(12,2) := 0;
  v_total     numeric(12,2) := 0;
  v_settings  public.store_settings%rowtype;
  v_coupon    public.coupons%rowtype;
  v_coupon_id uuid;
  v_coupon_code text;
  v_image     text;
  v_order     public.orders;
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

  -- pass 1: lock every product row and validate stock (prices always from the DB)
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

  -- coupon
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

  -- pass 2: create line items, deduct stock, write audit trail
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
       set stock = stock - v_qty,
           sold_count = sold_count + v_qty
     where id = v_product.id;

    insert into public.inventory_logs (product_id, change_qty, reason, reference_order_id, stock_after, created_by)
    values (v_product.id, -v_qty, 'order_placed', v_order.id, v_product.stock - v_qty, v_user);
  end loop;

  delete from public.cart_items ci
   using public.carts c
   where ci.cart_id = c.id and c.user_id = v_user;

  if v_coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_coupon_id;
  end if;

  return v_order;
end $$;

revoke all on function public.place_order(jsonb, jsonb, public.payment_method, text, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, public.payment_method, text, text, text, text) to authenticated;

-- ---------- cancel + restock ----------
create or replace function public.cancel_order(p_order_id uuid, p_reason text default null)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_item  public.order_items;
  v_stock integer;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if not (v_order.user_id = auth.uid() or public.is_admin()) then
    raise exception 'You are not allowed to cancel this order' using errcode = '42501';
  end if;

  if v_order.status in ('shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned', 'refunded') then
    raise exception 'This order can no longer be cancelled';
  end if;

  for v_item in select * from public.order_items where order_id = p_order_id and product_id is not null loop
    update public.products
       set stock = stock + v_item.quantity,
           sold_count = greatest(sold_count - v_item.quantity, 0)
     where id = v_item.product_id
     returning stock into v_stock;

    insert into public.inventory_logs (product_id, change_qty, reason, reference_order_id, stock_after, created_by)
    values (v_item.product_id, v_item.quantity, 'order_cancelled', p_order_id, v_stock, auth.uid());
  end loop;

  update public.orders
     set status = 'cancelled',
         cancelled_at = now(),
         payment_status = case when payment_status = 'paid' then 'refunded' else 'cancelled' end,
         notes = nullif(concat_ws(E'\n', notes, nullif('Cancellation: ' || coalesce(p_reason, 'requested by customer'), '')), '')
   where id = p_order_id
   returning * into v_order;

  return v_order;
end $$;

revoke all on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to authenticated;

-- ---------- admin stock adjustment ----------
create or replace function public.adjust_stock(p_product_id uuid, p_change integer, p_reason text default 'manual adjustment')
returns public.products
language plpgsql security definer set search_path = public as $$
declare v_product public.products;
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
  values (p_product_id, p_change, coalesce(p_reason, 'manual adjustment'), v_product.stock, auth.uid());

  return v_product;
end $$;

revoke all on function public.adjust_stock(uuid, integer, text) from public, anon;
grant execute on function public.adjust_stock(uuid, integer, text) to authenticated;
