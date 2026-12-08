import client from './client';

const adminPath = '/admin/policies';
const policyPath = (base, code) => `${base}/${encodeURIComponent(code)}`;

function readData(response, isList = false) {
  const data = response?.data;
  if (response?.success !== true || (isList ? !Array.isArray(data) : !data?.code)) {
    throw new Error('Phản hồi chính sách từ máy chủ không hợp lệ.');
  }
  return data;
}

const publicFields = ({ code, title, content, publishedAt }) => ({ code, title, content, publishedAt });

export const policyApi = {
  listPublished: async (config) => readData(await client.get('/policies', config), true).map(publicFields),
  getPublished: async (code, config) => publicFields(readData(await client.get(policyPath('/policies', code), config))),
  listAdmin: async (config) => readData(await client.get(adminPath, config), true),
  getAdmin: async (code, config) => readData(await client.get(policyPath(adminPath, code), config)),
  create: async (data) => readData(await client.post(adminPath, data)),
  saveDraft: async (code, draftContent) =>
    readData(await client.patch(`${policyPath(adminPath, code)}/draft`, { draftContent })),
  publish: async (code) => readData(await client.post(`${policyPath(adminPath, code)}/publish`)),
  withdraw: async (code) => readData(await client.post(`${policyPath(adminPath, code)}/withdraw`)),
};
