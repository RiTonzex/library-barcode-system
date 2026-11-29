import {
  applySecurityHeaders,
  checkRateLimit,
  getClientIp,
  getGasConfig,
  isAllowedOrigin,
} from './_security.js';

function emptyDashboardResponse() {
  return {
    stats: {
      today_total_scans: 0,
      today_granted_scans: 0,
      today_denied_scans: 0,
      today_unique_students: 0,
      peak_hour: 'N/A',
      top_year_level: '-',
      top_faculty: '-',
      hourly_distribution: [],
      faculty_distribution: [],
      year_distribution: [],
      last_updated: new Date().toISOString(),
    },
    recent_logs: [],
    configured: false,
  };
}

export default async function handler(req, res) {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  const clientIp = getClientIp(req);
  if (!checkRateLimit(clientIp, 'stats', 20, 10000)) {
    return res.status(429).json({ error: 'Too many requests' });
  }

  const { webhookUrl, apiSecret } = getGasConfig();
  if (!webhookUrl) {
    return res.status(200).json(emptyDashboardResponse());
  }

  try {
    const url = new URL(webhookUrl);
    url.searchParams.set('action', 'dashboard');
    if (apiSecret) {
      url.searchParams.set('secret', apiSecret);
    }

    const gasRes = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });

    if (gasRes.ok) {
      const data = await gasRes.json().catch(() => null);
      if (data && data.stats) {
        return res.status(200).json({
          stats: data.stats,
          recent_logs: Array.isArray(data.recent_logs) ? data.recent_logs : [],
          configured: true,
        });
      }
    }
  } catch (err) {
    console.warn('Failed to fetch dashboard stats from GAS:', err);
  }

  return res.status(200).json({ ...emptyDashboardResponse(), configured: true });
}
