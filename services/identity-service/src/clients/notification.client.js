const RESEND_URL = 'https://api.resend.com/emails';

/**
 * Notification adapter cho Identity Service:
 * 1. Neu co NOTIFICATION_SERVICE_URL -> goi POST /internal/notifications/email
 * 2. Nguoc lai, neu co RESEND_API_KEY & EMAIL_FROM -> fallback goi truc tiep Resend API
 * 3. O moi truong development/test neu chua cau hinh ca hai -> log ra console de khong chan luong dev
 */
async function sendEmail({ to, subject, text, html }) {
  const notifBase = process.env.NOTIFICATION_SERVICE_URL?.trim();
  if (notifBase) {
    const url = new URL('/internal/notifications/email', notifBase).toString();
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.INTERNAL_SERVICE_KEY?.trim()) {
      headers['X-Internal-Service-Key'] = process.env.INTERNAL_SERVICE_KEY.trim();
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to, subject, text, html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) {
      throw new Error(`Notification Service rejected email (HTTP ${resp.status}).`);
    }
    return resp.json().catch(() => ({ ok: true }));
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[IDENTITY][DEV-MAIL] to=${to} | subject=${subject}\n${text || html || ''}`);
      return { id: 'dev-console-mail' };
    }
    throw new Error('Thiếu cấu hình NOTIFICATION_SERVICE_URL hoặc RESEND_API_KEY/EMAIL_FROM.');
  }

  const payload = { from, to, subject };
  if (text !== undefined) payload.text = text;
  if (html !== undefined) payload.html = html;

  const response = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Resend từ chối yêu cầu (HTTP ${response.status}).`);
  }
  return { id: result?.id || 'resend-sent' };
}

module.exports = { sendEmail };
