const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'chat-smoke-internal-key';
process.env.CHATBOT_INTERNAL_SECRET = '0123456789abcdef0123456789abcdef';
process.env.CHATBOT_REQUEST_TIMEOUT_MS = '10000';

const convId = '11111111-1111-4111-8111-111111111111';
const reqId1 = '22222222-2222-4222-8222-222222222222';
const reqId2 = '33333333-3333-4333-8333-333333333333';
const reqId3 = '44444444-4444-4444-8444-444444444444';
const openAIModel = { id: 'gpt-4.1-mini', name: 'gpt-4.1-mini', enabled: true, provider: 'OpenAI', default: false };

const sampleModels = [
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', enabled: true, provider: 'OpenAI', default: true },
  { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', enabled: true, provider: 'OpenAI', default: false },
  openAIModel,
];

let mockIdentityServer;
let mockPythonServer;
let server;
let baseUrl;
let pythonMode = 'ok';
let pythonAskCalls = 0;
let lastChatbotSecret = null;
let lastTurn;

const identityFailures = {
  'identity-unavailable': [503, { message: 'Fixture outage' }],
  'identity-forbidden': [403, { message: 'Fixture denial' }],
  'identity-invalid-key': [401, { code: 'INVALID_INTERNAL_SERVICE_KEY' }],
  'identity-invalid-session': [200, { data: { valid: false } }],
  'identity-malformed-response': [200, { data: {} }],
};

before(async () => {
  mockIdentityServer = http.createServer((req, res) => {
    if (req.url === '/internal/auth/verify' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== process.env.INTERNAL_SERVICE_KEY) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, message: 'Bad internal key' }));
      }
      const failure = identityFailures[req.headers.authorization?.slice('Bearer '.length)];
      if (failure) {
        const [status, body] = failure;
        res.writeHead(status, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(body));
      }
      if (req.headers.authorization === 'Bearer user-1-token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            success: true,
            data: { valid: true, user: { userId: 'user-1', role: 'CUSTOMER' } },
          })
        );
      }
      if (req.headers.authorization === 'Bearer user-2-token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            success: true,
            data: { valid: true, user: { userId: 'user-2', role: 'CUSTOMER' } },
          })
        );
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, message: 'Invalid token' }));
    }
    res.writeHead(404);
    res.end();
  });

  mockPythonServer = http.createServer((req, res) => {
    lastChatbotSecret = req.headers['x-chatbot-secret'] || null;
    if (lastChatbotSecret !== process.env.CHATBOT_INTERNAL_SECRET) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ detail: 'invalid_secret' }));
    }

    if (req.url === '/internal/models' && req.method === 'GET') {
      if (pythonMode === 'invalid-provider') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'invalid_provider' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(sampleModels));
    }

    if (req.url === '/internal/chat' && req.method === 'POST') {
      pythonAskCalls += 1;
      if (pythonMode === 'busy') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'provider_busy' }));
      }
      if (pythonMode === 'timeout') {
        res.writeHead(504, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'timeout' }));
      }
      if (pythonMode === 'runtime-error') {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'chatbot_runtime_error' }));
      }
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        lastTurn = body;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            answer: `Trả lời cho: ${body.question}`,
            citations: [],
            products: [],
            requestedModel: body.model,
            usedModel: body.model,
            conversationState: { lastTopic: 'bat-trang' },
            status: 'ok',
            clarification: [],
            warnings: [],
          })
        );
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockIdentityServer.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => mockPythonServer.listen(0, '127.0.0.1', resolve));
  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;
  process.env.CHATBOT_SERVICE_URL = `http://127.0.0.1:${mockPythonServer.address().port}`;

  const app = require('../src/app');
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mockIdentityServer) await new Promise((resolve) => mockIdentityServer.close(resolve));
  if (mockPythonServer) await new Promise((resolve) => mockPythonServer.close(resolve));
});

beforeEach(() => {
  pythonMode = 'ok';
  pythonAskCalls = 0;
  lastChatbotSecret = null;
});

describe('Ceramic Assistant Service smoke tests', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'ceramic-assistant-service');
    assert.equal(body.status, 'ok');
  });

  it('rejects missing token and spoofed X-User-* headers with 401', async () => {
    const res1 = await fetch(`${baseUrl}/api/v1/chat/conversations`);
    assert.equal(res1.status, 401);

    const res2 = await fetch(`${baseUrl}/api/v1/chat/conversations`, {
      headers: { 'X-User-Id': 'user-1', 'X-User-Role': 'ADMIN' },
    });
    assert.equal(res2.status, 401);
  });

  it('distinguishes Identity outages and bad internal credentials from invalid sessions and forbidden users', async () => {
    for (const [token, status] of [
      ['identity-unavailable', 503],
      ['identity-invalid-key', 503],
      ['identity-malformed-response', 503],
      ['identity-forbidden', 403],
      ['identity-invalid-session', 401],
      ['invalid-token', 401],
    ]) {
      const response = await fetch(`${baseUrl}/api/v1/chat/models`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, status, token);
      assert.equal((await response.json()).success, false);
    }
    assert.equal(lastChatbotSecret, null);
  });

  it('GET /api/v1/chat/models proxies to Python /internal/models with X-Chatbot-Secret', async () => {
    const res = await fetch(`${baseUrl}/api/v1/chat/models`, {
      headers: { Authorization: 'Bearer user-1-token' },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data, sampleModels);
    assert.equal(lastChatbotSecret, process.env.CHATBOT_INTERNAL_SECRET);
    pythonMode = 'invalid-provider';
    const invalid = await fetch(`${baseUrl}/api/v1/chat/models`, {
      headers: { Authorization: 'Bearer user-1-token' },
    });
    assert.equal(invalid.status, 503);
    assert.match((await invalid.json()).message, /CHAT_LLM_PROVIDER=openai/);
  });

  it('POST /api/v1/chat/conversations validates model selection against enabled models', async () => {
    const res = await fetch(`${baseUrl}/api/v1/chat/conversations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer user-1-token',
      },
      body: JSON.stringify({ selectedModel: 'gpt-4.1' }),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.code, 'CHAT_INVALID_MODEL');
  });

  it('enforces conversation ownership (404 when owned by another user)', async () => {
    const prisma = require('../src/config/db');
    const origFindFirst = prisma.chatConversation.findFirst;
    prisma.chatConversation.findFirst = async ({ where }) => (
      where.userId === 'user-1'
        ? { id: convId, title: 'Hội thoại 1', selectedModel: 'gemini-2.5-flash' }
        : null
    );

    try {
      const res = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}`, {
        headers: { Authorization: 'Bearer user-2-token' },
      });
      const body = await res.json();
      assert.equal(res.status, 404);
      assert.equal(body.code, 'CHAT_CONVERSATION_NOT_FOUND');
    } finally {
      prisma.chatConversation.findFirst = origFindFirst;
    }
  });

  it('sendMessage persists turn, handles Python 503/504 errors, replay, conflict, and concurrency lock', async () => {
    const prisma = require('../src/config/db');
    const origFindFirst = prisma.chatConversation.findFirst;
    const origUpdateMany = prisma.chatConversation.updateMany;
    const origFindManyMsg = prisma.chatMessage.findMany;
    const origTransaction = prisma.$transaction;

    let messages = [];
    let activeTurnToken = null;
    let nextSeq = 0;
    let lockBusy = false;
    let selectedModel = 'gpt-6-luna';
    let contextState = null;

    const fakeTx = {
      chatConversation: {
        findFirst: async ({ where, select }) => {
          if (where.userId !== 'user-1' || where.id !== convId) return null;
          if (select?.nextSequence) {
            return { nextSequence: nextSeq, contextState, selectedModel, title: 'Cuộc trò chuyện mới' };
          }
          return { id: convId, title: 'Cuộc trò chuyện mới', selectedModel };
        },
        updateMany: async ({ where, data }) => {
          if (where.userId !== 'user-1' || where.id !== convId) return { count: 0 };
          if (lockBusy && where.OR) return { count: 0 };
          if (where.turnToken && where.turnToken !== activeTurnToken) return { count: 0 };
          if ('turnToken' in data) activeTurnToken = data.turnToken;
          if ('contextState' in data) contextState = data.contextState;
          if ('selectedModel' in data) selectedModel = data.selectedModel;
          if (data.nextSequence?.increment) nextSeq += data.nextSequence.increment;
          return { count: 1 };
        },
      },
      chatMessage: {
        findMany: async ({ where }) => messages.filter((m) => m.requestId === where.requestId),
        create: async ({ data }) => {
          const msg = { id: `msg-${messages.length + 1}`, ...data, createdAt: new Date().toISOString() };
          messages.push(msg);
          return msg;
        },
      },
    };

    prisma.chatConversation.findFirst = fakeTx.chatConversation.findFirst;
    prisma.chatConversation.updateMany = fakeTx.chatConversation.updateMany;
    prisma.chatMessage.findMany = fakeTx.chatMessage.findMany;
    prisma.$transaction = async (fn) => fn(fakeTx);

    try {
      // 1. Normal send -> 201, replayed: false
      const res1 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Men lam Bát Tràng là gì?', requestId: reqId1 }),
      });
      const body1 = await res1.json();
      assert.equal(res1.status, 201);
      assert.equal(body1.data.replayed, false);
      assert.equal(body1.data.assistantMessage.content, 'Trả lời cho: Men lam Bát Tràng là gì?');
      assert.equal(pythonAskCalls, 1);

      // 2. Replay same requestId + same question -> 200, replayed: true, no extra Python call
      const res2 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Men lam Bát Tràng là gì?', requestId: reqId1 }),
      });
      const body2 = await res2.json();
      assert.equal(res2.status, 200);
      assert.equal(body2.data.replayed, true);
      assert.equal(pythonAskCalls, 1);

      // 3. Same requestId + different question -> 409 CHAT_REQUEST_ID_CONFLICT
      const res3 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Câu hỏi khác?', requestId: reqId1 }),
      });
      const body3 = await res3.json();
      assert.equal(res3.status, 409);
      assert.equal(body3.code, 'CHAT_REQUEST_ID_CONFLICT');

      // 4. Concurrent lock active -> 409 CHAT_TURN_IN_PROGRESS
      lockBusy = true;
      const res4 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Câu hỏi mới', requestId: reqId2 }),
      });
      const body4 = await res4.json();
      assert.equal(res4.status, 409);
      assert.equal(body4.code, 'CHAT_TURN_IN_PROGRESS');
      lockBusy = false;

      // 5. Python 503 provider_busy -> 503 CHATBOT_BUSY and cleans turnToken
      pythonMode = 'busy';
      const res5 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Câu hỏi mới', requestId: reqId2 }),
      });
      const body5 = await res5.json();
      assert.equal(res5.status, 503);
      assert.equal(body5.code, 'CHATBOT_BUSY');
      assert.equal(activeTurnToken, null);

      // 6. Python 504 -> 504 CHATBOT_TIMEOUT
      pythonMode = 'timeout';
      const res6 = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Câu hỏi mới', requestId: reqId2 }),
      });
      const body6 = await res6.json();
      assert.equal(res6.status, 504);
      assert.equal(body6.code, 'CHATBOT_TIMEOUT');

      const retry = () => fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' },
        body: JSON.stringify({ question: 'Câu hỏi mới', requestId: reqId2 }),
      });
      pythonMode = 'runtime-error';
      const failed = await retry();
      assert.equal(failed.status, 502);
      assert.equal((await failed.json()).code, 'CHATBOT_UNAVAILABLE');
      assert.equal(activeTurnToken, null);
      const savedUserMessage = messages.find((message) => message.requestId === reqId2);

      pythonMode = 'ok';
      const recovered = await retry();
      assert.equal(recovered.status, 201);
      const { data } = await recovered.json();
      assert.equal(data.userMessage.id, savedUserMessage.id);
      assert.equal(data.assistantMessage.requestId, reqId2);
      assert.deepEqual(messages.filter((message) => message.requestId === reqId2).map((message) => message.role),
        ['USER', 'ASSISTANT']);

      selectedModel = 'gemini-2.5-flash';
      const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer user-1-token' };
      const models = await fetch(`${baseUrl}/api/v1/chat/models`, { headers });
      assert.equal(models.status, 200);
      assert.deepEqual((await models.json()).data, sampleModels);
      const priorState = contextState;
      const priorMessageIds = messages.map((message) => message.id);
      const switched = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}`, {
        method: 'PATCH', headers, body: JSON.stringify({ selectedModel: openAIModel.id }),
      });
      assert.equal(switched.status, 200);
      assert.equal((await switched.json()).data.selectedModel, openAIModel.id);
      assert.deepEqual(contextState, priorState);
      assert.deepEqual(messages.map((message) => message.id), priorMessageIds);
      const next = await fetch(`${baseUrl}/api/v1/chat/conversations/${convId}/messages`, {
        method: 'POST', headers, body: JSON.stringify({ question: 'Câu tiếp theo', requestId: reqId3 }),
      });
      assert.equal(next.status, 201);
      assert.equal((await next.json()).data.assistantMessage.usedModel, openAIModel.id);
      assert.deepEqual(lastTurn.conversation, priorState);
    } finally {
      prisma.chatConversation.findFirst = origFindFirst;
      prisma.chatConversation.updateMany = origUpdateMany;
      prisma.chatMessage.findMany = origFindManyMsg;
      prisma.$transaction = origTransaction;
    }
  });
});
