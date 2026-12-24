import { json, methodNotAllowed, readJson, requireAuth, safeError, timeoutSignal } from '../lib/_shared.mjs';

function getConfig() {
  const base = (process.env.KAGGLEUI_BASE_URL || '').trim().replace(/\/$/, '');
  const apiKey = process.env.KAGGLEUI_API_KEY;
  return { base, apiKey };
}

async function upstreamFetch(url, options, attempts = 2) {
  let lastError;
  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { ...options, signal: timeoutSignal(25_000) });
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status) || attempt === attempts) return response;
      lastError = new Error(`upstream_http_${response.status}`);
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    } catch (error) {
      lastError = error;
      if (attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

export default async (request) => {
  if (!['GET', 'POST'].includes(request.method)) return methodNotAllowed(['GET', 'POST']);
  const denied = requireAuth(request);
  if (denied) return denied;

  const { base, apiKey } = getConfig();
  if (!base || !apiKey) return json({
    error: 'not_configured',
    message: 'KAGGLEUI_BASE_URL und KAGGLEUI_API_KEY fehlen. Starte KaggleUI und trage die ausgegebenen Werte in Netlify ein.'
  }, 503);

  if (request.method === 'GET') {
    try {
      const response = await upstreamFetch(`${base}/v1/models`, {
        headers: { authorization: `Bearer ${apiKey}` }
      }, 1);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return json({ error: 'kaggleui_error', message: `KaggleUI antwortet mit HTTP ${response.status}.` }, response.status >= 500 ? 502 : response.status);
      const models = Array.isArray(data.data) ? data.data.map((item) => ({
        id: item.id,
        name: item.name || item.id
      })).filter((item) => typeof item.id === 'string' && item.id.length > 0) : [];
      return json({ models });
    } catch (error) {
      return json({ error: 'kaggle_unavailable', message: safeError(error) }, 502);
    }
  }

  let body;
  try { body = await readJson(request, 200_000); }
  catch (error) { return json({ error: error.message === 'request_too_large' ? 'request_too_large' : 'invalid_json' }, 400); }
  if (!Array.isArray(body.messages) || body.messages.length === 0) return json({ error: 'messages_required' }, 400);
  const messages = body.messages.slice(-30).filter((item) =>
    item && ['user', 'assistant', 'system'].includes(item.role) && typeof item.content === 'string'
  );
  if (!messages.length) return json({ error: 'invalid_messages' }, 400);

  const payload = {
    model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : 'qwen3:8b',
    messages,
    stream: false,
    max_tokens: Math.min(Math.max(Number(body.max_tokens) || 2048, 1), 4096)
  };

  try {
    const response = await upstreamFetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    }, 2);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return json({
      error: 'kaggleui_error',
      message: data?.error?.message || `KaggleUI antwortet mit HTTP ${response.status}.`
    }, response.status >= 500 ? 502 : response.status);
    return json(data);
  } catch (error) {
    return json({ error: 'kaggle_unavailable', message: safeError(error) }, 502);
  }
};
