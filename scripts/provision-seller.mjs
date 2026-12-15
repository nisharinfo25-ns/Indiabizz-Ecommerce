/**
 * Secure Initial Seller Admin Provisioning Script
 * Reads credentials strictly from environment variables (never hardcoded).
 * Usage:
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   INITIAL_SELLER_EMAIL=... INITIAL_SELLER_PASSWORD=... \
 *   node scripts/provision-seller.mjs
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.INITIAL_SELLER_EMAIL;
const password = process.env.INITIAL_SELLER_PASSWORD;
const fullName = process.env.INITIAL_SELLER_FULL_NAME || 'INDIABIZZ Store Administrator';
const phone = process.env.INITIAL_SELLER_PHONE || null;
const username = (process.env.INITIAL_SELLER_USERNAME || '').trim() || null;

if (!url || !serviceKey || !email || !password) {
  console.error('Missing required env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, INITIAL_SELLER_EMAIL, INITIAL_SELLER_PASSWORD');
  process.exit(1);
}

if (password.length < 12) {
  console.error('Seller password must be at least 12 characters.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function main() {
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listErr) throw listErr;

  let user = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone },
    });
    if (createErr) throw createErr;
    user = created.user;
    console.log(`Created seller auth user: ${user.id}`);
  } else {
    console.log(`Found existing auth user: ${user.id}`);
  }

  await admin.from('profiles').upsert({
    id: user.id,
    email,
    full_name: fullName,
    phone,
    username,
    is_active: true,
  });

  const { error: roleErr } = await admin.from('user_roles').upsert(
    {
      user_id: user.id,
      role: 'seller_admin',
      is_active: true,
      assigned_by: user.id,
    },
    { onConflict: 'user_id,role' }
  );
  if (roleErr) throw roleErr;

  await admin.from('audit_logs').insert({
    actor_id: user.id,
    actor_role: 'system',
    action: 'PROVISION_SELLER_ADMIN',
    entity_type: 'user',
    entity_id: user.id,
    source_interface: 'system',
    details: { email },
  });

  console.log('Seller admin role granted successfully. Enable TOTP MFA on first login.');
  if (username) console.log('Seller login ID configured:', username);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

