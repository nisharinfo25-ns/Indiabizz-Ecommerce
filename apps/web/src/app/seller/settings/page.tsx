'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { paiseToRupeesString, rupeesToPaise } from '@indiabizz/business-logic';
import { Upload, ShieldCheck } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerSettingsPage() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Store Settings
  const [businessName, setBusinessName] = useState('INDIABIZZ');
  const [businessAddress, setBusinessAddress] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [shippingRupees, setShippingRupees] = useState('0');
  const [freeThresholdRupees, setFreeThresholdRupees] = useState('0');
  const [privacyPolicy, setPrivacyPolicy] = useState('');
  const [terms, setTerms] = useState('');
  const [shippingPolicy, setShippingPolicy] = useState('');
  const [cancelPolicy, setCancelPolicy] = useState('');
  const [supportInfo, setSupportInfo] = useState('');

  // Payment Settings (UPI)
  const [upiId, setUpiId] = useState('');
  const [accountHolder, setAccountHolder] = useState('INDIABIZZ');
  const [qrUrl, setQrUrl] = useState('');
  const [instructions, setInstructions] = useState('');
  const [validityHours, setValidityHours] = useState('24');

  // Seller TOTP MFA Enrollment
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [mfaQrSvg, setMfaQrSvg] = useState<string | null>(null);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    async function load() {
      const supabase = getBrowserSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      const [st, ps, { data: factors }] = await Promise.all([
        client.getStoreSettings(),
        client.getPaymentSettings(),
        supabase.auth.mfa.listFactors(),
      ]);

      if (st) {
        setBusinessName(st.business_name);
        setBusinessAddress(st.business_address);
        setContactPhone(st.contact_phone);
        setSupportEmail(st.support_email);
        setGstin(st.gstin);
        setShippingRupees(paiseToRupeesString(st.default_shipping_paise));
        setFreeThresholdRupees(paiseToRupeesString(st.free_shipping_threshold_paise));
        setPrivacyPolicy(st.privacy_policy);
        setTerms(st.terms_and_conditions);
        setShippingPolicy(st.shipping_policy);
        setCancelPolicy(st.cancellation_refund_policy);
        setSupportInfo(st.support_info);
      }
      if (ps) {
        setUpiId(ps.upi_id);
        setAccountHolder(ps.account_holder_name);
        setQrUrl(ps.upi_qr_url || '');
        setInstructions(ps.payment_instructions);
        setValidityHours(String(ps.payment_validity_hours));
      }
      setMfaEnrolled((factors?.totp ?? []).some((f) => f.status === 'verified'));
    }
    void load();
  }, []);

  async function saveStore(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/seller/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target: 'store',
        data: {
          business_name: businessName,
          business_address: businessAddress,
          contact_phone: contactPhone,
          support_email: supportEmail,
          gstin,
          default_shipping_paise: rupeesToPaise(shippingRupees || '0'),
          free_shipping_threshold_paise: rupeesToPaise(freeThresholdRupees || '0'),
          courier_options: ['ST Courier', 'DTDC', 'Delhivery', 'The Professional Couriers', 'India Post', 'Other'],
          privacy_policy: privacyPolicy,
          terms_and_conditions: terms,
          shipping_policy: shippingPolicy,
          cancellation_refund_policy: cancelPolicy,
          support_info: supportInfo,
        },
      }),
    });
    const json = await res.json();
    setBusy(false);
    setMsg(res.ok ? 'Store settings saved.' : json.error);
  }

  async function savePayment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/seller/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target: 'payment',
        data: {
          upi_id: upiId,
          account_holder_name: accountHolder,
          upi_qr_url: qrUrl || null,
          payment_instructions: instructions,
          payment_validity_hours: Number(validityHours || 24),
        },
      }),
    });
    const json = await res.json();
    setBusy(false);
    setMsg(res.ok ? 'UPI payment settings updated.' : json.error);
  }

  async function uploadQr(file: File) {
    const fd = new FormData();
    fd.append('bucket', 'brand-assets');
    fd.append('file', file);
    const res = await fetch('/api/uploads/public', { method: 'POST', body: fd });
    const json = await res.json();
    if (res.ok) setQrUrl(json.publicUrl);
    else setMsg(json.error);
  }

  async function startMfaEnroll() {
    setMsg(null);
    const supabase = getBrowserSupabaseClient();
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'INDIABIZZ Seller Authenticator' });
    if (error) {
      setMsg(error.message);
      return;
    }
    setMfaFactorId(data.id);
    setMfaQrSvg(data.totp.qr_code);
  }

  async function verifyMfaEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId) return;
    const supabase = getBrowserSupabaseClient();
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
    if (chErr) {
      setMsg(chErr.message);
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({ factorId: mfaFactorId, challengeId: ch.id, code: mfaCode.trim() });
    if (verErr) {
      setMsg(verErr.message);
      return;
    }
    setMfaEnrolled(true);
    setMfaQrSvg(null);
    setMsg('Seller TOTP MFA enabled successfully.');
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-white">Seller Settings &amp; Security</h1>
      {msg && <div className="rounded-lg border border-ibz-gold/50 bg-ibz-gold/10 p-3 text-xs text-ibz-gold">{msg}</div>}

      {/* UPI Payment Settings */}
      <form onSubmit={savePayment} className="rounded-xl border border-ibz-border bg-ibz-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ibz-gold">UPI Payment Settings (MFA Protected)</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input type="text" required placeholder="Business UPI ID (e.g. indiabizz@sbi)" value={upiId} onChange={(e) => setUpiId(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" required placeholder="Account Holder Name" value={accountHolder} onChange={(e) => setAccountHolder(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" min={1} max={168} placeholder="Validity Hours (default 24)" value={validityHours} onChange={(e) => setValidityHours(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ibz-gold px-3 py-2 text-xs text-ibz-gold">
              <Upload className="h-3.5 w-3.5" /> Upload Official UPI QR
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadQr(f);
              }} />
            </label>
            {qrUrl && <img src={qrUrl} alt="UPI QR" className="h-10 w-10 rounded object-contain bg-white" />}
          </div>
        </div>
        <textarea rows={2} placeholder="Payment Instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-5 py-2 text-xs font-semibold text-black disabled:opacity-50">
          Save UPI Payment Settings
        </button>
      </form>

      {/* Store & Policy Settings */}
      <form onSubmit={saveStore} className="rounded-xl border border-ibz-border bg-ibz-card p-6 space-y-4">
        <h2 className="text-base font-bold text-white">Store Details &amp; Business Policies</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input type="text" required placeholder="Business Name" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="Contact Phone" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="email" placeholder="Support Email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" min="0" step="0.01" placeholder="Default Shipping (INR)" value={shippingRupees} onChange={(e) => setShippingRupees(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" min="0" step="0.01" placeholder="Free Shipping Above (INR)" value={freeThresholdRupees} onChange={(e) => setFreeThresholdRupees(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        </div>
        <textarea rows={2} placeholder="Business Address" value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <div className="grid gap-3 sm:grid-cols-2">
          <textarea rows={3} placeholder="Privacy Policy" value={privacyPolicy} onChange={(e) => setPrivacyPolicy(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <textarea rows={3} placeholder="Terms & Conditions" value={terms} onChange={(e) => setTerms(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <textarea rows={3} placeholder="Shipping Policy" value={shippingPolicy} onChange={(e) => setShippingPolicy(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <textarea rows={3} placeholder="Cancellation & Refund Policy" value={cancelPolicy} onChange={(e) => setCancelPolicy(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        </div>
        <textarea rows={2} placeholder="Customer Support Information" value={supportInfo} onChange={(e) => setSupportInfo(e.target.value)} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-5 py-2 text-xs font-semibold text-black disabled:opacity-50">
          Save Store Settings
        </button>
      </form>

      {/* Multi-Factor Authentication */}
      <div className="rounded-xl border border-ibz-border bg-ibz-card p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-ibz-gold" />
          <h2 className="text-base font-bold text-white">Seller Multi-Factor Authentication (TOTP)</h2>
        </div>
        {mfaEnrolled ? (
          <p className="text-xs text-ibz-success">TOTP MFA is enrolled and active on your seller account.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-ibz-muted">Enroll an authenticator app (Google Authenticator / Authy) to protect UPI settings and seller login.</p>
            {!mfaQrSvg ? (
              <button type="button" onClick={() => void startMfaEnroll()} className="rounded-lg border border-ibz-gold px-4 py-2 text-xs font-semibold text-ibz-gold">
                Enroll TOTP MFA
              </button>
            ) : (
              <form onSubmit={verifyMfaEnroll} className="space-y-3">
                <img src={mfaQrSvg} alt="TOTP QR Code" className="h-40 w-40 rounded bg-white p-2" />
                <div className="flex gap-2">
                  <input type="text" required maxLength={6} placeholder="Enter 6-digit code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
                  <button type="submit" className="rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black">Verify MFA</button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
