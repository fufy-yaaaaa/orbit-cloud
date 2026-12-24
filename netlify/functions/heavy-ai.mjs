import { json, methodNotAllowed, readJson, requireAuth, safeError, timeoutSignal } from '../lib/_shared.mjs';

export default async (request) => {
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  const denied = requireAuth(request);
  if (denied) return denied;
  const base = (process.env.KAGGLEUI_BASE_URL || '').trim().replace(/\/$/, '');
  const apiKey = process.env.KAGGLEUI_API_KEY;
  if (!base || !apiKey) return json({ error: 'not_configured', message: 'KAGGLEUI_BASE_URL und KAGGLEUI_API_KEY fehlen. Starte KaggleUI und trage die ausgegebenen Werte in Netlify ein.' }, 503);

  let body;
  try { body = await readJson(request, 200_000); }
  catch (error) { return json({ error: error.message === 'request_too_large' ? 'request_too_large' : 'invalid_json' }, 400); }
  if (!Array.isArray(body.messages) || body.messages.length === 0) return json({ error: 'messages_required' }, 400);
  const payload = {
    model: typeof body.model === 'string' ? body.model : 'qwen3:8b',
    messages: body.messages.slice(-30),
    stream: false,
    max_tokens: Math.min(Number(body.max_tokens) || 2048, 4096)
  };

  try {
    const response = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: timeoutSignal(20_000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return json({ error: 'kaggleui_error', message: data?.error?.message || `KaggleUI antwortet mit HTTP ${response.status}.` }, response.status >= 500 ? 502 : response.status);
    return json(data);
  } catch (error) {
    return json({ error: 'kaggle_unavailable', message: safeError(error) }, 502);
  }
};
