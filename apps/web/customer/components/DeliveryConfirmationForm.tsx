'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Order } from '@indiabizz/shared-types';
import { ImageCompressUpload, type UploadedImageInfo } from './ImageCompressUpload';

export function DeliveryConfirmationForm({
  order,
  isAdditional = false,
}: {
  order: Order;
  isAdditional?: boolean;
}) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [receivedDate, setReceivedDate] = useState(today);
  const [remarks, setRemarks] = useState('');
  const [confirmedReceipt, setConfirmedReceipt] = useState(false);
  const [uploads, setUploads] = useState<UploadedImageInfo[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (uploads.length < 1 || uploads.length > 5) {
      setError('Please upload between 1 and 5 received-product photographs.');
      return;
    }
    if (!confirmedReceipt) {
      setError('Please check the receipt confirmation box.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_delivery_confirmation',
          receivedDate,
          remarks,
          confirmedReceipt: true,
          imagePaths: uploads.map((u) => u.path),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit delivery confirmation.');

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
        {isAdditional ? 'Submit Additional Delivery Verification' : 'Confirm Product Received'}
      </h2>

      <div className="rounded-lg border border-ibz-border bg-ibz-secondary p-3 text-xs">
        Order ID: <strong className="text-ibz-gold">{order.order_number}</strong>
      </div>

      <div>
        <label className="block text-xs text-ibz-muted">Received Date</label>
        <input
          type="date"
          required
          value={receivedDate}
          onChange={(e) => setReceivedDate(e.target.value)}
          className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none sm:w-64"
        />
      </div>

      <ImageCompressUpload
        bucket="delivery-proofs"
        label="Received Product Photographs (1 to 5 photos required)"
        maxFiles={5}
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

      <label className="flex items-start gap-2.5 text-sm text-white">
        <input
          type="checkbox"
          checked={confirmedReceipt}
          onChange={(e) => setConfirmedReceipt(e.target.checked)}
          className="mt-1 h-4 w-4 accent-ibz-gold"
        />
        <span>I confirm that I have received this order.</span>
      </label>

      {error && <p className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
      >
        {submitting ? 'Submitting...' : 'Submit Delivery Confirmation'}
      </button>
    </form>
  );
}
