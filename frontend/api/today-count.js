import {
  applySecurityHeaders,
  checkRateLimit,
  getClientIp,
  getGasConfig,
  isAllowedOrigin,
} from './_security.js';

export default async function handler(req, res) {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  const clientIp = getClientIp(req);
  if (!checkRateLimit(clientIp, 'today_count', 30, 10000)) {
    return res.status(429).json({ error: 'Too many requests' });
  }

  const { webhookUrl, apiSecret } = getGasConfig();
  if (!webhookUrl) {
    return res.status(200).json({ today_unique_students: 0, configured: false });
  }

  try {
    const url = new URL(webhookUrl);
    url.searchParams.set('action', 'today_count');
    if (apiSecret) {
      url.searchParams.set('secret', apiSecret);
    }

    const gasRes = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });

    if (gasRes.ok) {
      const data = await gasRes.json().catch(() => ({}));
      return res.status(200).json({
        today_unique_students: Number(data.today_unique_students ?? 0),
        configured: true,
      });
    }
  } catch (err) {
    console.warn('Failed to fetch today_count from GAS:', err);
  }

  return res.status(200).json({ today_unique_students: 0, configured: true });
}
