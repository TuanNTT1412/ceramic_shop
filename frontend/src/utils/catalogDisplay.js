export function getStockLabel(quantity) {
  if (quantity === 0) return 'Hết hàng';
  if (Number.isInteger(quantity) && quantity > 0) return `Còn ${quantity} tác phẩm`;
  return 'Chưa xác minh tồn kho';
}

export function hasVariantPrice(price) {
  return Number.isFinite(price) && price >= 0;
}

export function productImage(url) {
  return url && !url.includes('example.com') ? url : '/images/product-unavailable.svg';
}
