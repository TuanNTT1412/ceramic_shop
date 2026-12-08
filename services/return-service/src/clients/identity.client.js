async function getUserSummary(userId) {
  if (!userId) return null;
  const base = (process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001').replace(/\/$/, '');
  const key = process.env.INTERNAL_SERVICE_KEY;
  if (!key) return null;

  try {
    const res = await fetch(`${base}/internal/users/${encodeURIComponent(userId)}`, {
      method: 'GET',
      headers: { 'X-Internal-Service-Key': key },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    return payload?.data || null;
  } catch {
    return null;
  }
}

module.exports = { getUserSummary };
