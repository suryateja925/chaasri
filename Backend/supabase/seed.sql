-- ============================================================
-- CHAASRI · seed reference data (safe to run more than once)
-- Includes example catalog products for local/staging previews.
-- ============================================================

insert into public.categories (name, slug, description, sort_order) values
  ('Writing Essentials',        'writing-essentials',      'Pens, pencils and everything that glides across paper.', 1),
  ('School & College',          'school-college',          'Notebooks, record books and classroom must-haves.',       2),
  ('Office Supplies',           'office-supplies',         'Files, organisers and desk essentials for work.',         3),
  ('Art & Craft',               'art-craft',               'Colours, brushes and creative kits.',                     4),
  ('Customized Stationery',     'customized-stationery',   'Names printed, memories made — personalised just for you.',5),
  ('Fancy & Lifestyle',         'fancy-lifestyle',         'Keychains, desk decor and small joys.',                   6),
  ('Gift Collections',          'gift-collections',        'Thoughtful hampers for every occasion.',                  7)
on conflict (slug) do update
  set name = excluded.name, description = excluded.description, sort_order = excluded.sort_order;

insert into public.categories (name, slug, parent_id, sort_order)
select v.name, v.slug, p.id, v.sort_order
from (values
  ('Gel Pens','gel-pens','writing-essentials',1),
  ('Ball Pens','ball-pens','writing-essentials',2),
  ('Fountain Pens','fountain-pens','writing-essentials',3),
  ('Stylish Pens','stylish-pens','writing-essentials',4),
  ('Luxury Pens','luxury-pens','writing-essentials',5),
  ('Calligraphy Pens','calligraphy-pens','writing-essentials',6),
  ('Highlighters','highlighters','writing-essentials',7),
  ('Markers','markers','writing-essentials',8),
  ('Pencils','pencils','writing-essentials',9),
  ('Mechanical Pencils','mechanical-pencils','writing-essentials',10),
  ('Erasers & Sharpeners','erasers-sharpeners','writing-essentials',11),

  ('Notebooks','notebooks','school-college',1),
  ('Long Books','long-books','school-college',2),
  ('Short Books','short-books','school-college',3),
  ('Practical & Record Books','practical-record-books','school-college',4),
  ('Exam Pads','exam-pads','school-college',5),
  ('Pencil & Geometry Boxes','pencil-geometry-boxes','school-college',6),
  ('School & College Kits','school-college-kits','school-college',7),

  ('Files & Folders','files-folders','office-supplies',1),
  ('Sticky Notes','sticky-notes','office-supplies',2),
  ('Paper Clips & Pins','paper-clips-pins','office-supplies',3),
  ('Staplers','staplers','office-supplies',4),
  ('Desk Organizers','desk-organizers','office-supplies',5),
  ('Office Notebooks','office-notebooks','office-supplies',6),
  ('Paper Products','paper-products','office-supplies',7),

  ('Sketch Pens','sketch-pens','art-craft',1),
  ('Colour Pencils','colour-pencils','art-craft',2),
  ('Paints','paints','art-craft',3),
  ('Brushes','brushes','art-craft',4),
  ('Drawing Books','drawing-books','art-craft',5),
  ('Craft & DIY Kits','craft-diy-kits','art-craft',6),

  ('Customized Pens','customized-pens','customized-stationery',1),
  ('Personalized Notebooks','personalized-notebooks','customized-stationery',2),
  ('Name Printed Sets','name-printed-sets','customized-stationery',3),
  ('Customized Gift Sets','customized-gift-sets','customized-stationery',4),

  ('Keychains','keychains','fancy-lifestyle',1),
  ('Cute Accessories','cute-accessories','fancy-lifestyle',2),
  ('Miniature Products','miniature-products','fancy-lifestyle',3),
  ('Desk Decor','desk-decor','fancy-lifestyle',4),
  ('Aesthetic Accessories','aesthetic-accessories','fancy-lifestyle',5),

  ('Birthday Gifts','birthday-gifts','gift-collections',1),
  ('Return Gifts','return-gifts','gift-collections',2),
  ('Student Gift Sets','student-gift-sets','gift-collections',3),
  ('Office Gift Sets','office-gift-sets','gift-collections',4),
  ('Gift Hampers','gift-hampers','gift-collections',5)
) as v(name, slug, parent_slug, sort_order)
join public.categories p on p.slug = v.parent_slug
on conflict (slug) do update
  set parent_id = excluded.parent_id, name = excluded.name, sort_order = excluded.sort_order;

update public.store_settings
   set store_name = 'CHAASRI',
       description = 'A premium stationery boutique for writing, studying, creating and gifting — with personalisation made simple.',
       announcement_text = 'Free shipping on orders above ₹999 · Handpicked stationery, made personal',
       contact_email = 'hello@chaasri.com',
       contact_phone = '+91 90000 00000',
       address = 'CHAASRI Studio, India',
       delivery_charge = 49,
       free_shipping_threshold = 999,
       cod_enabled = true,
       razorpay_enabled = true,
       return_policy = 'Unused items in original packaging can be returned within 7 days of delivery. Personalised products are non-returnable unless damaged on arrival.',
       shipping_info = 'Orders are dispatched within 24-48 hours. Delivery takes 3-6 working days across India. Shipping is free above ₹999.',
       privacy_policy = 'We collect only the information needed to fulfil your order and never sell your data. Payment details are handled entirely by Razorpay.',
       terms = 'By placing an order you agree to our pricing, shipping and return policies. Product colours may vary slightly from photographs.'
 where id = 1;

-- Example catalog. These are sample listings; replace or remove them before launch.
-- Keep this set safe to re-run while adding sample listings in small batches.
insert into public.products (
  name, slug, sku, description, short_description, category_id, subcategory_id,
  price, original_price, discount_percent, stock, brand, tags, specifications,
  is_featured, is_new_arrival, is_visible, is_customizable, customization_label
)
select
  v.name, v.slug, v.sku, v.description, v.short_description, c.id, sc.id,
  v.price, v.original_price, v.discount_percent, v.stock, v.brand, v.tags, v.specifications,
  v.is_featured, v.is_new_arrival, true, v.is_customizable, v.customization_label
from (values
  (
    'Pastel Grid Notebook', 'pastel-grid-notebook', 'CHA-SCH-001',
    'A soft-cover notebook for class notes, lists, and everyday ideas.',
    'A colourful everyday notebook with a tidy grid layout.',
    'school-college', 'notebooks', 249::numeric, 299::numeric, 17::numeric, 38,
    'CHAASRI Studio', array['notebook','study','grid']::text[],
    '{"pages":"160","paper":"70 GSM","cover":"Soft touch"}'::jsonb,
    true, true, false, null::text,
    'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85',
    'Pastel grid notebook'
  ),
  (
    'Everyday Gel Pen Set', 'everyday-gel-pen-set', 'CHA-WRI-002',
    'A smooth-writing set of gel pens for notes, journaling, and colourful study sessions.',
    'A set of 12 smooth gel pens in everyday colours.',
    'writing-essentials', 'gel-pens', 199::numeric, 249::numeric, 20::numeric, 60,
    'CHAASRI Studio', array['gel pens','writing','colour']::text[],
    '{"count":"12","ink":"Gel","tip":"0.7 mm"}'::jsonb,
    true, true, false, null::text,
    'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85',
    'Colourful gel pens on a notebook'
  ),
  (
    'Pastel Highlighter Set', 'pastel-highlighter-set', 'CHA-WRI-003',
    'Gentle pastel highlighters for marking notes without overwhelming the page.',
    'Six soft shades for study notes and planners.',
    'writing-essentials', 'highlighters', 179::numeric, 219::numeric, 18::numeric, 34,
    'CHAASRI Studio', array['highlighters','study','pastel']::text[],
    '{"count":"6","ink":"Water-based","tip":"Chisel"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85',
    'Colourful art and stationery supplies'
  ),
  (
    'Mini Watercolour Starter Kit', 'mini-watercolour-starter-kit', 'CHA-ART-004',
    'A compact starter set for painting at home, in class, or on the go.',
    'A pocket-sized paint set for new creative projects.',
    'art-craft', 'paints', 449::numeric, 499::numeric, 10::numeric, 20,
    'CHAASRI Studio', array['watercolour','art','creative']::text[],
    '{"colours":"12","includes":"Paints and brush","level":"Beginner"}'::jsonb,
    true, false, false, null::text,
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85',
    'Colourful art supplies for painting'
  ),
  (
    'Wooden Desk Organizer', 'wooden-desk-organizer', 'CHA-OFF-005',
    'A simple desk organiser to keep pens, clips, and small essentials close at hand.',
    'A neat home for your everyday desk essentials.',
    'office-supplies', 'desk-organizers', 549::numeric, 699::numeric, 21::numeric, 14,
    'CHAASRI Studio', array['desk','organizer','office']::text[],
    '{"material":"Wood","use":"Desk storage"}'::jsonb,
    true, false, false, null::text,
    'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=85',
    'Neat desk setup with stationery'
  ),
  (
    'Personalized Name Notebook', 'personalized-name-notebook', 'CHA-CUS-006',
    'A thoughtful notebook personalised with the name or short text of your choice.',
    'A notebook made personal with custom printed text.',
    'customized-stationery', 'personalized-notebooks', 399::numeric, 449::numeric, 11::numeric, 25,
    'CHAASRI Studio', array['personalized','notebook','gift']::text[],
    '{"pages":"160","paper":"70 GSM","personalization":"Name or short text"}'::jsonb,
    false, true, true, 'Name or short text to print',
    'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=900&q=85',
    'Notebook open for writing'
  ),
  (
    'Little Star Keychain', 'little-star-keychain', 'CHA-FAN-007',
    'A cheerful little accessory for keys, pencil cases, and gift bags.',
    'A lightweight star keychain in a soft pastel finish.',
    'fancy-lifestyle', 'keychains', 129::numeric, 149::numeric, 13::numeric, 42,
    'CHAASRI Studio', array['keychain','accessory','gift']::text[],
    '{"material":"Acrylic","style":"Star"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=900&q=85',
    'Small colourful accessories'
  ),
  (
    'Student Surprise Gift Box', 'student-surprise-gift-box', 'CHA-GIF-008',
    'A ready-to-gift bundle of useful stationery for a student or stationery lover.',
    'A little bundle of study essentials and happy extras.',
    'gift-collections', 'student-gift-sets', 799::numeric, 999::numeric, 20::numeric, 10,
    'CHAASRI Studio', array['gift set','student','stationery']::text[],
    '{"occasion":"Everyday gifting","includes":"Assorted stationery"}'::jsonb,
    true, false, false, null::text,
    'https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=900&q=85',
    'A wrapped stationery gift box'
  ),
  (
    'Daily Focus Planner', 'daily-focus-planner', 'CHA-SCH-009',
    'An undated planner with space for priorities, notes, and the little wins in your day.',
    'An undated daily planner to make room for your best ideas.',
    'school-college', 'notebooks', 349::numeric, 399::numeric, 13::numeric, 28,
    'CHAASRI Studio', array['planner','daily','organisation']::text[],
    '{"pages":"160","paper":"80 GSM","format":"Undated daily planner"}'::jsonb,
    true, true, false, null::text,
    'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=900&q=85',
    'Open daily planner with handwritten notes'
  ),
  (
    'Soft Grip Ball Pen Trio', 'soft-grip-ball-pen-trio', 'CHA-WRI-010',
    'Three reliable everyday pens with a comfortable grip for long notes and lists.',
    'Three smooth ball pens made for everyday writing.',
    'writing-essentials', 'ball-pens', 149::numeric, 179::numeric, 17::numeric, 48,
    'CHAASRI Studio', array['ball pens','writing','everyday']::text[],
    '{"count":"3","ink":"Blue","tip":"0.7 mm"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85',
    'Pens and writing supplies on a desk'
  ),
  (
    'Pocket Sticky Notes Set', 'pocket-sticky-notes-set', 'CHA-OFF-011',
    'A handy mix of page flags and note pads for marking chapters, reminders, and ideas.',
    'Colourful page flags and note pads for quick reminders.',
    'office-supplies', 'sticky-notes', 129::numeric, 159::numeric, 19::numeric, 36,
    'CHAASRI Studio', array['sticky notes','office','study']::text[],
    '{"pieces":"5 pads","use":"Notes and page markers","colours":"Assorted"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85',
    'Colourful notes beside a notebook'
  ),
  (
    'Watercolour Brush Pen Set', 'watercolour-brush-pen-set', 'CHA-ART-012',
    'Flexible brush-tip pens for lettering, sketching, and adding colour to journal pages.',
    'Brush-tip colour pens for lettering and creative notes.',
    'art-craft', 'sketch-pens', 279::numeric, 329::numeric, 15::numeric, 22,
    'CHAASRI Studio', array['brush pens','art','lettering']::text[],
    '{"count":"12","tip":"Flexible brush tip","use":"Lettering and sketching"}'::jsonb,
    true, true, false, null::text,
    'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85',
    'Colourful art supplies for creative projects'
  ),
  (
    'Blush Pencil Case', 'blush-pencil-case', 'CHA-SCH-013',
    'A roomy zip pencil case to keep pens, pencils, and small school essentials together.',
    'A soft-colour pencil case for school and study days.',
    'school-college', 'pencil-geometry-boxes', 229::numeric, 279::numeric, 18::numeric, 19,
    'CHAASRI Studio', array['pencil case','school','organiser']::text[],
    '{"material":"Fabric","closure":"Zip","use":"Stationery storage"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=85',
    'Neat desk with stationery storage'
  ),
  (
    'Personalised Pen Gift Set', 'personalised-pen-gift-set', 'CHA-CUS-014',
    'A ready-to-gift pen set personalised with a name or short message.',
    'A thoughtful pen gift with your own personal touch.',
    'customized-stationery', 'customized-pens', 329::numeric, 379::numeric, 13::numeric, 16,
    'CHAASRI Studio', array['personalized','pen','gift']::text[],
    '{"includes":"2 pens and gift box","personalization":"Name or short message"}'::jsonb,
    true, true, true, 'Name or short message to print',
    'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85',
    'Giftable pens and stationery'
  ),
  (
    'Mini Art Journal', 'mini-art-journal', 'CHA-ART-015',
    'A portable blank-page journal for doodles, colour studies, and ideas on the go.',
    'A pocket-sized blank journal for sketches and ideas.',
    'art-craft', 'drawing-books', 199::numeric, 239::numeric, 17::numeric, 31,
    'CHAASRI Studio', array['journal','sketchbook','art']::text[],
    '{"pages":"80","paper":"120 GSM","format":"A6"}'::jsonb,
    false, true, false, null::text,
    'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85',
    'Small journal open for sketching'
  ),
  (
    'Little Desk Gift Hamper', 'little-desk-gift-hamper', 'CHA-GIF-016',
    'A cheerful bundle of desk-friendly stationery for birthdays and thank-you gifts.',
    'A cheerful stationery hamper for someone who loves a tidy desk.',
    'gift-collections', 'gift-hampers', 899::numeric, 1099::numeric, 18::numeric, 8,
    'CHAASRI Studio', array['gift hamper','desk','stationery']::text[],
    '{"occasion":"Everyday gifting","includes":"Assorted desk stationery"}'::jsonb,
    true, true, false, null::text,
    'https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=900&q=85',
    'Wrapped stationery gift hamper'
  )
) as v(
  name, slug, sku, description, short_description, category_slug, subcategory_slug,
  price, original_price, discount_percent, stock, brand, tags, specifications,
  is_featured, is_new_arrival, is_customizable, customization_label, image_url, image_alt
)
join public.categories c on c.slug = v.category_slug
join public.categories sc on sc.slug = v.subcategory_slug and sc.parent_id = c.id
on conflict (sku) do update set
  name = excluded.name,
  slug = excluded.slug,
  description = excluded.description,
  short_description = excluded.short_description,
  category_id = excluded.category_id,
  subcategory_id = excluded.subcategory_id,
  price = excluded.price,
  original_price = excluded.original_price,
  discount_percent = excluded.discount_percent,
  stock = excluded.stock,
  brand = excluded.brand,
  tags = excluded.tags,
  specifications = excluded.specifications,
  is_featured = excluded.is_featured,
  is_new_arrival = excluded.is_new_arrival,
  is_visible = excluded.is_visible,
  is_customizable = excluded.is_customizable,
  customization_label = excluded.customization_label,
  updated_at = now();

insert into public.product_images (product_id, url, alt, sort_order, is_primary)
select
  p.id,
  v.image_url,
  v.image_alt,
  0,
  not exists (
    select 1 from public.product_images current_image
    where current_image.product_id = p.id and current_image.is_primary
  )
from (values
  ('pastel-grid-notebook', 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85', 'Pastel grid notebook'),
  ('everyday-gel-pen-set', 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85', 'Colourful gel pens on a notebook'),
  ('pastel-highlighter-set', 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85', 'Colourful art and stationery supplies'),
  ('mini-watercolour-starter-kit', 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85', 'Colourful art supplies for painting'),
  ('wooden-desk-organizer', 'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=85', 'Neat desk setup with stationery'),
  ('personalized-name-notebook', 'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=900&q=85', 'Notebook open for writing'),
  ('little-star-keychain', 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=900&q=85', 'Small colourful accessories'),
  ('student-surprise-gift-box', 'https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=900&q=85', 'A wrapped stationery gift box'),
  ('daily-focus-planner', 'https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=900&q=85', 'Open daily planner with handwritten notes'),
  ('soft-grip-ball-pen-trio', 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85', 'Pens and writing supplies on a desk'),
  ('pocket-sticky-notes-set', 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85', 'Colourful notes beside a notebook'),
  ('watercolour-brush-pen-set', 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85', 'Colourful art supplies for creative projects'),
  ('blush-pencil-case', 'https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?auto=format&fit=crop&w=900&q=85', 'Neat desk with stationery storage'),
  ('personalised-pen-gift-set', 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=900&q=85', 'Giftable pens and stationery'),
  ('mini-art-journal', 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=85', 'Small journal open for sketching'),
  ('little-desk-gift-hamper', 'https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=900&q=85', 'Wrapped stationery gift hamper')
) as v(product_slug, image_url, image_alt)
join public.products p on p.slug = v.product_slug
where not exists (
  select 1 from public.product_images existing_image
  where existing_image.product_id = p.id and existing_image.url = v.image_url
);
