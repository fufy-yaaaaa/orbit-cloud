import { json, methodNotAllowed, requireAuth } from '../lib/_shared.mjs';

export default async (request) => {
  const denied = requireAuth(request);
  if (denied) return denied;
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) return methodNotAllowed(['GET', 'POST', 'DELETE']);

  return json({
    error: 'telegram_bridge_required',
    message: 'Der Telegram-Dateimanager benötigt eine separate MTProto-Bridge mit dauerhaftem Telegram-Session-Token und Metadatenindex. Netlify Functions sind dafür nicht als langlebiger Prozess geeignet. Diese Schnittstelle nimmt noch keine Dateien an und speichert nichts.',
    supportedNow: false
  }, 501);
};
