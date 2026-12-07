import { CUSTOMER_TIMELINE_STEPS, ORDER_STATUS_META, formatISTDateTime } from '@indiabizz/business-logic';
import type { OrderStatus, OrderStatusHistory } from '@indiabizz/shared-types';
import { CheckCircle2, Circle, AlertTriangle } from 'lucide-react';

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

export function OrderTimeline({
  currentStatus,
  history,
}: {
  currentStatus: OrderStatus;
  history: OrderStatusHistory[];
}) {
  const reached = new Map<OrderStatus, OrderStatusHistory>();
  for (const h of history) {
    reached.set(h.new_status, h);
  }
  reached.set(currentStatus, reached.get(currentStatus) ?? {
    id: 'current',
    order_id: '',
    previous_status: null,
    new_status: currentStatus,
    changed_by: null,
    actor_role: 'system',
    source_interface: 'system',
    reason: null,
    metadata: {},
    created_at: new Date().toISOString(),
  });

  const isException = [
    'ORDER_REJECTED',
    'ORDER_CANCELLED',
    'PAYMENT_EXPIRED',
    'DELIVERY_INVESTIGATION',
    'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED',
    'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
  ].includes(currentStatus);

  return (
    <div className="space-y-4">
      {isException && (
        <div className="flex items-start gap-3 rounded-lg border border-ibz-warning/50 bg-ibz-warning/10 p-3 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ibz-warning" />
          <div>
            <p className="font-semibold">{ORDER_STATUS_META[currentStatus].label}</p>
            <p className="text-xs text-amber-200/80">{ORDER_STATUS_META[currentStatus].description}</p>
          </div>
        </div>
      )}

      <ol className="space-y-3">
        {CUSTOMER_TIMELINE_STEPS.map((step) => {
          const entry = reached.get(step);
          const isCurrent = currentStatus === step;
          const completed = Boolean(entry);
          return (
            <li key={step} className="flex items-start gap-3">
              {completed ? (
                <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${isCurrent ? 'text-ibz-gold' : 'text-ibz-success'}`} />
              ) : (
                <Circle className="mt-0.5 h-5 w-5 shrink-0 text-ibz-border" />
              )}
              <div className="flex-1 border-b border-ibz-border/50 pb-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-sm font-medium ${completed ? 'text-white' : 'text-ibz-muted'}`}>
                    {ORDER_STATUS_META[step].label}
                  </span>
                  {entry && (
                    <span className="text-xs text-ibz-muted">{formatISTDateTime(entry.created_at)}</span>
                  )}
                </div>
                {entry?.reason && <p className="mt-0.5 text-xs text-ibz-muted">{entry.reason}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
