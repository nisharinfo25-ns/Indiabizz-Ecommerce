'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { buildUpiAppDeepLinks, formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { Copy, Download, ExternalLink, Check } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerPaymentRequestPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [generatedQr, setGeneratedQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?next=/orders/${id}/pay`);
        return;
      }
      const detail = await new IndiabizzApiClient(supabase).getOrderDetail(id);
      setOrder(detail);
      const req = detail?.payment_requests?.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (req && !req.qr_url_snapshot) {
        const dataUrl = await QRCode.toDataURL(req.upi_intent_uri, { width: 280, margin: 2 });
        setGeneratedQr(dataUrl);
      }
      setLoading(false);
    }
    void load();
  }, [id, router]);

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading payment request...</div>;
  if (!order) return <div className="py-10 text-center text-sm text-red-400">Order not found.</div>;

  const req = order.payment_requests?.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!req) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-ibz-border bg-ibz-card p-6 text-center">
        <p className="text-sm text-ibz-muted">Payment has not been initiated by the seller for this order yet.</p>
        <Link href={`/orders/${order.id}`} className="mt-4 inline-block text-sm text-ibz-gold hover:underline">
          Back to Order Details
        </Link>
      </div>
    );
  }

  const qrSrc = req.qr_url_snapshot || generatedQr;
  const appLinks = buildUpiAppDeepLinks(req.upi_intent_uri);

  async function copyUpi() {
    await navigator.clipboard.writeText(req!.upi_id_snapshot);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">UPI Payment Request</h1>
        <p className="text-sm text-ibz-muted">Order {order.order_number}</p>
      </div>

      <div className="rounded-2xl border border-ibz-gold/40 bg-ibz-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ibz-border pb-4">
          <div>
            <p className="text-xs text-ibz-muted">Exact Payable Amount</p>
            <p className="text-3xl font-bold text-ibz-gold">{formatINR(req.expected_amount_paise)}</p>
          </div>
          <div className="text-right text-xs text-ibz-muted">
            <p>Valid Until (IST)</p>
            <p className="font-semibold text-white">{formatISTDateTime(req.expires_at)}</p>
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 items-center">
          <div className="flex flex-col items-center justify-center rounded-xl border border-ibz-border bg-white p-4">
            {qrSrc ? (
              <img src={qrSrc} alt="Official Business UPI QR Code" className="h-52 w-52 object-contain" />
            ) : (
              <div className="h-52 w-52 flex items-center justify-center text-xs text-black">QR Loading...</div>
            )}
            {qrSrc && (
              <a
                href={qrSrc}
                download={`indiabizz-upi-${order.order_number}.png`}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-xs font-semibold text-ibz-gold"
              >
                <Download className="h-3.5 w-3.5" /> Download QR
              </a>
            )}
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs text-ibz-muted">Business Account Holder</p>
              <p className="font-semibold text-white">{req.account_holder_snapshot}</p>
            </div>
            <div>
              <p className="text-xs text-ibz-muted">Business UPI ID</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="rounded bg-ibz-secondary px-2.5 py-1.5 text-xs font-semibold text-ibz-gold">
                  {req.upi_id_snapshot}
                </code>
                <button
                  type="button"
                  onClick={() => void copyUpi()}
                  className="inline-flex items-center gap-1 rounded border border-ibz-border px-2.5 py-1.5 text-xs text-white hover:border-ibz-gold"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-ibz-success" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy UPI ID'}
                </button>
              </div>
            </div>
            <div>
              <p className="text-xs text-ibz-muted">Payment Instructions</p>
              <p className="mt-1 text-xs text-white">{req.instructions_snapshot}</p>
            </div>
          </div>
        </div>

        {/* UPI App Launch Buttons */}
        <div className="space-y-2 border-t border-ibz-border pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ibz-muted">
            Open UPI App (Mobile Devices)
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={appLinks.generic} className="inline-flex items-center gap-1.5 rounded-lg bg-ibz-gold px-3.5 py-2 text-xs font-semibold text-black">
              Open UPI App <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a href={appLinks.gpay} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white hover:border-ibz-gold">
              Google Pay
            </a>
            <a href={appLinks.phonepe} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white hover:border-ibz-gold">
              PhonePe
            </a>
            <a href={appLinks.paytm} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white hover:border-ibz-gold">
              Paytm
            </a>
            <a href={appLinks.bhim} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white hover:border-ibz-gold">
              BHIM
            </a>
          </div>
          <p className="text-[11px] text-ibz-muted">
            Note: Redirecting to a UPI app does not automatically mark your order paid. After paying, upload your payment screenshot and UTR below. Never share UPI PIN or OTP.
          </p>
        </div>

        <div className="pt-2">
          <Link
            href={`/orders/${order.id}/payment-proof`}
            className="block w-full rounded-lg bg-ibz-gold py-3 text-center text-sm font-semibold text-black hover:bg-ibz-gold-light"
          >
            I Have Paid — Submit Payment Proof
          </Link>
        </div>
      </div>
    </div>
  );
}
