import { useCallback, useEffect, useState } from 'react'
import { PackageCheck } from 'lucide-react'
import { supabase } from '../services/supabase'

const formatPrice = (value) => `₹${Number(value).toLocaleString('en-IN')}`

function formatDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

export default function OrderHistory({ userId }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelOrderId, setCancelOrderId] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)

  const loadOrders = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const { data: orderRows, error: orderError } = await supabase
        .from('orders')
        .select('id,order_number,status,total,payment_method,payment_status,placed_at')
        .eq('user_id', userId)
        .order('placed_at', { ascending: false })
        .limit(20)
      if (orderError) throw orderError

      const orderIds = (orderRows ?? []).map((order) => order.id)
      let items = []
      if (orderIds.length > 0) {
        const { data, error: itemsError } = await supabase
          .from('order_items')
          .select('order_id,product_name,quantity,image_url,unit_price,line_total')
          .in('order_id', orderIds)
        if (itemsError) throw itemsError
        items = data ?? []
      }

      setOrders((orderRows ?? []).map((order) => ({
        ...order,
        items: items.filter((item) => item.order_id === order.id),
      })))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load your orders.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void Promise.resolve().then(() => loadOrders(false))
  }, [loadOrders])

  async function cancelOrder(orderId) {
    setCancelBusy(true)
    setError('')
    try {
      const { error: cancelError } = await supabase.rpc('cancel_order', {
        p_order_id: orderId,
        p_reason: 'Cancelled by customer',
      })
      if (cancelError) throw cancelError
      setCancelOrderId('')
      await loadOrders(false)
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : 'Unable to cancel this order.')
    } finally {
      setCancelBusy(false)
    }
  }

  return (
    <section className="mt-8 border-t border-line pt-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Your purchases</p>
          <h3 className="mt-1 font-display text-xl text-dark">Order history</h3>
        </div>
        <button type="button" onClick={() => loadOrders()} disabled={loading} className="rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold text-dark disabled:opacity-50">
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {loading && orders.length === 0 ? (
        <p className="mt-4 text-xs text-muted">Loading your orders…</p>
      ) : orders.length === 0 && !error ? (
        <div className="mt-4 rounded-xl border border-line bg-white p-4 text-center">
          <PackageCheck size={20} className="mx-auto text-accent" />
          <p className="mt-2 text-xs text-muted">Your orders will appear here after checkout.</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {orders.map((order) => (
            <article key={order.id} className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-dark">{order.order_number}</p>
                  <p className="mt-1 text-[11px] text-muted">{formatDate(order.placed_at)}</p>
                </div>
                <div className="text-right">
                  <span className="inline-flex rounded-full bg-lavender/60 px-2.5 py-1 text-[10px] font-semibold capitalize text-dark">
                    {order.status.replace(/_/g, ' ')}
                  </span>
                  <p className="mt-1 text-xs font-semibold text-dark">{formatPrice(order.total)}</p>
                </div>
              </div>
              <div className="mt-3 space-y-2 border-t border-line pt-3">
                {order.items.map((item, index) => (
                  <div key={`${order.id}-${index}`} className="flex items-center gap-2 text-xs text-muted">
                    {item.image_url ? (
                      <img src={item.image_url} alt="" className="h-9 w-9 rounded-lg object-cover" />
                    ) : (
                      <span className="h-9 w-9 rounded-lg bg-lavender/40" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{item.product_name} × {item.quantity}</span>
                    <span className="shrink-0">{formatPrice(item.line_total)}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[10px] text-muted">
                {order.payment_method === 'cod' ? 'Cash on delivery' : 'Online payment'} · {order.payment_status.replace(/_/g, ' ')}
              </p>
              {['pending', 'confirmed', 'processing', 'packed'].includes(order.status) && (
                cancelOrderId === order.id ? (
                  <div className="mt-3 rounded-lg bg-rose-50 p-3">
                    <p className="text-xs text-rose-800">Cancel this order? This can’t be undone.</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => cancelOrder(order.id)}
                        disabled={cancelBusy}
                        className="rounded-full bg-rose-700 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                      >
                        {cancelBusy ? 'Cancelling…' : 'Confirm cancellation'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelOrderId('')}
                        disabled={cancelBusy}
                        className="rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-semibold text-dark disabled:opacity-50"
                      >
                        Keep order
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCancelOrderId(order.id)}
                    disabled={cancelBusy}
                    className="mt-3 text-[11px] font-semibold text-rose-700 hover:underline disabled:opacity-50"
                  >
                    Cancel order
                  </button>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
