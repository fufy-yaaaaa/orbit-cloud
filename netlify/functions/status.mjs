import { json, methodNotAllowed, timeoutSignal } from '../lib/_shared.mjs';

export default async (request) => {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  const result = {
    backend: 'online',
    quickAi: Boolean(process.env.NVIDIA_API_KEY),
    heavyAi: 'not_configured',
    heavyDetail: 'KaggleUI ist noch nicht verbunden.',
    storage: 'not_configured'
  };

  const base = (process.env.KAGGLEUI_BASE_URL || '').trim().replace(/\/$/, '');
  const apiKey = process.env.KAGGLEUI_API_KEY;
  if (base && apiKey) {
    try {
      const response = await fetch(`${base}/v1/models`, {
        headers: { authorization: `Bearer ${apiKey}` },
        signal: timeoutSignal(7_000)
      });
      result.heavyAi = response.ok ? 'online' : 'unreachable';
      result.heavyDetail = response.ok ? 'KaggleUI API antwortet.' : `KaggleUI antwortet mit HTTP ${response.status}.`;
    } catch {
      result.heavyAi = 'unreachable';
      result.heavyDetail = 'Kaggle-Tunnel ist nicht erreichbar oder abgelaufen.';
    }
  }

  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    result.storage = 'bot_configured_limited';
  }
  return json(result);
};
