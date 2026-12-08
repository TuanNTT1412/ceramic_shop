import client from './client';

const CHAT_BASE = '/chat';
const SEND_MESSAGE_TIMEOUT_MS = 130000; // > 115s timeout mặc định của Backend

const conversationPath = (id) => `${CHAT_BASE}/conversations/${encodeURIComponent(id)}`;

function readData(response, validator) {
  const data = response?.data;
  if (response?.success !== true || (validator && !validator(data))) {
    const error = new Error('Phản hồi chatbot từ máy chủ không hợp lệ.');
    error.code = 'CHAT_INVALID_RESPONSE';
    throw error;
  }
  return data;
}

export const chatApi = {
  getModels: async (config) =>
    readData(await client.get(`${CHAT_BASE}/models`, config), Array.isArray),

  createConversation: async (payload = {}, config) =>
    readData(
      await client.post(`${CHAT_BASE}/conversations`, payload, config),
      (d) => Boolean(d?.id)
    ),

  listConversations: async (params = {}, config) =>
    readData(
      await client.get(`${CHAT_BASE}/conversations`, { ...config, params }),
      (d) => Array.isArray(d?.conversations)
    ),

  getConversation: async (id, config) =>
    readData(await client.get(conversationPath(id), config), (d) => Boolean(d?.id)),

  updateConversation: async (id, payload, config) =>
    readData(
      await client.patch(conversationPath(id), payload, config),
      (d) => Boolean(d?.id)
    ),

  deleteConversation: async (id, config) => {
    await client.delete(conversationPath(id), config);
  },

  getMessages: async (id, params = {}, config) =>
    readData(
      await client.get(`${conversationPath(id)}/messages`, { ...config, params }),
      (d) => Array.isArray(d?.messages)
    ),

  sendMessage: async (id, { question, requestId }, config = {}) =>
    readData(
      await client.post(
        `${conversationPath(id)}/messages`,
        { question, requestId },
        { timeout: SEND_MESSAGE_TIMEOUT_MS, ...config }
      ),
      (d) => [[d?.userMessage, 'USER'], [d?.assistantMessage, 'ASSISTANT']].every(
        ([message, role]) => message?.id && message.conversationId === id &&
          message.requestId === requestId && message.role === role &&
          typeof message.content === 'string' && Number.isInteger(message.sequence)
      )
    ),
};
