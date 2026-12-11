const newsletterService = require('./newsletter.service');

const subscribe = async (req, res, next) => {
  try {
    const result = await newsletterService.subscribe(req.body.email);
    res.status(result.created ? 201 : 200).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (err) {
    next(err);
  }
};

const unsubscribe = async (req, res, next) => {
  try {
    const result = await newsletterService.unsubscribe(req.query.token);
    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        email: result.email,
        isActive: result.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
};

const getSubscribers = async (req, res, next) => {
  try {
    const subscribers = await newsletterService.getActiveSubscribers();
    res.status(200).json({
      success: true,
      data: subscribers,
    });
  } catch (err) {
    next(err);
  }
};

const sendNewsletter = async (req, res, next) => {
  try {
    const summary = await newsletterService.sendNewsletter(req.body);
    const { deliveryStatus, successCount, total, failedCount } = summary;
    const failed = deliveryStatus === 'failed';
    const messages = {
      sent: `Nhà cung cấp đã nhận yêu cầu gửi tới ${total} người nhận.`,
      partial: `Nhà cung cấp đã nhận ${successCount}/${total} yêu cầu gửi, ${failedCount} yêu cầu thất bại.`,
      failed: `Không xác nhận được yêu cầu gửi nào trong ${total} người nhận.`,
    };
    res.status(failed ? 502 : 200).json({
      success: !failed,
      message: messages[deliveryStatus],
      ...(failed && { code: 'NEWSLETTER_SEND_FAILED' }),
      data: summary,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  subscribe,
  unsubscribe,
  getSubscribers,
  sendNewsletter,
};
