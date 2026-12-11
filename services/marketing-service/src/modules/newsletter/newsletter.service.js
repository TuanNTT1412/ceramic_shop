const prisma = require('../../config/db');
const catalogClient = require('../../clients/catalog.client');
const { sendEmail } = require('../email/email.service');

const subscriberPublicFields = {
  id: true,
  email: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

function newsletterError(status, message, appCode) {
  return Object.assign(new Error(message), { status, appCode });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatVnd(amount) {
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount) || 0)} ₫`;
}

function resolveFrontendOrigin() {
  const raw = process.env.FRONTEND_URL?.trim() || 'http://localhost:5173';
  return raw.replace(/\/+$/, '');
}

function mapProductForEmail(product, frontendOrigin) {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const prices = variants.map((v) => v.price).filter((p) => typeof p === 'number');
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;

  let rawImageUrl = null;
  for (const variant of variants) {
    const img = variant.images?.[0]?.imageUrl;
    if (img) {
      rawImageUrl = img;
      break;
    }
  }

  const imageUrl = rawImageUrl
    ? /^https?:\/\//i.test(rawImageUrl)
      ? rawImageUrl
      : `${frontendOrigin}${rawImageUrl.startsWith('/') ? '' : '/'}${rawImageUrl}`
    : null;

  return {
    id: product.id,
    name: product.name,
    priceFormatted: formatVnd(minPrice),
    imageUrl,
    detailUrl: `${frontendOrigin}/products/${product.id}`,
  };
}

function renderNewsletterHtml({ subject, message, products, unsubscribeUrl }) {
  const safeSubject = escapeHtml(subject);
  const safeMessage = message
    ? `<p style="margin:0 0 24px 0;font-size:15px;line-height:1.7;color:#524337;white-space:pre-line;">${escapeHtml(message)}</p>`
    : '';

  const productCardsHtml = products
    .map(
      (item) => `
        <tr>
          <td style="padding:0 0 18px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border:1px solid #e5d8cb;border-radius:12px;overflow:hidden;">
              <tr>
                ${
                  item.imageUrl
                    ? `<td width="132" valign="top" style="width:132px;padding:14px 0 14px 14px;">
                        <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" width="118" height="118" style="display:block;width:118px;height:118px;object-fit:cover;border-radius:8px;background-color:#f0e7dc;" />
                      </td>`
                    : ''
                }
                <td valign="middle" style="padding:16px 18px;">
                  <div style="font-family:Georgia,'Times New Roman',serif;font-size:17px;font-weight:bold;color:#2b221b;margin:0 0 6px 0;">
                    ${escapeHtml(item.name)}
                  </div>
                  <div style="font-size:15px;font-weight:bold;color:#c2652a;margin:0 0 12px 0;">
                    ${escapeHtml(item.priceFormatted)}
                  </div>
                  <a href="${escapeHtml(item.detailUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#c2652a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:bold;padding:9px 16px;border-radius:8px;">
                    Chiêm ngưỡng tác phẩm
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#faf6f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#2b221b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#faf6f0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#f5eee6;border:1px solid #e5d8cb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #e5d8cb;text-align:center;background-color:#f0e7dc;">
              <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c2652a;font-weight:bold;margin-bottom:6px;">
                Sổ Mở Mẻ Lò • Gốm Sứ Hữu Nhật
              </div>
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.35;color:#2b221b;">
                ${safeSubject}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 12px 32px;">
              ${safeMessage}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${productCardsHtml}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px 32px;border-top:1px solid #e5d8cb;text-align:center;font-size:12px;line-height:1.6;color:#7e6c5e;">
              <p style="margin:0 0 8px 0;">
                Bạn nhận được thư này vì đã ghi danh vào Sổ Mở Mẻ Lò của Gốm Sứ Nghệ Thuật Hữu Nhật.
              </p>
              <p style="margin:0;">
                Nếu không muốn tiếp tục nhận thông báo mẻ lò mới, bạn có thể
                <a href="${escapeHtml(unsubscribeUrl)}" style="color:#c2652a;text-decoration:underline;">hủy đăng ký tại đây</a>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function subscribe(email) {
  const existing = await prisma.subscriber.findUnique({
    where: { email },
    select: subscriberPublicFields,
  });
  if (existing) {
    if (existing.isActive) {
      return {
        created: false,
        data: existing,
        message: 'Email này đã ghi danh Sổ Mở Mẻ Lò trước đó.',
      };
    }

    const reactivated = await prisma.subscriber.update({
      where: { id: existing.id },
      data: { isActive: true },
      select: subscriberPublicFields,
    });
    return {
      created: false,
      data: reactivated,
      message: 'Đã ghi danh lại vào Sổ Mở Mẻ Lò thành công.',
    };
  }

  const created = await prisma.subscriber.create({
    data: { email },
    select: subscriberPublicFields,
  });
  return {
    created: true,
    data: created,
    message: 'Đã ghi danh Sổ Mở Mẻ Lò thành công.',
  };
}

async function unsubscribe(token) {
  const trimmed = typeof token === 'string' ? token.trim() : '';
  if (!trimmed) {
    throw newsletterError(400, 'Thiếu mã hủy đăng ký hợp lệ.', 'INVALID_UNSUBSCRIBE_TOKEN');
  }

  const subscriber = await prisma.subscriber.findUnique({
    where: { unsubscribeToken: trimmed },
  });
  if (!subscriber) {
    throw newsletterError(404, 'Liên kết hủy đăng ký không hợp lệ hoặc không tồn tại.', 'SUBSCRIBER_NOT_FOUND');
  }

  const updated = subscriber.isActive
    ? await prisma.subscriber.update({
        where: { id: subscriber.id },
        data: { isActive: false },
      })
    : subscriber;

  return {
    email: updated.email,
    isActive: updated.isActive,
    message: 'Bạn đã hủy đăng ký nhận thông báo Sổ Mở Mẻ Lò thành công.',
  };
}

async function getActiveSubscribers() {
  return prisma.subscriber.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      isActive: true,
      createdAt: true,
    },
  });
}

async function sendNewsletter({ subscriberIds, productIds, subject, message }) {
  const [subscribers, { products, periodEndsAt }] = await Promise.all([
    prisma.subscriber.findMany({
      where: {
        id: { in: subscriberIds },
        isActive: true,
      },
    }),
    catalogClient.getProductsBatch(productIds),
  ]);

  if (subscribers.length === 0) {
    throw newsletterError(400, 'Không có người nhận hợp lệ đang hoạt động.', 'NO_ACTIVE_SUBSCRIBERS');
  }
  if (products.length === 0) {
    throw newsletterError(400, 'Sản phẩm đã chọn không còn đủ điều kiện quảng bá trong tháng.', 'NO_PRODUCTS_FOUND');
  }
  const eligibleIds = new Set(products.map(product => product.id));
  if (productIds.some(id => !eligibleIds.has(id)) || periodEndsAt <= Date.now()) {
    throw newsletterError(400, 'Có sản phẩm không còn đủ điều kiện quảng bá. Vui lòng chọn lại.', 'NEWSLETTER_PRODUCTS_INELIGIBLE');
  }

  const frontendOrigin = resolveFrontendOrigin();
  const formattedProducts = products.map((product) => mapProductForEmail(product, frontendOrigin));
  const plainTextProducts = formattedProducts
    .map((p) => `- ${p.name} (${p.priceFormatted}): ${p.detailUrl}`)
    .join('\n');

  const results = await Promise.allSettled(
    subscribers.map((subscriber) => {
      const unsubscribeUrl = `${frontendOrigin}/unsubscribe?token=${encodeURIComponent(subscriber.unsubscribeToken)}`;
      const html = renderNewsletterHtml({
        subject,
        message,
        products: formattedProducts,
        unsubscribeUrl,
      });
      const text = [
        'Sổ Mở Mẻ Lò - Gốm Sứ Hữu Nhật',
        subject,
        message ? `\n${message}` : '',
        `\nTác phẩm nổi bật:\n${plainTextProducts}`,
        `\nHủy đăng ký: ${unsubscribeUrl}`,
      ]
        .filter(Boolean)
        .join('\n');

      return sendEmail({
        to: subscriber.email,
        subject,
        text,
        html,
      });
    })
  );

  const successCount = results.filter((r) => r.status === 'fulfilled').length;
  const failedCount = results.length - successCount;

  return {
    total: results.length,
    successCount,
    failedCount,
    deliveryStatus: failedCount === 0 ? 'sent' : successCount === 0 ? 'failed' : 'partial',
  };
}

module.exports = {
  subscribe,
  unsubscribe,
  getActiveSubscribers,
  sendNewsletter,
};
