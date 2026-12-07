import { OrderStatus } from '@indiabizz/shared-types';

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  ORDER_PLACED: ['ORDER_ACCEPTED', 'ORDER_REJECTED', 'ORDER_CANCELLED'],
  ORDER_ACCEPTED: ['AWAITING_PAYMENT', 'ORDER_REJECTED', 'ORDER_CANCELLED'],
  AWAITING_PAYMENT: ['PAYMENT_UNDER_VERIFICATION', 'PAYMENT_EXPIRED', 'ORDER_REJECTED', 'ORDER_CANCELLED'],
  PAYMENT_UNDER_VERIFICATION: [
    'PAYMENT_VERIFIED',
    'READY_TO_DISPATCH',
    'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED',
    'AWAITING_PAYMENT',
  ],
  ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED: ['PAYMENT_UNDER_VERIFICATION', 'ORDER_CANCELLED'],
  PAYMENT_VERIFIED: ['READY_TO_DISPATCH'],
  READY_TO_DISPATCH: ['DISPATCHED'],
  DISPATCHED: ['DELIVERY_VERIFICATION_PENDING', 'DELIVERED', 'DELIVERY_INVESTIGATION'],
  DELIVERY_VERIFICATION_PENDING: [
    'DELIVERED',
    'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
    'DELIVERY_INVESTIGATION',
  ],
  ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED: [
    'DELIVERY_VERIFICATION_PENDING',
    'DELIVERED',
    'DELIVERY_INVESTIGATION',
  ],
  DELIVERED: [],
  ORDER_REJECTED: [],
  ORDER_CANCELLED: [],
  PAYMENT_EXPIRED: ['PAYMENT_UNDER_VERIFICATION', 'ORDER_REJECTED', 'ORDER_CANCELLED'],
  DELIVERY_INVESTIGATION: ['DELIVERED'],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from].includes(to);
}

export function assertValidOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new Error(`Invalid order status transition from ${from} to ${to}`);
  }
}

export interface OrderStatusMeta {
  label: string;
  tone: 'gold' | 'info' | 'warning' | 'success' | 'error';
  description: string;
}

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  ORDER_PLACED: {
    label: 'Order Placed',
    tone: 'gold',
    description: 'Order received. Awaiting seller confirmation before payment.',
  },
  ORDER_ACCEPTED: {
    label: 'Order Accepted',
    tone: 'info',
    description: 'Seller accepted your order and reserved stock. Payment request pending.',
  },
  AWAITING_PAYMENT: {
    label: 'Awaiting Payment',
    tone: 'warning',
    description: 'Seller initiated UPI payment. Pay exact amount and upload screenshot.',
  },
  PAYMENT_UNDER_VERIFICATION: {
    label: 'Payment Under Verification',
    tone: 'info',
    description: 'Your payment proof has been submitted and is under seller review.',
  },
  ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED: {
    label: 'Additional Payment Verification Needed',
    tone: 'warning',
    description: 'Seller requested additional proof or clarification for your payment.',
  },
  PAYMENT_VERIFIED: {
    label: 'Payment Verified',
    tone: 'success',
    description: 'Seller verified bank credit for your payment.',
  },
  READY_TO_DISPATCH: {
    label: 'Ready to Dispatch',
    tone: 'gold',
    description: 'Payment verified. Packing in progress for courier dispatch.',
  },
  DISPATCHED: {
    label: 'Dispatched',
    tone: 'info',
    description: 'Handed over to courier. Confirm with product photos once received.',
  },
  DELIVERY_VERIFICATION_PENDING: {
    label: 'Delivery Verification Pending',
    tone: 'info',
    description: 'Received-product photos submitted and awaiting seller verification.',
  },
  ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED: {
    label: 'Additional Delivery Verification Needed',
    tone: 'warning',
    description: 'Seller requested additional delivery photos or information.',
  },
  DELIVERED: {
    label: 'Delivered',
    tone: 'success',
    description: 'Delivery verified and completed.',
  },
  ORDER_REJECTED: {
    label: 'Order Rejected',
    tone: 'error',
    description: 'Order was rejected by the seller.',
  },
  ORDER_CANCELLED: {
    label: 'Order Cancelled',
    tone: 'error',
    description: 'Order was cancelled.',
  },
  PAYMENT_EXPIRED: {
    label: 'Payment Expired',
    tone: 'error',
    description: 'Payment request expired before proof submission.',
  },
  DELIVERY_INVESTIGATION: {
    label: 'Delivery Investigation',
    tone: 'warning',
    description: 'Delivery or late payment is under seller investigation.',
  },
};

export const CUSTOMER_TIMELINE_STEPS: readonly OrderStatus[] = [
  'ORDER_PLACED',
  'ORDER_ACCEPTED',
  'AWAITING_PAYMENT',
  'PAYMENT_UNDER_VERIFICATION',
  'PAYMENT_VERIFIED',
  'READY_TO_DISPATCH',
  'DISPATCHED',
  'DELIVERY_VERIFICATION_PENDING',
  'DELIVERED',
] as const;
