import { json, methodNotAllowed, requireAuth } from '../lib/_shared.mjs';
import { readVerifiedModels, MODEL_CACHE_MAX_AGE_MS } from '../lib/nvidia-models.mjs';

export default async (request) => {
  if (request.method !== 'GET') return methodNotAllowed(['GET']);
  const denied = requireAuth(request);
  if (denied) return denied;

  if (!process.env.NVIDIA_API_KEY) {
    return json({
      error: 'not_configured',
      message: 'NVIDIA_API_KEY fehlt in den Netlify-Environment-Variablen.',
      models: []
    }, 503);
  }

  try {
    const cache = await readVerifiedModels();
    if (!cache) {
      return json({
        models: [],
        count: 0,
        checkedAt: null,
        stale: true,
        message: 'Die erste NVIDIA-Modellprüfung wurde noch nicht ausgeführt. Bitte warte auf den täglichen Check oder starte ihn einmalig in Netlify unter Functions.'
      });
    }

    const age = Date.now() - new Date(cache.checkedAt).getTime();
    return json({
      models: cache.models,
      count: cache.models.length,
      checkedAt: cache.checkedAt,
      stale: !Number.isFinite(age) || age > MODEL_CACHE_MAX_AGE_MS,
      source: 'NVIDIA live chat verification',
      failedCount: cache.failedCount || 0,
      note: cache.note || ''
    });
  } catch (error) {
    console.error('NVIDIA model cache read failed:', error);
    return json({
      error: 'model_cache_unavailable',
      message: 'Der gespeicherte NVIDIA-Modellstatus konnte nicht gelesen werden. Prüfe Netlify Blobs und den letzten Function-Log.',
      models: []
    }, 503);
  }
};
