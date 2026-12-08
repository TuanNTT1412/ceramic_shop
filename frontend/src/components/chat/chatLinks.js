import { ROUTES } from '../../constants';

export function chatProductUrl({ productId, variantId }) {
  if (!productId) return null;
  const path = `${ROUTES.PRODUCTS}/${encodeURIComponent(productId)}`;
  return variantId ? `${path}?${new URLSearchParams({ variantId })}` : path;
}
