import { getStore } from '@netlify/blobs';

export const NVIDIA_MODELS_STORE = 'orbit-nvidia-models';
export const NVIDIA_MODELS_KEY = 'verified-models.json';
export const MODEL_CACHE_MAX_AGE_MS = 26 * 60 * 60 * 1000;

export function getNvidiaModelsStore() {
  return getStore(NVIDIA_MODELS_STORE);
}

export async function readVerifiedModels() {
  const store = getNvidiaModelsStore();
  const data = await store.get(NVIDIA_MODELS_KEY, { type: 'json' });
  if (!data || !Array.isArray(data.models)) return null;
  return data;
}
