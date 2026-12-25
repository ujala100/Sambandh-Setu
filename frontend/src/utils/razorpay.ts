import { Platform } from 'react-native';

/**
 * Razorpay Standard Checkout on the web. The script comes from Razorpay and opens its own secure window
 * over the page; card details never touch Sambandh. The server sends only the key id and the Razorpay
 * order id, and checks the result itself (services/payments.js) before any access is given.
 */
const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

export type RazorpayResult = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, fn: (r: { error?: { description?: string } }) => void) => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

let loading: Promise<RazorpayCtor> | null = null;

export const razorpaySupported = Platform.OS === 'web';

export function loadRazorpay(): Promise<RazorpayCtor> {
  const w = globalThis as unknown as { Razorpay?: RazorpayCtor; document?: Document };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  if (loading) return loading;
  loading = new Promise<RazorpayCtor>((resolve, reject) => {
    if (!w.document) { reject(new Error('Payments open on the web at sambandh.online.')); return; }
    const s = w.document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('The payment window could not load. Please try again.')));
    s.onerror = () => reject(new Error('The payment window could not load. Check your connection and try again.'));
    w.document.head.appendChild(s);
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

/** Opens Checkout; resolves with Razorpay's answer, or null when the member closes the window. */
export async function payWithRazorpay(o: {
  keyId: string; providerOrderId: string; amount: number; currency: string; description: string; orderId: string; color: string;
  onFailedAttempt?: (message: string) => void;
}): Promise<RazorpayResult | null> {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    const rzp = new Razorpay({
      key: o.keyId,
      amount: o.amount,
      currency: o.currency,
      order_id: o.providerOrderId,
      name: 'Sambandh',
      description: o.description,
      notes: { sambandh_order: o.orderId },
      theme: { color: o.color },
      handler: (r: RazorpayResult) => resolve(r),
      modal: { ondismiss: () => resolve(null), confirm_close: true },
    });
    rzp.on('payment.failed', (r) => o.onFailedAttempt?.(r?.error?.description || 'That attempt did not go through. You can try again.'));
    rzp.open();
  });
}
