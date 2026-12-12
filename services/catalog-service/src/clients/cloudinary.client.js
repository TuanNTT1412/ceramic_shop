const { v2: cloudinary } = require('cloudinary');

function ensureCloudinaryConfigured() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    const err = new Error('Thiếu cấu hình CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.');
    err.status = 503;
    throw err;
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return { cloudName };
}

function uploadProductImage(buffer, options = {}) {
  ensureCloudinaryConfigured();
  const folder = options.folder || 'ceramic_shop/products/uploads';
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (err, result) => {
        if (err || !result?.secure_url) {
          const uploadErr = new Error(err?.message || 'Không thể tải ảnh lên Cloudinary.');
          uploadErr.status = 502;
          return reject(uploadErr);
        }
        return resolve({
          imageUrl: result.secure_url,
          publicId: result.public_id,
        });
      }
    );
    stream.end(buffer);
  });
}

function extractPublicIdFromUrl(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl.trim()) return null;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  if (!cloudName) return null;
  const escaped = cloudName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = imageUrl.match(
    new RegExp(`^https?:\\/\\/res\\.cloudinary\\.com\\/${escaped}\\/image\\/upload\\/(?:v\\d+\\/)?(.+?)\\.[a-z0-9]+(?:\\?.*)?$`, 'i')
  );
  return match ? decodeURIComponent(match[1]) : null;
}

async function deleteImageByUrl(imageUrl) {
  try {
    const publicId = extractPublicIdFromUrl(imageUrl);
    if (!publicId || !publicId.startsWith('ceramic_shop/products/uploads/')) {
      return { deleted: false, reason: 'not_managed_upload' };
    }
    ensureCloudinaryConfigured();
    const res = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    return { deleted: res?.result === 'ok', result: res?.result, publicId };
  } catch (err) {
    console.warn('[catalog-service] Cloudinary delete warning:', err?.message);
    return { deleted: false, reason: 'error' };
  }
}

module.exports = {
  uploadProductImage,
  extractPublicIdFromUrl,
  deleteImageByUrl,
};
