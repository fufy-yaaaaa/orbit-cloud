export default async () => {
  const baseUrl = process.env.URL || process.env.DEPLOY_PRIME_URL;
  const secret = process.env.SESSION_SECRET;

  if (!baseUrl || !secret) {
    console.error('NVIDIA daily check not started: Netlify URL or SESSION_SECRET is missing.');
    return;
  }

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/.netlify/functions/nvidia-model-check-background`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-orbit-scheduler-secret': secret
      },
      body: JSON.stringify({ source: 'daily-schedule' }),
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok && response.status !== 202) {
      console.error(`NVIDIA background check trigger failed with HTTP ${response.status}.`);
      return;
    }
    console.log('NVIDIA daily model verification background job triggered.');
  } catch (error) {
    console.error('NVIDIA daily model verification trigger failed:', error?.message || 'unknown error');
  }
};
