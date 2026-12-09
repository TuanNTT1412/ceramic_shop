const { serviceRequest } = require('./service-client');
const identityUrl = () => process.env.IDENTITY_SERVICE_URL || 'http://127.0.0.1:5001';

const getOrderDetail = id => serviceRequest(
  process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006',
  '/internal/orders/details/' + encodeURIComponent(id) + '/review-context',
);

async function getAuthors(userIds) {
  if (!userIds.length) return [];
  const results = [];
  for (let offset = 0; offset < userIds.length; offset += 200) {
    const data = await serviceRequest(identityUrl(), '/internal/users/batch', {
      method: 'POST', body: { ids: userIds.slice(offset, offset + 200) },
    });
    results.push(...data);
  }
  return results;
}

module.exports = { getOrderDetail, getAuthors };
