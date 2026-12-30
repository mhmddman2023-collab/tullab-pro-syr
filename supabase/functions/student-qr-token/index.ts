// TULLAB PRO | طلاب برو
// Supabase Edge Function: student-qr-token
//
// Allows an authenticated, email-verified student to obtain, regenerate,
// check status of, or revoke ONLY their own cryptographic QR token.
//
// Security properties:
// - Verifies caller JWT via Supabase Auth (never trusts user_id from body).
// - Requires confirmed email address.
// - Verifies caller's `public.profiles.role = 'student'` (403 otherwise).
// - Generates 256-bit CSPRNG token (`TPQR_` + 32 random bytes base64url).
// - Stores ONLY the SHA-256 hex digest in `public.student_qr_tokens`.
// - Never returns another student's data or token hash.
// - Never uses wildcard CORS on authenticated responses.
// - Marks responses `Cache-Control: no-store`.
//
// Required environment variables (Supabase Edge Function Secrets):
// - SUPABASE_URL (built-in)
// - SUPABASE_ANON_KEY (built-in)
// - SUPABASE_SERVICE_ROLE_KEY (built-in)
// - ALLOWED_ORIGINS (comma-separated allowed web origins, e.g. https://app.example.com)
// Optional:
// - STUDENT_QR_TOKEN_TTL_DAYS (integer 1..365, defaults to 90)

import { createClient } from 'npm:@supabase/supabase-js@2';

type QrAction = 'status' | 'issue' | 'regenerate' | 'revoke';

const ALLOWED_ACTIONS = new Set<QrAction>(['status', 'issue', 'regenerate', 'revoke']);
const TOKEN_PREFIX = 'TPQR_';

function parseAllowedOrigins(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
}

function buildCorsHeaders(origin: string | null, allowedOrigins: Set<string>): {
  headers: Record<string, string>;
  originAllowed: boolean;
} {
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin',
  };

  if (!origin) {
    return { headers: baseHeaders, originAllowed: true };
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.size > 0 && allowedOrigins.has(normalizedOrigin)) {
    return {
      headers: {
        ...baseHeaders,
        'Access-Control-Allow-Origin': normalizedOrigin,
      },
      originAllowed: true,
    };
  }

  return { headers: baseHeaders, originAllowed: false };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateSecureQrToken(): string {
  const randomBytes = new Uint8Array(32); // 256 bits of CSPRNG entropy
  crypto.getRandomValues(randomBytes);
  return `${TOKEN_PREFIX}${toBase64Url(randomBytes)}`;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function resolveTokenTtlDays(raw: string | undefined): number {
  const parsed = Number.parseInt((raw ?? '').trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 90;
  return Math.min(parsed, 365);
}

async function revokeIssuedHashSafely(
  adminClient: ReturnType<typeof createClient>,
  studentUserId: string,
  tokenHash: string
): Promise<void> {
  try {
    await adminClient
      .from('student_qr_tokens')
      .update({
        is_active: false,
        revoked_at: new Date().toISOString(),
        revoked_reason: 'issue_failed',
      })
      .eq('student_user_id', studentUserId)
      .eq('token_hash', tokenHash)
      .eq('is_active', true)
      .is('revoked_at', null);
  } catch {
    // Fail safely without exposing token hashes or secrets.
  }
}

Deno.serve(async (req: Request) => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const origin = req.headers.get('Origin');
  const { headers: corsHeaders, originAllowed } = buildCorsHeaders(origin, allowedOrigins);

  if (!originAllowed) {
    return jsonResponse({ ok: false, error: 'origin_not_allowed' }, 403, corsHeaders);
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
  }

  const authHeader = req.headers.get('Authorization')?.trim() ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ') || authHeader.length < 16) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401, corsHeaders);
  }

  // Verify the caller's JWT with a user-scoped client (never trusts body user IDs).
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user?.id) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401, corsHeaders);
  }

  if (!user.email_confirmed_at) {
    return jsonResponse({ ok: false, error: 'email_not_verified' }, 403, corsHeaders);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Enforce student role using the authenticated user's ID (never trusts body user IDs).
  // Does not require `is_verified = true`.
  try {
    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
    }

    if (!profile || profile.role !== 'student') {
      return jsonResponse({ ok: false, error: 'forbidden' }, 403, corsHeaders);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
  }

  let action: QrAction = 'issue';
  try {
    const rawBody = await req.json();
    if (rawBody && typeof rawBody === 'object' && 'action' in rawBody) {
      const candidate = String((rawBody as { action?: unknown }).action ?? '').trim();
      if (!ALLOWED_ACTIONS.has(candidate as QrAction)) {
        return jsonResponse({ ok: false, error: 'invalid_action' }, 400, corsHeaders);
      }
      action = candidate as QrAction;
    }
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_request' }, 400, corsHeaders);
  }

  let issuedTokenHash: string | null = null;

  try {
    if (action === 'status') {
      const { data: activeRow, error: statusError } = await adminClient
        .from('student_qr_tokens')
        .select('created_at, expires_at, last_verified_at')
        .eq('student_user_id', user.id)
        .eq('is_active', true)
        .is('revoked_at', null)
        .maybeSingle();

      if (statusError) {
        return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
      }

      const isExpired =
        Boolean(activeRow?.expires_at) &&
        new Date(activeRow!.expires_at as string).getTime() <= Date.now();

      return jsonResponse(
        {
          ok: true,
          has_active_token: Boolean(activeRow) && !isExpired,
          created_at: activeRow && !isExpired ? activeRow.created_at : null,
          expires_at: activeRow && !isExpired ? activeRow.expires_at : null,
          last_verified_at: activeRow && !isExpired ? activeRow.last_verified_at : null,
        },
        200,
        corsHeaders
      );
    }

    if (action === 'revoke') {
      const { data: updatedRows, error: revokeError } = await adminClient
        .from('student_qr_tokens')
        .update({
          is_active: false,
          revoked_at: new Date().toISOString(),
          revoked_reason: 'user_revoked',
        })
        .eq('student_user_id', user.id)
        .eq('is_active', true)
        .is('revoked_at', null)
        .select('id');

      if (revokeError) {
        return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
      }

      const revokedCount = Array.isArray(updatedRows) ? updatedRows.length : 0;
      return jsonResponse(
        {
          ok: true,
          revoked: revokedCount > 0,
          revoked_count: revokedCount,
        },
        200,
        corsHeaders
      );
    }

    // action === 'issue' | 'regenerate'
    const rawToken = generateSecureQrToken();
    const tokenHash = await sha256Hex(rawToken);
    const ttlDays = resolveTokenTtlDays(Deno.env.get('STUDENT_QR_TOKEN_TTL_DAYS'));
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
    const revokedReason = action === 'regenerate' ? 'user_regenerated' : 'rotated';

    issuedTokenHash = tokenHash;
    const { data: rotatedRows, error: rotateError } = await adminClient.rpc(
      'rotate_student_qr_token',
      {
        p_student_user_id: user.id,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_revoked_reason: revokedReason,
      }
    );

    if (rotateError) {
      await revokeIssuedHashSafely(adminClient, user.id, tokenHash);
      issuedTokenHash = null;
      return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
    }

    const row = Array.isArray(rotatedRows) ? rotatedRows[0] : rotatedRows;
    if (!row || typeof row !== 'object' || !('token_id' in row) || !row.token_id) {
      await revokeIssuedHashSafely(adminClient, user.id, tokenHash);
      issuedTokenHash = null;
      return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
    }

    const response = jsonResponse(
      {
        ok: true,
        qr_token: rawToken,
        created_at: row.created_at ?? new Date().toISOString(),
        expires_at: row.expires_at ?? expiresAt,
      },
      200,
      corsHeaders
    );
    issuedTokenHash = null;
    return response;
  } catch {
    if (issuedTokenHash) {
      await revokeIssuedHashSafely(adminClient, user.id, issuedTokenHash);
      issuedTokenHash = null;
    }
    return jsonResponse({ ok: false, error: 'service_unavailable' }, 503, corsHeaders);
  }
});
