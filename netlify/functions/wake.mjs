import { json, methodNotAllowed, requireAuth } from '../lib/_shared.mjs';

export default async (request) => {
  if (request.method !== 'POST') return methodNotAllowed(['POST']);
  const denied = requireAuth(request);
  if (denied) return denied;
  const notebookUrl = process.env.KAGGLE_NOTEBOOK_URL || 'https://www.kaggle.com/code';
  return json({
    status: 'manual_start_required',
    message: 'Kaggle-Notebooks können nicht zuverlässig über einen öffentlichen Website-Endpunkt gestartet werden. Öffne dein vorbereitetes Notebook und führe die KaggleUI-Startzelle aus.',
    notebookUrl
  }, 200);
};
