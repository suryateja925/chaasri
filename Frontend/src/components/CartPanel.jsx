import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react'

function formatPrice(value) {
  return `₹${Number(value).toLocaleString('en-IN')}`
}

export default function CartPanel({
  open,
  lines,
  subtotal,
  shipping,
  freeShippingThreshold,
  busy,
  onClose,
  onQuantityChange,
  onRemove,
  onCheckout,
}) {
  if (!open) return null

  const amountForFreeShipping = Math.max(0, freeShippingThreshold - subtotal)

  return (
    <div
      className="fixed inset-0 z-40 bg-dark/45"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your shopping bag"
        className="ml-auto flex h-full w-full max-w-lg flex-col bg-cream shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-5">
          <div className="flex items-center gap-3">
            <ShoppingBag size={19} className="text-accent" />
            <div>
              <h2 className="font-display text-xl text-dark">Your bag</h2>
              <p className="text-xs text-muted">{lines.length} {lines.length === 1 ? 'item' : 'items'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close shopping bag" className="rounded-full p-2 text-muted hover:bg-white">
            <X size={18} />
          </button>
        </header>

        {amountForFreeShipping > 0 && lines.length > 0 && (
          <p className="border-b border-line bg-white px-5 py-3 text-xs text-muted">
            Add {formatPrice(amountForFreeShipping)} more for free delivery.
          </p>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {lines.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag size={32} className="text-accent/70" />
              <h3 className="mt-4 font-display text-xl text-dark">Your bag is waiting</h3>
              <p className="mt-2 max-w-xs text-sm text-muted">Find a little something to make your day brighter.</p>
              <button type="button" onClick={onClose} className="mt-5 rounded-full bg-accent px-5 py-2.5 text-xs font-semibold text-white">
                Keep shopping
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {lines.map(({ key, product, quantity, customization, unavailable }) => (
                <article key={key} className="flex gap-3 rounded-2xl border border-line bg-white p-3">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-lavender/40">
                    {product?.image?.url && (
                      <img src={product.image.url} alt={product.image.alt || product.name} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-base text-dark">{product?.name || unavailable.name || 'Unavailable item'}</h3>
                    <p className="mt-1 text-sm font-semibold text-dark">{product ? formatPrice(product.price) : 'No longer available'}</p>
                    {customization && <p className="mt-1 text-[11px] text-muted">Personalisation: {customization}</p>}
                    {product && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Decrease ${product.name} quantity`}
                          disabled={busy || quantity <= 1}
                          onClick={() => onQuantityChange(key, quantity - 1)}
                          className="rounded-full border border-line p-1.5 text-dark disabled:opacity-40"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="min-w-5 text-center text-xs font-semibold text-dark">{quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase ${product.name} quantity`}
                          disabled={busy || quantity >= Math.min(product.stock, 99)}
                          onClick={() => onQuantityChange(key, quantity + 1)}
                          className="rounded-full border border-line p-1.5 text-dark disabled:opacity-40"
                        >
                          <Plus size={13} />
                        </button>
                        {product.stock <= quantity && (
                          <span className="text-[10px] text-muted">Max available</span>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${product?.name || unavailable.name || 'item'}`}
                    disabled={busy}
                    onClick={() => onRemove(key)}
                    className="self-start rounded-full p-2 text-muted hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>

        {lines.length > 0 && (
          <footer className="border-t border-line bg-white px-5 py-5">
            <div className="flex justify-between text-sm text-muted">
              <span>Subtotal</span><span>{formatPrice(subtotal)}</span>
            </div>
            <div className="mt-2 flex justify-between text-sm text-muted">
              <span>Delivery</span><span>{shipping === 0 ? 'Free' : formatPrice(shipping)}</span>
            </div>
            <div className="mt-3 flex justify-between border-t border-line pt-3 font-semibold text-dark">
              <span>Estimated total</span><span>{formatPrice(subtotal + shipping)}</span>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              disabled={busy || lines.some((line) => !line.product || line.product.stock < line.quantity)}
              className="mt-4 w-full rounded-full bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Continue to checkout
            </button>
            <p className="mt-3 text-center text-[10px] text-muted">Delivery charges and stock are confirmed at checkout.</p>
          </footer>
        )}
      </aside>
    </div>
  )
}
