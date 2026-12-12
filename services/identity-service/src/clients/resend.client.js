const RESEND_URL = 'https://api.resend.com/emails';

async function sendEmail({ to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[IDENTITY][DEV-MAIL] to=${to} | subject=${subject}\n${text || html || ''}`);
      return { id: 'dev-console-mail' };
    }
    throw new Error('Thiếu cấu hình RESEND_API_KEY hoặc EMAIL_FROM.');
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
