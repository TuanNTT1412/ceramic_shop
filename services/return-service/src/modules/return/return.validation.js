const { z } = require('zod');
const { ReturnReason } = require('@prisma/client');

const initiateReturnSchema = z.object({
  orderId: z.string().uuid('ID đơn hàng không hợp lệ'),
  orderDetailId: z.string().uuid('ID chi tiết đơn hàng không hợp lệ'),
  reason: z.nativeEnum(ReturnReason, {
    required_error: 'Vui lòng chọn lý do trả hàng',
    invalid_type_error: 'Lý do trả hàng không hợp lệ',
  }),
  customerNote: z.string().optional().nullable(),
  productCode: z.string().optional().nullable(),
});

const submitAiInspectionSchema = z.object({
  captureSessionId: z.string().optional().nullable(),
  capturedImages: z
    .object({
      truoc: z.string().optional().nullable(),
      sau: z.string().optional().nullable(),
      trai: z.string().optional().nullable(),
      phai: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  aiDetectedDamage: z.boolean().default(false),
  aiDamageScore: z
    .number()
    .min(0, 'Điểm thiệt hại phải từ 0.0 đến 1.0')
    .max(1, 'Điểm thiệt hại phải từ 0.0 đến 1.0')
    .default(0.0),
  aiDefectType: z.string().optional().nullable(),
  customerAgreedWithAi: z.boolean({
    required_error: 'Khách hàng phải xác nhận đồng ý hoặc không đồng ý với mức AI ước lượng',
  }),
  customerRejectReason: z.string().optional().nullable(),
  defectDetails: z.any().optional().nullable(),
  resultImages: z.any().optional().nullable(),
});

const approveReturnSchema = z.object({
  refundAmount: z
    .number({ invalid_type_error: 'Số tiền hoàn phải là số' })
    .finite('Số tiền hoàn không hợp lệ')
    .min(0, 'Số tiền hoàn không được âm')
    .optional()
    .nullable(),
  adminNote: z.string().optional().nullable(),
});

const rejectReturnSchema = z.object({
  adminNote: z.string().optional().nullable(),
});

module.exports = {
  initiateReturnSchema,
  submitAiInspectionSchema,
  approveReturnSchema,
  rejectReturnSchema,
};
