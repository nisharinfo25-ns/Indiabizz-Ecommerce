-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0001: Extensions & Enum Types
-- Developed by Code & Construct
-- Dedicated independent database schema (do not merge with external apps).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- User roles (strictly enforced; customers cannot self-promote to seller_admin)
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('customer', 'seller_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Strict Server-Controlled Order Status State Machine
DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'ORDER_PLACED',
    'ORDER_ACCEPTED',
    'AWAITING_PAYMENT',
    'PAYMENT_UNDER_VERIFICATION',
    'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED',
    'PAYMENT_VERIFIED',
    'READY_TO_DISPATCH',
    'DISPATCHED',
    'DELIVERY_VERIFICATION_PENDING',
    'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
    'DELIVERED',
    'ORDER_REJECTED',
    'ORDER_CANCELLED',
    'PAYMENT_EXPIRED',
    'DELIVERY_INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_state AS ENUM (
    'NOT_INITIATED',
    'AWAITING_PAYMENT',
    'UNDER_VERIFICATION',
    'ADDITIONAL_VERIFICATION_REQUIRED',
    'VERIFIED',
    'REJECTED',
    'EXPIRED',
    'LATE_PAYMENT_INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fulfillment_state AS ENUM (
    'PENDING_ACCEPTANCE',
    'ACCEPTED',
    'READY_TO_DISPATCH',
    'DISPATCHED',
    'DELIVERED',
    'CANCELLED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_verification_state AS ENUM (
    'NOT_STARTED',
    'PENDING_REVIEW',
    'ADDITIONAL_VERIFICATION_REQUIRED',
    'VERIFIED',
    'INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.reservation_status AS ENUM (
    'ACTIVE',
    'COMMITTED',
    'RELEASED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.inventory_movement_type AS ENUM (
    'INITIAL',
    'ADJUST_IN',
    'ADJUST_OUT',
    'RESERVE',
    'COMMIT',
    'RELEASE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.interface_source AS ENUM (
    'customer_web',
    'seller_web',
    'seller_mobile',
    'system'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_decision AS ENUM (
    'VERIFIED',
    'NEED_MORE_VERIFICATION',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_decision AS ENUM (
    'VERIFIED',
    'NEED_MORE_VERIFICATION',
    'MANUAL_DELIVERED',
    'INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.coupon_discount_type AS ENUM (
    'PERCENTAGE',
    'FLAT_PAISE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
