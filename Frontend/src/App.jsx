import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Loader2, Search, ShoppingBag, Sparkles, UserRound } from 'lucide-react'
import { useAuth } from './context/useAuth'
import { supabase } from './services/supabase'
import AccountPanel from './components/AccountPanel'
import CartPanel from './components/CartPanel'
import CheckoutDialog from './components/CheckoutDialog'

export default function App() {
  const { session, profile, loading: authLoading } = useAuth()
  const [checks, setChecks] = useState(null)
  const [busy, setBusy] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [sortBy, setSortBy] = useState('featured')
  const [customizations, setCustomizations] = useState({})
  const [cartNotice, setCartNotice] = useState('')
  const [cartError, setCartError] = useState('')
  const [orderNotice, setOrderNotice] = useState('')
  const [cart, setCart] = useState(() => {
    try {
      const saved = window.localStorage.getItem('chaasri-shopping-bag')
      const parsed = saved ? JSON.parse(saved) : []
      return Array.isArray(parsed)
        ? parsed
          .filter((item) => typeof item.productId === 'string' && Number.isInteger(item.quantity) && item.quantity > 0)
          .map((item) => ({
            ...item,
            key: item.key ?? `${item.productId}:`,
            quantity: Math.min(item.quantity, 99),
            customization: typeof item.customization === 'string' ? item.customization.slice(0, 60) : '',
          }))
        : []
    } catch (error) {
      console.error('Unable to restore the saved shopping bag.', error)
      return []
    }
  })

  const loadChecks = useCallback(async () => {
    if (!supabase) {
      return { configured: false }
    }

    try {
      const [categories, products, catalog, settings] = await Promise.all([
        supabase.from('categories').select('id,name,slug,parent_id,sort_order').order('sort_order').limit(60),
        supabase.from('products').select('id', { count: 'exact', head: true }),
        supabase
          .from('products')
          .select('id,name,slug,category_id,description,short_description,price,original_price,brand,tags,specifications,stock,is_featured,is_new_arrival,is_customizable,customization_label,product_images(url,alt,is_primary)')
          .eq('is_visible', true)
          .order('is_featured', { ascending: false })
          .order('name')
          .limit(24),
        supabase.from('store_settings').select('store_name,description,announcement_text,delivery_charge,free_shipping_threshold,cod_enabled,shipping_info,return_policy').eq('id', 1).maybeSingle(),
      ])

      return {
        configured: true,
        categories: categories.data ?? [],
        categoryError: categories.error,
        productCount: products.count ?? 0,
        productError: products.error,
        catalog: catalog.data ?? [],
        catalogError: catalog.error,
        settings: settings.data ?? null,
        settingsError: settings.error,
      }
    } catch (error) {
      return {
        configured: true,
        categories: [],
        categoryError: { message: error instanceof Error ? error.message : 'Unable to reach the catalog.' },
        productCount: 0,
        productError: null,
        catalog: [],
        catalogError: null,
        settings: null,
        settingsError: null,
      }
    }
  }, [])

  const runChecks = useCallback(async () => {
    setBusy(true)
    try {
      setChecks(await loadChecks())
    } finally {
      setBusy(false)
    }
  }, [loadChecks])

  useEffect(() => {
    let active = true
    loadChecks().then((result) => {
      if (active) setChecks(result)
    })
    return () => {
      active = false
    }
  }, [loadChecks])

  useEffect(() => {
    try {
      window.localStorage.setItem('chaasri-shopping-bag', JSON.stringify(cart))
    } catch (error) {
      console.error('Unable to save the shopping bag on this device.', error)
      Promise.resolve().then(() => {
        setCartError('Your bag could not be saved on this device. Keep this page open while you shop.')
      })
    }
  }, [cart])

  const roots = (checks?.categories ?? []).filter((category) => !category.parent_id)
  const featuredProduct = checks?.catalog?.[0]
  const featuredImage = featuredProduct?.product_images?.find((item) => item.is_primary)
    ?? featuredProduct?.product_images?.[0]
  const catalogError = checks?.categoryError || checks?.productError || checks?.catalogError
  const productsById = useMemo(
    () => new Map((checks?.catalog ?? []).map((product) => [product.id, product])),
    [checks?.catalog],
  )
  const cartLines = useMemo(() => cart.map((item) => {
    const key = item.key ?? `${item.productId}:`
    const product = productsById.get(item.productId)
    if (!product) return { key, product: null, quantity: item.quantity, customization: item.customization ?? '', unavailable: { ...item, id: item.productId } }
    return {
      key,
      product: {
        ...product,
        image: product.product_images?.find((image) => image.is_primary) ?? product.product_images?.[0],
      },
      quantity: item.quantity,
      customization: item.customization ?? '',
    }
  }), [cart, productsById])
  const cartItemCount = cart.reduce((total, item) => total + item.quantity, 0)
  const cartSubtotal = cartLines.reduce((total, line) => total + (line.product ? Number(line.product.price) * line.quantity : 0), 0)
  const freeShippingThreshold = Number(checks?.settings?.free_shipping_threshold ?? 999)
  const deliveryCharge = Number(checks?.settings?.delivery_charge ?? 49)
  const shipping = cartSubtotal >= freeShippingThreshold ? 0 : deliveryCharge
  const filteredProducts = useMemo(() => {
    const normalizedSearch = searchText.trim().toLocaleLowerCase()
    const filtered = (checks?.catalog ?? []).filter((product) => {
      const matchesCategory = !categoryFilter || product.category_id === categoryFilter
      const searchFields = [product.name, product.description, product.short_description, product.brand, ...(product.tags ?? [])]
      const matchesSearch = !normalizedSearch || searchFields.some((field) => field?.toLocaleLowerCase().includes(normalizedSearch))
      return matchesCategory && matchesSearch
    })

    return filtered.sort((first, second) => {
      if (sortBy === 'price-low') return Number(first.price) - Number(second.price)
      if (sortBy === 'price-high') return Number(second.price) - Number(first.price)
      if (sortBy === 'new') return Number(second.is_new_arrival) - Number(first.is_new_arrival)
      return Number(second.is_featured) - Number(first.is_featured) || first.name.localeCompare(second.name)
    })
  }, [checks?.catalog, categoryFilter, searchText, sortBy])

  function addToCart(product) {
    setCartError('')
    if (product.stock < 1) return
    const customization = customizations[product.id]?.trim() ?? ''
    if (product.is_customizable && !customization) {
      setCartNotice(`Enter ${product.customization_label?.toLowerCase() || 'personalisation'} before adding ${product.name}.`)
      return
    }
    const key = `${product.id}:${customization}`
    const existing = cart.find((item) => (item.key ?? `${item.productId}:`) === key)
    if (existing?.quantity >= product.stock) {
      setCartNotice(`That’s all the available stock for ${product.name}.`)
      return
    }
    setCart((current) => {
      const item = current.find((entry) => (entry.key ?? `${entry.productId}:`) === key)
      return item
        ? current.map((entry) => (entry.key ?? `${entry.productId}:`) === key ? { ...entry, quantity: entry.quantity + 1 } : entry)
        : [...current, { key, productId: product.id, quantity: 1, name: product.name, customization }]
    })
    setCartNotice(`${product.name} added to your bag.`)
  }

  function changeQuantity(key, quantity) {
    const item = cart.find((entry) => (entry.key ?? `${entry.productId}:`) === key)
    const product = item && productsById.get(item.productId)
    if (!product || quantity < 1) return
    setCartError('')
    setCart((current) => current.map((entry) => (entry.key ?? `${entry.productId}:`) === key
      ? { ...entry, quantity: Math.min(quantity, product.stock, 99) }
      : entry))
  }

  function removeFromCart(key) {
    setCartError('')
    setCart((current) => current.filter((item) => (item.key ?? `${item.productId}:`) !== key))
  }

  function completeOrder(order) {
    setCart([])
    setCheckoutOpen(false)
    setCartOpen(false)
    setOrderNotice(`Thank you! Order ${order.order_number} has been placed. You can follow its progress in My account.`)
  }

  return (
    <div className="min-h-screen bg-cream">
      <div className="bg-dark px-4 py-2.5 text-center text-[11px] tracking-[0.18em] text-cream/85 uppercase">
        {checks?.settings?.announcement_text || 'Free shipping on orders above ₹999 · Handpicked stationery, made personal'}
      </div>

      <header className="border-b border-line/80 bg-cream/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="font-display text-2xl leading-none tracking-tight text-dark">CHAASRI</p>
            <p className="mt-1 text-[10px] tracking-[0.28em] text-accent uppercase">Stationery &amp; Fancy Goods</p>
          </div>
          <form
            role="search"
            className="order-3 flex w-full max-w-xl items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 md:order-none md:mx-5 md:flex-1"
            onSubmit={(event) => {
              event.preventDefault()
              document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' })
            }}
          >
            <Search size={16} className="shrink-0 text-muted" />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search pens, notebooks, gifts…"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              className="min-w-0 flex-1 border-0 bg-transparent text-xs text-dark outline-none placeholder:text-muted focus:ring-0"
            />
          </form>
          <div className="flex items-center gap-2 sm:gap-3">
            <nav aria-label="Main navigation" className="mr-2 hidden items-center gap-6 text-xs font-medium text-muted sm:flex">
              <a className="transition hover:text-accent" href="#shop">Shop</a>
              <a className="transition hover:text-accent" href="#collections">Collections</a>
            </nav>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-dark hover:bg-lavender/50"
            >
              <UserRound size={14} />
              {authLoading ? 'Account' : session ? profile?.full_name || 'My account' : 'My account'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCartOpen(true)
                setCartNotice('')
              }}
              aria-label={`Open shopping bag, ${cartItemCount} items`}
              className="relative inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-accent/90"
            >
              <ShoppingBag size={14} />
              <span className="hidden sm:inline">Bag</span>
              {cartItemCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-accent">
                  {cartItemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-12 sm:py-16">
        {cartError && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{cartError}</p>}
        {cartNotice && (
          <div role="status" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-white p-3 text-xs text-dark">
            <span>{cartNotice}</span>
            <button type="button" onClick={() => { setCartOpen(true); setCartNotice('') }} className="font-semibold text-accent hover:underline">
              View bag
            </button>
          </div>
        )}
        {orderNotice && (
          <div role="status" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <span>{orderNotice}</span>
            <button type="button" onClick={() => setOrderNotice('')} aria-label="Dismiss order confirmation" className="rounded-full p-1 hover:bg-emerald-100">
              ×
            </button>
          </div>
        )}
        <section className="grid items-center gap-10 overflow-hidden rounded-[2rem] bg-lavender/55 px-7 py-9 sm:px-10 sm:py-12 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="py-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-lavender/70 px-3 py-1.5 text-[10px] font-semibold tracking-[0.2em] text-dark uppercase">
              <Sparkles size={12} /> Little things, thoughtfully chosen
            </span>
            <h1 className="mt-6 font-display text-4xl leading-[1.08] tracking-tight text-dark sm:text-5xl">
              Make every day a little <em className="text-accent">more colourful.</em>
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted">
              Discover feel-good stationery, creative essentials and thoughtful gifts for school, work and everything in between.
            </p>
            <a
              href="#shop"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-3 text-xs font-semibold text-white transition hover:bg-accent/90"
            >
              Explore the collection <ArrowRight size={15} />
            </a>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -right-5 -top-5 h-28 w-28 rounded-full bg-cream/70" />
            <div className="relative overflow-hidden rounded-[1.75rem] border border-white/70 bg-white p-3 shadow-soft">
              <div className="aspect-[4/3] overflow-hidden rounded-[1.25rem] bg-cream">
                {featuredImage?.url && (
                  <img
                    src={featuredImage.url}
                    alt={featuredImage.alt || featuredProduct.name}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="flex items-end justify-between gap-4 px-3 pb-2 pt-4">
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.18em] text-accent uppercase">A CHAASRI favorite</p>
                  <h2 className="mt-1 font-display text-lg text-dark">{featuredProduct?.name || 'A little joy for your desk'}</h2>
                </div>
                {featuredProduct && (
                  <span className="shrink-0 text-sm font-semibold text-dark">
                    ₹{Number(featuredProduct.price).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {catalogError && (
          <div role="alert" className="mt-8 flex items-center justify-between gap-4 rounded-2xl border border-line bg-white p-4 text-sm text-muted">
            <span>Our shop is having a little moment. Please try loading the collection again.</span>
            <button
              type="button"
              onClick={runChecks}
              disabled={busy}
              className="shrink-0 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : 'Try again'}
            </button>
          </div>
        )}

        {checks && !catalogError && (checks.catalog?.length ?? 0) === 0 && (
          <div className="mt-8 rounded-2xl border border-line bg-white p-6 text-center text-sm text-muted">
            We’re getting a fresh collection ready. Please check back soon.
          </div>
        )}

        {roots.length > 0 && (
          <section id="collections" className="mt-16 scroll-mt-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Shop by category</p>
                <h2 className="mt-2 font-display text-2xl text-dark">Find your kind of lovely</h2>
              </div>
              <span className="hidden text-xs text-muted sm:block">{roots.length} collections</span>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {roots.map((category, index) => (
                <article
                  key={category.id}
                  className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:shadow-soft ${categoryFilter === category.id ? 'border-accent bg-lavender/40' : 'border-line bg-white'}`}
                >
                  <p className="text-[10px] tracking-[0.18em] text-muted uppercase">
                    {String(index + 1).padStart(2, '0')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter((current) => current === category.id ? '' : category.id)
                      document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' })
                    }}
                    className="mt-3 text-left font-display text-lg text-dark hover:text-accent"
                  >
                    {category.name}
                  </button>
                  <p className="mt-2 text-xs text-muted">
                    {(checks.categories.filter((child) => child.parent_id === category.id) ?? []).length} subcategories
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {(checks?.catalog?.length ?? 0) > 0 && (
          <section id="shop" className="mt-16 scroll-mt-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Handpicked for you</p>
                <h2 className="mt-2 font-display text-2xl text-dark">Shop the collection</h2>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-muted">
                Sort
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="rounded-full border border-line bg-white px-3 py-2 text-xs text-dark">
                  <option value="featured">Featured</option>
                  <option value="new">New arrivals</option>
                  <option value="price-low">Price: low to high</option>
                  <option value="price-high">Price: high to low</option>
                </select>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-medium ${!categoryFilter ? 'border-accent bg-accent text-white' : 'border-line bg-white text-muted'}`}
              >
                All products
              </button>
              {roots.map((category) => (
                <button
                  type="button"
                  key={category.id}
                  onClick={() => setCategoryFilter(categoryFilter === category.id ? '' : category.id)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-medium ${categoryFilter === category.id ? 'border-accent bg-accent text-white' : 'border-line bg-white text-muted'}`}
                >
                  {category.name}
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'}
              {searchText.trim() && ` matching “${searchText.trim()}”`}
            </p>
            {filteredProducts.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-white p-8 text-center">
                <p className="font-display text-xl text-dark">No finds just yet</p>
                <p className="mt-2 text-sm text-muted">Try another search or choose a different collection.</p>
                <button type="button" onClick={() => { setSearchText(''); setCategoryFilter('') }} className="mt-4 text-xs font-semibold text-accent hover:underline">
                  Clear filters
                </button>
              </div>
            ) : (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredProducts.map((product) => {
                const image = product.product_images?.find((item) => item.is_primary) ?? product.product_images?.[0]
                const customization = customizations[product.id]?.trim() ?? ''
                const cartKey = `${product.id}:${customization}`
                const inCart = cart.find((item) => (item.key ?? `${item.productId}:`) === cartKey)?.quantity ?? 0
                return (
                  <article key={product.id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
                    <div className="relative aspect-[4/3] bg-lavender/40">
                      {image?.url && (
                        <img
                          src={image.url}
                          alt={image.alt || product.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      )}
                      {product.is_new_arrival && (
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[10px] font-semibold tracking-wider text-accent uppercase">
                          New
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      {product.brand && (
                        <p className="mb-1 text-[10px] font-medium tracking-wider text-muted uppercase">{product.brand}</p>
                      )}
                      <h3 className="font-display text-lg text-dark">{product.name}</h3>
                      <p className="mt-1 min-h-10 text-xs leading-relaxed text-muted">{product.short_description}</p>
                      <div className="mt-4 flex items-center gap-2">
                        <span className="text-sm font-semibold text-dark">
                          ₹{Number(product.price).toLocaleString('en-IN')}
                        </span>
                        {product.original_price > product.price && (
                          <span className="text-xs text-muted line-through">
                            ₹{Number(product.original_price).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                      <p className={`mt-2 text-[11px] ${product.stock > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {product.stock > 0
                          ? product.stock <= 5 ? `Only ${product.stock} left` : 'In stock'
                          : 'Currently unavailable'}
                      </p>
                      {product.is_customizable && (
                        <label className="mt-3 block text-[11px] font-medium text-dark">
                          {product.customization_label || 'Personalise this item'}
                          <input
                            maxLength="60"
                            value={customizations[product.id] ?? ''}
                            onChange={(event) => setCustomizations((current) => ({ ...current, [product.id]: event.target.value }))}
                            placeholder="Enter your text"
                            className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-accent"
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => addToCart(product)}
                        disabled={product.stock < 1 || inCart >= product.stock || (product.is_customizable && !customization)}
                        className="mt-3 w-full rounded-full bg-dark px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {product.stock < 1 ? 'Out of stock' : inCart >= product.stock ? 'Stock limit reached' : inCart ? `Add another · ${inCart} in bag` : 'Add to bag'}
                      </button>
                      <details className="mt-4 border-t border-line pt-3">
                        <summary className="cursor-pointer text-xs font-semibold text-accent">
                          Product details
                        </summary>
                        <div className="mt-3 space-y-3 text-xs leading-relaxed text-muted">
                          {product.description && <p>{product.description}</p>}
                          {Object.entries(product.specifications ?? {}).length > 0 && (
                            <dl className="space-y-1.5">
                              {Object.entries(product.specifications).map(([label, value]) => (
                                <div key={label} className="flex justify-between gap-3">
                                  <dt className="capitalize">{label.replace(/_/g, ' ')}</dt>
                                  <dd className="text-right font-medium text-dark">{String(value)}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {product.is_customizable && product.customization_label && (
                            <p className="rounded-lg bg-lavender/50 p-2 text-dark">
                              Personalisation: {product.customization_label}
                            </p>
                          )}
                          {(product.tags?.length ?? 0) > 0 && (
                            <p className="text-[10px]">{product.tags.join(' · ')}</p>
                          )}
                        </div>
                      </details>
                    </div>
                  </article>
                )
              })}
            </div>
            )}
          </section>
        )}
      </main>

      <footer className="mt-16 border-t border-line bg-white/70">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:grid-cols-3">
          <div>
            <p className="font-display text-xl text-dark">CHAASRI</p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {checks?.settings?.description || 'Thoughtful stationery, creative essentials and little gifts for every day.'}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-dark uppercase">Shop</p>
            <div className="mt-3 flex flex-col items-start gap-2 text-xs text-muted">
              <a href="#shop" className="hover:text-accent">All products</a>
              <a href="#collections" className="hover:text-accent">Browse collections</a>
              <button type="button" onClick={() => setAccountOpen(true)} className="hover:text-accent">My account &amp; orders</button>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-dark uppercase">Delivery &amp; returns</p>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              {checks?.settings?.shipping_info || 'Delivery charges and estimates are shown at checkout.'}
            </p>
            {checks?.settings?.return_policy && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-accent">View return policy</summary>
                <p className="mt-2 text-xs leading-relaxed text-muted">{checks.settings.return_policy}</p>
              </details>
            )}
          </div>
        </div>
      </footer>
      <AccountPanel open={accountOpen} onClose={() => setAccountOpen(false)} />
      <CartPanel
        open={cartOpen}
        lines={cartLines}
        subtotal={cartSubtotal}
        shipping={shipping}
        freeShippingThreshold={freeShippingThreshold}
        busy={busy}
        onClose={() => setCartOpen(false)}
        onQuantityChange={changeQuantity}
        onRemove={removeFromCart}
        onCheckout={() => {
          setCartOpen(false)
          setCheckoutOpen(true)
        }}
      />
      <CheckoutDialog
        open={checkoutOpen}
        user={session?.user ?? null}
        profile={profile}
        lines={cartLines}
        subtotal={cartSubtotal}
        shipping={shipping}
        codEnabled={Boolean(checks?.settings?.cod_enabled)}
        onClose={() => setCheckoutOpen(false)}
        onNeedSignIn={() => {
          setCheckoutOpen(false)
          setAccountOpen(true)
        }}
        onOrderPlaced={completeOrder}
      />
    </div>
  )
}
