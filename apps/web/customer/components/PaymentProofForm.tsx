'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatINR, paiseToRupeesString, rupeesToPaise } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { ImageCompressUpload, type UploadedImageInfo } from './ImageCompressUpload';

const PAYMENT_APPS = [
  'Google Pay',
  'PhonePe',
  'Paytm',
  'BHIM',
  'Amazon Pay',
  'Other UPI App',
] as const;

export function PaymentProofForm({
  order,
  isAdditional = false,
}: {
  order: Order;
  isAdditional?: boolean;
}) {
  const router = useRouter();
  const activeReq = (order.payment_requests ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const expectedPaise = activeReq?.expected_amount_paise ?? order.total_paise;
  const today = new Date().toISOString().slice(0, 10);

  const [paidRupees, setPaidRupees] = useState(paiseToRupeesString(expectedPaise));
  const [payerName, setPayerName] = useState(order.shipping_address_snapshot.recipient_name || '');
  const [utrNumber, setUtrNumber] = useState('');
  const [paymentApp, setPaymentApp] = useState<(typeof PAYMENT_APPS)[number]>('Google Pay');
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentTime, setPaymentTime] = useState('12:00');
  const [remarks, setRemarks] = useState('');
  const [uploads, setUploads] = useState<UploadedImageInfo[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (uploads.length === 0) {
      setError('Please upload your UPI payment screenshot.');
      return;
    }

    let paidPaise: number;
    try {
      paidPaise = rupeesToPaise(paidRupees);
    } catch {
      setError('Enter a valid paid amount in Rupees.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_payment_proof',
          paidAmountPaise: paidPaise,
          payerName,
          utrNumber,
          paymentApp,
          paymentDate,
          paymentTime,
          screenshotPath: uploads[0]!.path,
          screenshotSha256: uploads[0]!.sha256,
          remarks,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit payment proof.');

      router.push(`/orders/${order.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-6">
      <h2 className="text-lg font-bold text-white">
        {isAdditional ? 'Submit Additional Payment Verification Proof' : 'Submit UPI Payment Proof'}
      </h2>

      <div className="grid gap-3 rounded-lg border border-ibz-border bg-ibz-secondary p-3 text-xs sm:grid-cols-2">
        <div>
          <span className="text-ibz-muted">Order ID:</span>{' '}
          <strong className="text-ibz-gold">{order.order_number}</strong>
        </div>
        <div>
          <span className="text-ibz-muted">Expected Amount:</span>{' '}
          <strong className="text-white">{formatINR(expectedPaise)}</strong>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs text-ibz-muted">Actual Paid Amount (INR)</label>
          <input
            type="text"
            required
            value={paidRupees}
            onChange={(e) => setPaidRupees(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Payer Name</label>
          <input
            type="text"
            required
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">UPI Transaction ID / UTR Number</label>
          <input
            type="text"
            required
            value={utrNumber}
            onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
            placeholder="e.g. 412345678901"
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Payment Application</label>
          <select
            value={paymentApp}
            onChange={(e) => setPaymentApp(e.target.value as (typeof PAYMENT_APPS)[number])}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          >
            {PAYMENT_APPS.map((app) => (
              <option key={app} value={app}>{app}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Payment Date</label>
          <input
            type="date"
            required
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Payment Time</label>
          <input
            type="time"
            required
            value={paymentTime}
            onChange={(e) => setPaymentTime(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
      </div>

      <ImageCompressUpload
        bucket="payment-proofs"
        label="Payment Screenshot (JPG, PNG, WEBP — readable transaction details required)"
        maxFiles={1}
        onChange={setUploads}
      />

      <div>
        <label className="block text-xs text-ibz-muted">Additional Remarks (Optional)</label>
        <textarea
          rows={2}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        />
      </div>

      {error && <p className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
      >
        {submitting ? 'Submitting Proof...' : 'Submit Payment Proof'}
      </button>
    </form>
  );
}
