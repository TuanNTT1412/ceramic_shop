const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.CLOUDINARY_CLOUD_NAME = 'velll47x';
process.env.INTERNAL_SERVICE_KEY = process.env.INTERNAL_SERVICE_KEY || 'test-internal-key';

const app = require('../src/app');
const { extractPublicIdFromUrl, deleteImageByUrl } = require('../src/clients/cloudinary.client');

let server;
let identityServer;
let baseUrl;
let prevIdentityUrl;

before(async () => {
  prevIdentityUrl = process.env.IDENTITY_SERVICE_URL;
  identityServer = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/internal/auth/verify') {
      const auth = req.headers.authorization || '';
      res.setHeader('Content-Type', 'application/json');
      if (auth === 'Bearer admin-token') {
        res.writeHead(200);
        return res.end(JSON.stringify({ success: true, data: { user: { userId: 'admin-1', role: 'ADMIN' } } }));
      }
      if (auth === 'Bearer customer-token') {
        res.writeHead(200);
        return res.end(JSON.stringify({ success: true, data: { user: { userId: 'user-1', role: 'CUSTOMER' } } }));
      }
      res.writeHead(401);
      return res.end(JSON.stringify({ success: false, message: 'Token không hợp lệ' }));
    }
    res.writeHead(404);
    return res.end();
  });

  await new Promise((resolve) => {
    identityServer.listen(0, '127.0.0.1', () => {
      process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${identityServer.address().port}`;
      resolve();
    });
  });

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (prevIdentityUrl === undefined) {
    delete process.env.IDENTITY_SERVICE_URL;
  } else {
    process.env.IDENTITY_SERVICE_URL = prevIdentityUrl;
  }
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => identityServer.close(resolve));
});

describe('Catalog image upload & delete smoke tests', () => {
  it('POST /api/v1/products/admin/upload-image rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/products/admin/upload-image`, { method: 'POST' });
    assert.equal(res.status, 401);
  });

  it('POST /api/v1/products/admin/upload-image rejects CUSTOMER role with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/products/admin/upload-image`, {
      method: 'POST',
      headers: { Authorization: 'Bearer customer-token' },
    });
    assert.equal(res.status, 403);
  });

  it('POST /api/v1/products/admin/upload-image rejects non-image MIME with 400', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello world'], { type: 'text/plain' }), 'notes.txt');
    const res = await fetch(`${baseUrl}/api/v1/products/admin/upload-image`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
      body: form,
    });
    assert.equal(res.status, 400);
  });

  it('DELETE /api/v1/products/images/:imageId rejects CUSTOMER role with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/products/images/img-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer customer-token' },
    });
    assert.equal(res.status, 403);
  });

  it('extractPublicIdFromUrl parses Cloudinary URL and protects exhibition/ archive from auto-delete', async () => {
    const uploadedUrl = 'https://res.cloudinary.com/velll47x/image/upload/v1796890156/ceramic_shop/products/uploads/sample_abc.jpg';
    const exhibitionUrl = 'https://res.cloudinary.com/velll47x/image/upload/v1796890156/ceramic_shop/exhibition/B1/front.jpg';

    assert.equal(extractPublicIdFromUrl(uploadedUrl), 'ceramic_shop/products/uploads/sample_abc');
    assert.equal(extractPublicIdFromUrl(exhibitionUrl), 'ceramic_shop/exhibition/B1/front');

    const skipRes = await deleteImageByUrl(exhibitionUrl);
    assert.equal(skipRes.deleted, false);
    assert.equal(skipRes.reason, 'not_managed_upload');
  });
});
