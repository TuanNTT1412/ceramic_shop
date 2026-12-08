const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

require('dotenv').config({ quiet: true });
process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = process.env.INTERNAL_SERVICE_KEY || 'ceramic-internal-dev-key';
process.env.AI_SERVICE_KEY = process.env.AI_SERVICE_KEY || 'module4_secret';
process.env.AI_CAPTURE_BASE_URL = 'https://ai.ceramic.local';
process.env.AI_SERVER_INTERNAL_URL = 'http://127.0.0.1:1'; // force fast fallback to AI_CAPTURE_BASE_URL

const prisma = require('../src/config/db');
const app = require('../src/app');

let mockOrderServer;
let mockIdentityServer;
let returnServer;
let returnUrl;

const internalKey = process.env.INTERNAL_SERVICE_KEY;
const aiKey = process.env.AI_SERVICE_KEY;
const customerId = randomUUID();
const staffId = randomUUID();
const orderId = randomUUID();
const orderDetailId = randomUUID();

before(async () => {
  const completedAt = new Date().toISOString();

  mockOrderServer = http.createServer((req, res) => {
    if (req.headers['x-internal-service-key'] !== internalKey) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false }));
    }

    if (req.url.startsWith('/internal/orders/eligible-for-return')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(
        JSON.stringify({
          success: true,
          data: [
            {
              id: orderId,
              orderCode: 'ORD-2026-0001',
              createdAt: completedAt,
              orderDetails: [
                {
                  id: orderDetailId,
                  productId: randomUUID(),
                  productName: 'Bình gốm Bát Tràng B2',
                  classification: 'Men lam cổ',
                  unitPrice: 500000,
                  quantity: 1,
                  subTotal: 500000,
                  isReturnable: true,
                  thumbnail: 'https://cdn.example/ceramic_shop/products/B2/main.jpg',
                },
              ],
            },
          ],
        })
      );
    }

    if (req.url.startsWith(`/internal/orders/details/${orderDetailId}/return-context`)) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(
        JSON.stringify({
          success: true,
          data: {
            orderId,
            orderCode: 'ORD-2026-0001',
            customerId,
            orderStatus: 'COMPLETED',
            completedAt,
            updatedAt: completedAt,
            orderDetailId,
            productName: 'Bình gốm Bát Tràng B2',
            classification: 'Men lam cổ',
            unitPrice: 500000,
            quantity: 1,
            subTotal: 500000,
            isReturnable: true,
            aiProductCode: 'B2',
            productImage: 'https://cdn.example/ceramic_shop/products/B2/main.jpg',
            receiverName: 'Nguyen Van Hung',
            receiverPhone: '0912345678',
          },
        })
      );
    }

    res.writeHead(404);
    res.end();
  });

  mockIdentityServer = http.createServer((req, res) => {
    if (req.headers['x-internal-service-key'] !== internalKey) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false }));
    }
    if (req.url === `/internal/users/${customerId}`) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(
        JSON.stringify({
          success: true,
          data: { id: customerId, name: 'Nguyen Van Hung', email: 'hung@ceramic.vn' },
        })
      );
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => mockOrderServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => mockIdentityServer.listen(0, '127.0.0.1', r));
  process.env.ORDER_SERVICE_URL = `http://127.0.0.1:${mockOrderServer.address().port}`;
  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;

  await prisma.$connect();
  await new Promise((r) => {
    returnServer = app.listen(0, '127.0.0.1', () => {
      returnUrl = `http://127.0.0.1:${returnServer.address().port}`;
      r();
    });
  });
});

after(async () => {
  await prisma.returnRequest.deleteMany({ where: { orderDetailId } });
  await prisma.$disconnect();
  if (returnServer) await new Promise((r) => returnServer.close(r));
  if (mockOrderServer) await new Promise((r) => mockOrderServer.close(r));
  if (mockIdentityServer) await new Promise((r) => mockIdentityServer.close(r));
});

describe('Return Service PostgreSQL integration tests (return_db)', () => {
  let returnRequestId;

  it('1. Lists eligible items and initiates DRAFT_INSPECTING (and reuses draft on re-initiate)', async () => {
    const eligRes = await fetch(`${returnUrl}/api/v1/returns/eligible-items`, {
      headers: { 'X-User-Id': customerId },
    });
    const eligBody = await eligRes.json();
    assert.equal(eligRes.status, 200);
    assert.equal(eligBody.data.length, 1);
    assert.equal(eligBody.data[0].orderDetailId, orderDetailId);

    const init1 = await fetch(`${returnUrl}/api/v1/returns/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({
        orderId,
        orderDetailId,
        reason: 'DAMAGED_IN_TRANSIT',
        customerNote: 'Mẻ miệng bình',
      }),
    });
    const body1 = await init1.json();
    assert.equal(init1.status, 201);
    assert.equal(body1.data.productCode, 'B2');
    assert.ok(body1.data.qrCode.startsWith('data:image/png;base64,'));
    returnRequestId = body1.data.returnRequest.id;

    // Re-initiate while still DRAFT_INSPECTING -> reuses same returnRequest.id
    const init2 = await fetch(`${returnUrl}/api/v1/returns/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({
        orderId,
        orderDetailId,
        reason: 'DEFECTIVE_PRODUCT',
        customerNote: 'Quét lại QR',
      }),
    });
    const body2 = await init2.json();
    assert.equal(init2.status, 201);
    assert.equal(body2.data.returnRequest.id, returnRequestId);
    assert.equal(body2.data.returnRequest.reason, 'DEFECTIVE_PRODUCT');
  });

  it('2. AI webhook submits inspection, moves to TICKET_SUBMITTED, and blocks duplicate initiate', async () => {
    const aiRes = await fetch(`${returnUrl}/api/v1/returns/${returnRequestId}/ai-inspection`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Ai-Service-Key': aiKey,
      },
      body: JSON.stringify({
        captureSessionId: 'SESSION-TEST-1',
        capturedImages: { truoc: 'https://img/1.jpg' },
        aiDetectedDamage: true,
        aiDamageScore: 0.4,
        aiDefectType: 'CHIP_RIM',
        customerAgreedWithAi: true,
      }),
    });
    const aiBody = await aiRes.json();
    assert.equal(aiRes.status, 200);
    assert.equal(aiBody.data.status, 'TICKET_SUBMITTED');
    assert.equal(aiBody.data.aiInspection.estimatedRefundAmount, 200000);

    // Duplicate initiate after TICKET_SUBMITTED must be blocked with 400
    const dupRes = await fetch(`${returnUrl}/api/v1/returns/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({ orderId, orderDetailId, reason: 'OTHER' }),
    });
    assert.equal(dupRes.status, 400);
  });

  it('3. /my-requests and /admin return nested FE shape & approve creates Refund', async () => {
    const myRes = await fetch(`${returnUrl}/api/v1/returns/my-requests`, {
      headers: { 'X-User-Id': customerId },
    });
    const myBody = await myRes.json();
    assert.equal(myRes.status, 200);
    assert.equal(myBody.data[0].order.orderCode, 'ORD-2026-0001');
    assert.equal(myBody.data[0].orderDetail.productName, 'Bình gốm Bát Tràng B2');
    assert.equal(myBody.data[0].orderDetail.subTotal, 500000);

    const adminRes = await fetch(`${returnUrl}/api/v1/returns/admin?search=Hung`, {
      headers: { 'X-User-Id': staffId, 'X-User-Role': 'ADMIN' },
    });
    const adminBody = await adminRes.json();
    assert.equal(adminRes.status, 200);
    assert.equal(adminBody.data.length, 1);
    assert.equal(adminBody.data[0].customer.email, 'hung@ceramic.vn');

    const approveRes = await fetch(`${returnUrl}/api/v1/returns/admin/${returnRequestId}/approve`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': staffId,
        'X-User-Role': 'STAFF',
      },
      body: JSON.stringify({ adminNote: 'Duyệt hoàn tiền theo AI' }),
    });
    const approveBody = await approveRes.json();
    assert.equal(approveRes.status, 200);
    assert.equal(approveBody.data.returnRequest.status, 'APPROVED');
    assert.equal(approveBody.data.refund.refundAmount, 200000);
  });
});
