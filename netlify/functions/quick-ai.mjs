import { json, methodNotAllowed, readJson, requireAuth, safeError, timeoutSignal } from '../lib/_shared.mjs';
import { readVerifiedModels } from '../lib/nvidia-models.mjs';

export default async (request) => {
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  const denied = requireAuth(request);
  if (denied) return denied;

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) return json({ error: 'not_configured', message: 'NVIDIA_API_KEY fehlt in den Netlify-Environment-Variablen.' }, 503);

  let body;
  try { body = await readJson(request, 200_000); }
  catch (error) { return json({ error: error.message === 'request_too_large' ? 'request_too_large' : 'invalid_json' }, 400); }

  if (!Array.isArray(body.messages) || body.messages.length === 0) return json({ error: 'messages_required' }, 400);
  const messages = body.messages.slice(-30).filter((item) => item && ['user', 'assistant', 'system'].includes(item.role) && typeof item.content === 'string');
  if (!messages.length) return json({ error: 'invalid_messages' }, 400);

  const model = typeof body.model === 'string' && body.model.trim()
    ? body.model.trim()
    : (process.env.NVIDIA_MODEL || '').trim();
  if (!model || model.length > 200) {
    return json({ error: 'model_required', message: 'Bitte wähle zuerst ein NVIDIA-Modell aus.' }, 400);
  }

  try {
    const verified = await readVerifiedModels();
    if (!verified || !verified.models.some((entry) => entry.id === model)) {
      return json({
        error: 'model_not_verified',
        message: 'Dieses Modell wurde beim letzten täglichen NVIDIA-Check nicht als verwendbar bestätigt. Bitte wähle ein Modell aus der aktuellen Liste.'
      }, 400);
    }
  } catch (error) {
    console.error('Could not validate selected NVIDIA model:', error);
    return json({ error: 'model_validation_unavailable', message: 'Die geprüfte NVIDIA-Modellliste ist momentan nicht verfügbar.' }, 503);
  }

  try {
    const payload = JSON.stringify({ model, messages, temperature: 0.6, max_tokens: 2048, stream: false });
    let response;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: payload,
          signal: timeoutSignal(25_000)
        });
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status) || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = response.status >= 500 ? 502 : response.status;
      return json({ error: 'nvidia_error', message: data?.error?.message || `NVIDIA antwortet mit HTTP ${response.status}.`, model, retryable: [408, 425, 429, 500, 502, 503, 504].includes(response.status) }, status);
    }
    return json({ model: data.model || model, choices: data.choices || [] });
  } catch (error) {
    return json({ error: 'upstream_unavailable', message: safeError(error) }, 502);
  }
};
