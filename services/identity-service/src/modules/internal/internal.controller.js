const internalService = require('./internal.service');

const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || req.body?.token;
    const result = await internalService.verifyAccessToken(token);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const getUserById = async (req, res, next) => {
  try {
    const user = await internalService.getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Người dùng không tồn tại' });
    }
    return res.status(200).json({ success: true, data: user });
  } catch (error) {
    return next(error);
  }
};

const getUsersBatch = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const users = await internalService.getUsersByIds(ids);
    return res.status(200).json({ success: true, data: users });
  } catch (error) {
    return next(error);
  }
};

const getUserAddressById = async (req, res, next) => {
  try {
    const address = await internalService.getUserAddressById(req.params.id, req.params.addressId);
    if (!address) {
      return res.status(404).json({ success: false, message: 'Địa chỉ không tồn tại' });
    }
    return res.status(200).json({ success: true, data: address });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  async getUserStats(_req, res) {
    res.json({ success: true, data: await internalService.getUserStats() });
  },
  verifyToken,
  getUserById,
  getUsersBatch,
  getUserAddressById,
};
