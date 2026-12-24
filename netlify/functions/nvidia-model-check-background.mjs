import { getNvidiaModelsStore, NVIDIA_MODELS_KEY } from '../lib/nvidia-models.mjs';

const API_BASE = 'https://integrate.api.nvidia.com/v1';
const MAX_MODELS = 100;
const CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 12_000;

const FALLBACK_CANDIDATES = [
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
];

function extractModels(payload) {
  const entries = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.models)
      ? payload.models
      : [];
  return entries
    .filter((entry) => entry && typeof entry.id === 'string' && entry.id.trim())
    .map((entry) => entry.id.trim())
    .filter((id, index, all) => all.indexOf(id) === index)
    .slice(0, MAX_MODELS);
}

async function getCandidates(apiKey) {
  try {
    const response = await fetch(`${API_BASE}/models`, {
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (response.ok) {
      const models = extractModels(await response.json().catch(() => ({})));
      if (models.length) return { models, source: 'live-model-catalog' };
    }
    console.warn(`NVIDIA catalog endpoint returned HTTP ${response.status}; using documented candidate list for live verification.`);
  } catch (error) {
    console.warn('NVIDIA catalog request failed; using documented candidate list for live verification:', error?.message || 'unknown error');
  }
  return { models: FALLBACK_CANDIDATES.slice(0, MAX_MODELS), source: 'documented-candidate-list' };
}

async function probeModel(apiKey, model) {
  try {
    const response = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 2,
        temperature: 0,
        stream: false
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        model,
        status: response.status,
        reason: typeof payload?.detail === 'string'
          ? payload.detail.slice(0, 240)
          : typeof payload?.error?.message === 'string'
            ? payload.error.message.slice(0, 240)
            : `HTTP ${response.status}`
      };
    }

    if (!Array.isArray(payload?.choices) || payload.choices.length === 0) {
      return { ok: false, model, status: response.status, reason: 'HTTP erfolgreich, aber NVIDIA lieferte keine Chat-Antwort.' };
    }
    return { ok: true, model };
  } catch (error) {
    return {
      ok: false,
      model,
      status: 0,
      reason: error?.name === 'TimeoutError' || error?.name === 'AbortError'
        ? 'Zeitüberschreitung beim Modelltest.'
        : 'Netzwerkfehler beim Modelltest.'
    };
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export default async (request) => {
  const secret = process.env.SESSION_SECRET;
  if (!secret || request.headers.get('x-orbit-scheduler-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    console.error('NVIDIA model check skipped: NVIDIA_API_KEY is missing.');
    return new Response('NVIDIA_API_KEY missing', { status: 503 });
  }

  const { models: candidates, source } = await getCandidates(apiKey);
  const results = await mapWithConcurrency(
    candidates,
    CONCURRENCY,
    (model) => probeModel(apiKey, model)
  );

  const verified = results
    .filter((result) => result?.ok)
    .map((result) => ({ id: result.model, name: result.model }));

  const failures = results.filter((result) => !result?.ok);
  const checkedAt = new Date().toISOString();
  const cache = {
    models: verified,
    count: verified.length,
    candidateCount: candidates.length,
    failedCount: failures.length,
    checkedAt,
    source,
    note: verified.length === 0
      ? 'Kein Kandidat hat den echten Chat-Test bestanden. Prüfe NVIDIA_API_KEY, API-Zugriff und die Function-Logs.'
      : ''
  };

  try {
    const store = getNvidiaModelsStore();
    await store.setJSON(NVIDIA_MODELS_KEY, cache);
    console.log(JSON.stringify({
      event: 'nvidia-model-check-complete',
      checkedAt,
      candidateCount: candidates.length,
      verifiedCount: verified.length,
      failedCount: failures.length,
      sampleFailures: failures.slice(0, 5).map(({ model, status, reason }) => ({ model, status, reason }))
    }));
    return new Response(`Verified ${verified.length} of ${candidates.length} NVIDIA chat models.`, { status: 200 });
  } catch (error) {
    console.error('Could not persist NVIDIA model verification results:', error?.message || 'unknown error');
    return new Response('Could not save NVIDIA model verification results.', { status: 500 });
  }
};

export const config = { background: true };
