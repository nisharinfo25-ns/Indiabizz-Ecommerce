import { ORDER_STATUS_META } from '@indiabizz/business-logic';
import type { OrderStatus } from '@indiabizz/shared-types';

const TONE_CLASSES = {
  gold: 'border-ibz-gold/40 bg-ibz-gold/15 text-ibz-gold-light',
  info: 'border-ibz-info/40 bg-ibz-info/15 text-blue-300',
  warning: 'border-ibz-warning/40 bg-ibz-warning/15 text-amber-300',
  success: 'border-ibz-success/40 bg-ibz-success/15 text-emerald-300',
  error: 'border-ibz-error/40 bg-ibz-error/15 text-red-300',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[meta.tone]}`}>
      {meta.label}
    </span>
  );
}
