const returnService = require('./return.service');

const getAllReturns = async (req, res) => {
  const list = await returnService.getAllReturns(req.query);
  res.status(200).json({ success: true, data: list });
};

const getReturnDetail = async (req, res) => {
  const detail = await returnService.getReturnDetail(req.params.id);
  res.status(200).json({ success: true, data: detail });
};

const approveReturn = async (req, res) => {
  const staffId = req.user?.userId || req.user?.id || 'STAFF_DIRECT';
  const result = await returnService.approveReturn(req.params.id, staffId, req.body);
  res.status(200).json({ success: true, message: result.message, data: result });
};

const rejectReturn = async (req, res) => {
  const staffId = req.user?.userId || req.user?.id || 'STAFF_DIRECT';
  const result = await returnService.rejectReturn(req.params.id, staffId, req.body);
  res.status(200).json({ success: true, message: result.message, data: result });
};

const getEligibleItems = async (req, res) => {
  const customerId = req.user.userId || req.user.id;
  const items = await returnService.getEligibleItemsForReturn(customerId);
  res.status(200).json({ success: true, data: items });
};

const initiateReturn = async (req, res) => {
  const customerId = req.user?.userId || req.user?.id || req.body?.customerId || null;
  const result = await returnService.initiateReturn(customerId, req.body);
  res.status(201).json({ success: true, message: result.message, data: result });
};

const submitAiInspection = async (req, res) => {
  const customerId = req.user?.userId || req.user?.id || req.body?.customerId || null;
  const result = await returnService.submitAiInspection(customerId, req.params.id, req.body);
  res.status(200).json({ success: true, message: result.message, data: result.updatedReturnRequest });
};

const getMyReturns = async (req, res) => {
  const customerId = req.user.userId || req.user.id;
  const list = await returnService.getMyReturns(customerId);
  res.status(200).json({ success: true, data: list });
};

const getMyReturnDetail = async (req, res) => {
  const customerId = req.user.userId || req.user.id;
  const detail = await returnService.getMyReturnDetail(customerId, req.params.id);
  res.status(200).json({ success: true, data: detail });
};

const lookupOrderByCode = async (req, res) => {
  const order = await returnService.lookupOrderByCode(req.params.orderCode);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
  }
  return res.status(200).json({ success: true, data: order });
};

module.exports = {
  lookupOrderByCode,
  getAllReturns,
  getReturnDetail,
  approveReturn,
  rejectReturn,
  getEligibleItems,
  initiateReturn,
  submitAiInspection,
  getMyReturns,
  getMyReturnDetail,
};
