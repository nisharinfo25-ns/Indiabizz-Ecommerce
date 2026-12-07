'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime, rupeesToPaise } from '@indiabizz/business-logic';
import { PAYMENT_MORE_VERIFICATION_REASONS, type Order, type PaymentSubmission } from '@indiabizz/shared-types';
import { AlertTriangle, CheckCircle2, Maximize2, X } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerPaymentVerificationPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [bankConfirm, setBankConfirm] = useState<Record<string, boolean>>({});
  const [issueReason, setIssueReason] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const client = new IndiabizzApiClient(supabase);
    const { items } = await client.listOrders({
      status: ['PAYMENT_UNDER_VERIFICATION', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED'],
      pageSize: 50,
    });

    const detailed = (
      await Promise.all(items.map((o) => client.getOrderDetail(o.id)))
    ).filter((o): o is Order => Boolean(o));

    const urls: Record<string, string> = {};
    for (const o of detailed) {
      for (const s of o.payment_submissions ?? []) {
        const u = await client.createSignedUrl('payment-proofs', s.screenshot_path, 300);
        if (u) urls[s.id] = u;
      }
    }

    setOrders(detailed);
    setSignedUrls(urls);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-pay-verify', () => void load());
  }, []);

  async function handleVerify(order: Order, sub: PaymentSubmission) {
    if (!bankConfirm[sub.id]) {
      setFeedback('Please confirm that actual bank credit has been received before verifying.');
      return;
    }
    setBusyId(sub.id);
    setFeedback(null);
    const res = await fetch(`/api/orders/${order.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_payment',
        submissionId: sub.id,
        bankCreditConfirmed: true,
        verifiedUtr: sub.utr_number,
        verifiedAmountPaise: sub.paid_amount_paise || rupeesToPaise('1'),
        source: 'seller_web',
      }),
    });
    const json = await res.json();
    setBusyId(null);
    if (!res.ok) setFeedback(json.error || 'Verification failed.');
    else {
      setFeedback(`Payment verified for ${order.order_number}. Moved to Ready to Dispatch.`);
      void load();
    }
  }

  async function handleIssue(order: Order, sub: PaymentSubmission, decision: 'NEED_MORE_VERIFICATION' | 'REJECTED') {
    const reason = (issueReason[sub.id] || '').trim();
    if (!reason) {
      setFeedback('Please select or enter a reason first.');
      return;
    }
    setBusyId(sub.id);
    setFeedback(null);
    const res = await fetch(`/api/orders/${order.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'review_payment_issue',
        submissionId: sub.id,
        decision,
        reason,
        source: 'seller_web',
      }),
    });
    const json = await res.json();
    setBusyId(null);
    if (!res.ok) setFeedback(json.error || 'Update failed.');
    else {
      setFeedback(`Updated payment verification status for ${order.order_number}.`);
      void load();
    }
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading payment verification queue...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Manual UPI Payment Verification</h1>
        <p className="text-xs text-ibz-muted">
          Verify actual bank credit before approving. Never rely solely on screenshots or automated OCR.
        </p>
      </div>

      {feedback && (
        <div className="rounded-lg border border-ibz-gold/50 bg-ibz-gold/10 p-3 text-xs text-ibz-gold-light">
          {feedback}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
          No payments pending verification.
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const subs = (order.payment_submissions ?? []).slice().sort((a, b) => b.submission_sequence - a.submission_sequence);
            const latestSub = subs[0];
            if (!latestSub) return null;

            return (
              <div key={order.id} className="rounded-2xl border border-ibz-border bg-ibz-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ibz-border pb-3">
                  <div>
                    <span className="text-lg font-bold text-ibz-gold">{order.order_number}</span>
                    <p className="text-xs text-ibz-muted">
                      Customer: {order.shipping_address_snapshot.recipient_name} ({order.shipping_address_snapshot.mobile_number})
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-ibz-muted">Expected: <strong className="text-white">{formatINR(latestSub.expected_amount_paise)}</strong></p>
                    <p className="text-ibz-muted">Reported Paid: <strong className="text-ibz-gold">{formatINR(latestSub.paid_amount_paise)}</strong></p>
                  </div>
                </div>

                {/* Warning Flags */}
                {latestSub.warning_flags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-ibz-warning/60 bg-ibz-warning/10 p-3 text-xs text-amber-200">
                    <AlertTriangle className="h-4 w-4 text-ibz-warning" />
                    <span className="font-semibold">Potential Issues Flagged (Warning Only):</span>
                    {latestSub.warning_flags.map((flag) => (
                      <span key={flag} className="rounded bg-ibz-warning/25 px-2 py-0.5 font-mono text-[11px]">
                        {flag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid gap-5 lg:grid-cols-2">
                  {/* Proof Details */}
                  <div className="space-y-2 text-xs">
                    <p><span className="text-ibz-muted">UTR / Ref:</span> <strong className="text-white">{latestSub.utr_number}</strong></p>
                    <p><span className="text-ibz-muted">Payer Name:</span> <span className="text-white">{latestSub.payer_name}</span></p>
                    <p><span className="text-ibz-muted">App:</span> <span className="text-white">{latestSub.payment_app}</span></p>
                    <p><span className="text-ibz-muted">Payment Date/Time:</span> <span className="text-white">{latestSub.payment_date} {latestSub.payment_time}</span></p>
                    <p><span className="text-ibz-muted">Submitted At (IST):</span> <span className="text-white">{formatISTDateTime(latestSub.created_at)}</span></p>
                    {latestSub.remarks && <p><span className="text-ibz-muted">Remarks:</span> <span className="text-white">{latestSub.remarks}</span></p>}

                    {subs.length > 1 && (
                      <div className="mt-3 border-t border-ibz-border pt-2">
                        <p className="font-semibold text-ibz-muted">Previous Submissions ({subs.length - 1}):</p>
                        {subs.slice(1).map((prev) => (
                          <p key={prev.id} className="text-[11px] text-ibz-muted">
                            #{prev.submission_sequence} UTR {prev.utr_number} ({prev.review_status})
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Screenshot */}
                  <div className="space-y-2">
                    {signedUrls[latestSub.id] ? (
                      <div className="relative overflow-hidden rounded-xl border border-ibz-border bg-black">
                        <img
                          src={signedUrls[latestSub.id]}
                          alt={`Payment screenshot UTR ${latestSub.utr_number}`}
                          className="max-h-64 w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setZoomImage(signedUrls[latestSub.id]!)}
                          className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-black/80 px-2.5 py-1 text-xs text-ibz-gold"
                        >
                          <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-ibz-border p-4 text-xs text-ibz-muted">
                        Screenshot preview unavailable.
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="space-y-3 border-t border-ibz-border pt-4">
                  <label className="flex items-center gap-2 text-xs font-medium text-white">
                    <input
                      type="checkbox"
                      checked={Boolean(bankConfirm[latestSub.id])}
                      onChange={(e) => setBankConfirm((m) => ({ ...m, [latestSub.id]: e.target.checked }))}
                      className="h-4 w-4 accent-ibz-gold"
                    />
                    I confirm that {formatINR(latestSub.paid_amount_paise)} has actually been credited to the business bank account.
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === latestSub.id}
                      onClick={() => void handleVerify(order, latestSub)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-ibz-success px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Verify Payment &amp; Ready to Dispatch
                    </button>

                    <select
                      value={issueReason[latestSub.id] || ''}
                      onChange={(e) => setIssueReason((m) => ({ ...m, [latestSub.id]: e.target.value }))}
                      className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
                    >
                      <option value="">Select issue reason...</option>
                      {PAYMENT_MORE_VERIFICATION_REASONS.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>

                    <input
                      type="text"
                      placeholder="Or custom reason..."
                      value={issueReason[latestSub.id] || ''}
                      onChange={(e) => setIssueReason((m) => ({ ...m, [latestSub.id]: e.target.value }))}
                      className="min-w-[180px] flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
                    />

                    <button
                      type="button"
                      disabled={busyId === latestSub.id}
                      onClick={() => void handleIssue(order, latestSub, 'NEED_MORE_VERIFICATION')}
                      className="rounded-lg bg-ibz-warning px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"
                    >
                      Need More Verification
                    </button>

                    <button
                      type="button"
                      disabled={busyId === latestSub.id}
                      onClick={() => void handleIssue(order, latestSub, 'REJECTED')}
                      className="rounded-lg bg-ibz-error px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Reject Payment Proof
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {zoomImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <button
            type="button"
            onClick={() => setZoomImage(null)}
            className="absolute right-4 top-4 rounded-full bg-ibz-card p-2 text-white"
            aria-label="Close fullscreen image"
          >
            <X className="h-5 w-5" />
          </button>
          <img src={zoomImage} alt="Payment proof fullscreen" className="max-h-[90vh] max-w-[95vw] object-contain" />
        </div>
      )}
    </div>
  );
}
