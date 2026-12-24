import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'orbit_session';
const SESSION_SECONDS = 8 * 60 * 60;

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders
    }
  });
}

export function methodNotAllowed(allowed) {
  return json({ error: 'method_not_allowed', allowed }, 405, { allow: allowed.join(', ') });
}

export function readCookie(request, name) {
  const cookieHeader = request.headers.get('cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function signature(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function createSessionCookie(secret) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })).toString('base64url');
  const token = `${payload}.${signature(payload, secret)}`;
  return `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export function isAuthenticated(request) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return false;
  const token = readCookie(request, COOKIE_NAME);
  const [payload, suppliedSignature, extra] = token.split('.');
  if (!payload || !suppliedSignature || extra) return false;
  const expected = signature(payload, secret);
  const a = Buffer.from(suppliedSignature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isInteger(decoded.exp) && decoded.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function requireAuth(request) {
  if (!isAuthenticated(request)) return json({ error: 'unauthorized', message: 'Bitte erneut anmelden.' }, 401);
  return null;
}

export async function readJson(request, maxBytes = 1_000_000) {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new Error('request_too_large');
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('invalid_json'); }
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export function safeError(error) {
  if (error?.name === 'AbortError') return 'Der externe Dienst hat nicht rechtzeitig geantwortet.';
  if (error?.message === 'request_too_large') return 'Die Anfrage ist zu groß.';
  if (error?.message === 'invalid_json') return 'Ungültiges JSON.';
  return 'Der externe Dienst ist momentan nicht erreichbar.';
}

export function timeoutSignal(milliseconds = 25_000) {
  return AbortSignal.timeout(milliseconds);
}
