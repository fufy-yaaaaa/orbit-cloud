import { createHmac, timingSafeEqual } from 'node:crypto';
import { clearSessionCookie, createSessionCookie, json, methodNotAllowed, readJson, sameOrigin, isAuthenticated } from '../lib/_shared.mjs';

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export default async (request) => {
  if (request.method === 'GET') {
    return json({ authenticated: isAuthenticated(request) });
  }
  if (request.method === 'DELETE') {
    if (!sameOrigin(request)) return json({ error: 'forbidden_origin' }, 403);
    return json({ authenticated: false }, 200, { 'set-cookie': clearSessionCookie() });
  }
  if (request.method !== 'POST') return methodNotAllowed(['GET', 'POST', 'DELETE']);
  if (!sameOrigin(request)) return json({ error: 'forbidden_origin' }, 403);

  const adminPassword = process.env.ADMIN_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!adminPassword || !sessionSecret || sessionSecret.length < 32) {
    return json({ error: 'server_not_configured', message: 'ADMIN_PASSWORD und SESSION_SECRET müssen in Netlify gesetzt werden.' }, 503);
  }

  let body;
  try { body = await readJson(request, 10_000); }
  catch { return json({ error: 'invalid_request' }, 400); }
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || !constantTimeEqual(password, adminPassword)) {
    return json({ error: 'invalid_credentials', message: 'Passwort ist falsch.' }, 401);
  }
  return json({ authenticated: true }, 200, { 'set-cookie': createSessionCookie(sessionSecret) });
};
