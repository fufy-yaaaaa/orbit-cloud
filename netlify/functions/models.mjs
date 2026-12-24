import { json, methodNotAllowed, requireAuth, safeError, timeoutSignal } from '../lib/_shared.mjs';

// Officially documented NVIDIA API Catalog chat models as a fallback if the
// account's hosted /v1/models endpoint is unavailable. Actual access may vary.
const FALLBACK_MODELS = [
  'deepseek-ai/deepseek-v4-flash',
  'deepseek-ai/deepseek-v4-flash-0731',
  'deepseek-ai/deepseek-v4-pro',
  'google/codegemma-7b',
  'google/gemma-7b',
  'meta/llama2-70b',
  'meta/llama-3.1-8b-instruct',
  'meta/llama-3.1-70b-instruct',
  'meta/llama-3.2-1b-instruct',
  'meta/llama-3.2-3b-instruct',
  'meta/llama-3.3-70b-instruct',
  'microsoft/phi-4-mini-instruct',
  'microsoft/phi-4-mini-flash-reasoning',
  'minimaxai/minimax-m2.5',
  'minimaxai/minimax-m2.7',
  'mistralai/mistral-nemotron',
  'mistralai/mixtral-8x7b-instruct',
  'mistralai/mixtral-8x22b-instruct',
  'moonshotai/kimi-k2-instruct',
  'moonshotai/kimi-k2-thinking',
  'moonshotai/kimi-k3',
  'nvidia/llama-3.1-nemoguard-8b-content-safety',
  'nvidia/llama-3.1-nemoguard-8b-topic-control',
  'nvidia/llama-3.1-nemotron-ultra-253b-v1',
  'nvidia/llama-3.3-nemotron-super-49b-v1',
  'nvidia/llama-3.3-nemotron-super-49b-v1.5',
  'nvidia/nemotron-3-nano-30b-a3b',
  'nvidia/nemotron-3-super-120b-a12b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-bolt-e4b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nvidia-nemotron-nano-9b-v2',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'poolside/laguna-xs-2-1',
  'qwen/qwen2.5-coder-32b-instruct',
  'qwen/qwen3-next-80b-a3b-instruct',
  'qwen/qwen3-next-80b-a3b-thinking',
  'qwen/qwq-32b',
  'sarvamai/sarvam-m',
  'stepfun-ai/step-3.5-flash',
  'stockmark/stockmark-2-100b-instruct',
  'thinking-machines/inkling',
  'upstage/solar-10.7b-instruct',
  'z-ai/glm4.7',
  'z-ai/glm5.1',
  'z-ai/glm-5.2',
  'z-ai/glm-5.3',
  'z-ai/glm-5.3-flash'
].map((id) => ({ id, name: id }));

export default async (request) => {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  const denied = requireAuth(request);
  if (denied) return denied;

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    return json({ error: 'not_configured', message: 'NVIDIA_API_KEY fehlt in den Netlify-Environment-Variablen.' }, 503);
  }

  try {
    const response = await fetch('https://integrate.api.nvidia.com/v1/models', {
      method: 'GET',
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: timeoutSignal(12_000)
    });
    const payload = await response.json().catch(() => ({}));
    const entries = Array.isArray(payload.data) ? payload.data : (Array.isArray(payload.models) ? payload.models : []);
    if (response.ok && entries.length) {
      const models = entries
        .filter((item) => item && typeof item.id === 'string' && item.id.trim())
        .map((item) => ({ id: item.id, name: item.id, owned_by: item.owned_by || '' }))
        .sort((a, b) => a.id.localeCompare(b.id));
      return json({ models, count: models.length, source: 'NVIDIA API' });
    }
  } catch {
    // Use the documented catalog below when live discovery is unavailable.
  }

  return json({
    models: FALLBACK_MODELS,
    count: FALLBACK_MODELS.length,
    source: 'NVIDIA documented catalog',
    note: 'Die Liste ist ein Katalog-Fallback. Nicht jedes Modell muss für jeden API-Key freigeschaltet oder aktuell verfügbar sein.'
  });
};
