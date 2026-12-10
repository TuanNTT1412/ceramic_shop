const { serviceRequest } = require('./service-client');

const identityUrl = () => process.env.IDENTITY_SERVICE_URL || 'http://127.0.0.1:5001';
const catalogUrl = () => process.env.CATALOG_SERVICE_URL || 'http://127.0.0.1:5002';
const cartUrl = () => process.env.CART_SERVICE_URL || 'http://127.0.0.1:5007';

const getCustomer = (id) => serviceRequest(identityUrl(), '/internal/users/' + encodeURIComponent(id));

async function saveShippingAddress(order, authorization) {
  const addressDetail = order.deliveryAddress?.trim();
  if (!authorization || order.deliveryType !== 'SHIPPING' || !addressDetail) return;
  const path = '/api/v1/users/addresses';
  const addresses = await serviceRequest(identityUrl(), path, { authorization });
  if (addresses.some(address => address.addressDetail === addressDetail)) return;
  await serviceRequest(identityUrl(), path, {
    method: 'POST', authorization,
    body: { receiverName: order.receiverName, receiverPhone: order.receiverPhone, addressDetail },
  });
}
const claimCart = (body) => serviceRequest(cartUrl(), '/internal/checkout/claims', { method: 'POST', body });
const listStaleClaims = (cursor) => serviceRequest(
  cartUrl(), '/internal/checkout/claims/stale' + (cursor ? '?' + new URLSearchParams({ afterId: cursor }) : ''),
);
const updateClaim = (id, action, body) => serviceRequest(
  cartUrl(), '/internal/checkout/claims/' + encodeURIComponent(id) + '/' + action, { method: 'POST', body },
);

async function fetchBatches(ids, load) {
  const uniqueIds = [...new Set(ids)];
  const batches = [];
  for (let offset = 0; offset < uniqueIds.length; offset += 100) {
    batches.push(uniqueIds.slice(offset, offset + 100));
  }
  return (await Promise.all(batches.map(load))).flat();
}

const getVariants = (ids) => fetchBatches(ids, (variantIds) =>
  serviceRequest(catalogUrl(), '/internal/variants/lookup', { method: 'POST', body: { variantIds } }));
const getCustomers = (ids) => fetchBatches(ids, (userIds) =>
  serviceRequest(identityUrl(), '/internal/users/batch', { method: 'POST', body: { ids: userIds } }));

const getReviews = (ids) => {
  const base = process.env.ORDER_REVIEW_SERVICE_URL;
  return base ? fetchBatches(ids, (orderDetailIds) =>
    serviceRequest(base, '/internal/reviews/by-order-details', { method: 'POST', body: { orderDetailIds } })) : [];
};

module.exports = { getCustomer, getCustomers, getVariants, getReviews, claimCart, listStaleClaims, updateClaim, saveShippingAddress };
