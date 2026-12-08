# Ceramic Shop — Microservices Platform (Hữu Nhật Ceramics)

Monorepo gồm **Frontend (`frontend/`)**, **API Gateway (`api-gateway/`)** và **10 Domain Microservices (`services/`)** tách từ `ceramic_shop_server` (chạy trực tiếp bằng Node.js/Python local, chưa dùng Docker).

## Cấu trúc thư mục & Quy hoạch cổng

```text
ceramic_shop/
├── frontend/                     # React + Vite (port 5173) -> gọi API Gateway (:5000)
├── api-gateway/                  # Edge Reverse Proxy + Auth tập trung (port 5000) — ĐÃ TRIỂN KHAI
├── services/                     # 10 Domain Microservices
│   ├── identity-service/         # 1. Identity (port 5001, identity_db) — ĐÃ TRIỂN KHAI
│   ├── catalog-service/          # 2. Catalog (port 5002, catalog_db)
│   ├── return-service/           # 3. Return (port 5003, return_db) — ĐÃ TRIỂN KHAI
│   ├── ceramic-assistant/        # 4. Ceramic Assistant (port 8019, Neo4j)
│   ├── policy-service/           # 5. Policy (port 5005, policy_db) — ĐÃ TRIỂN KHAI
│   ├── order-service/            # 6. Order (port 5006, order_db)
│   ├── cart-service/             # 7. Cart (port 5007, cart_db)
│   ├── payment-service/          # 8. Payment (port 5008, payment_db) — ĐÃ TRIỂN KHAI
│   ├── review-service/           # 9. Review (port 5009, review_db)
│   └── notification-service/     # 10. Notification (port 5010, notification_db)
└── infra/postgres/init-dbs.sql   # Script tạo các database PostgreSQL riêng
```

> **AI Return Server (Module 4 Python, cổng `8000`)**: chạy như một service độc lập (Python/CV/GPU), không gộp vào `return-service`. Kết nối 2 chiều qua `AI_CAPTURE_BASE_URL` (tạo mã QR chụp ảnh) và webhook `POST /api/returns/:id/ai-inspection` (xác thực qua header `X-Ai-Service-Key`).

## Quy ước nhánh Git
* `main`: nhánh gốc.
* `hung`: nhánh phát triển chính của Hùng (`api-gateway`, `identity-service`, `return-service`, `payment-service`).

## Chạy cục bộ (Local Dev)

Tạo trước các database bằng `infra/postgres/init-dbs.sql`, sau đó cấu hình `.env` từ `.env.example` (đồng bộ cùng một `INTERNAL_SERVICE_KEY` giữa Gateway và toàn bộ services):

1. **Identity Service (`:5001`, `identity_db`):**
   ```bash
   cd services/identity-service
   cp .env.example .env
   npm install
   npx prisma db push
   npm run dev
   ```
2. **Payment Service (`:5008`, `payment_db`):**
   ```bash
   cd services/payment-service
   cp .env.example .env
   npm install
   npx prisma db push
   npm run dev
   ```
3. **Return Service (`:5003`, `return_db`):**
   ```bash
   cd services/return-service
   cp .env.example .env
   npm install
   npx prisma db push
   npm run dev
   ```
4. **Policy Service (`:5005`, `policy_db`):**
   ```bash
   cd services/policy-service
   cp .env.example .env
   npm install
   npx prisma migrate deploy
   npm run seed
   npm run dev
   ```
5. **API Gateway (`:5000`):**
   ```bash
   cd api-gateway
   cp .env.example .env
   npm install
   npm run dev
   ```
6. **Frontend (`:5173`):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Chạy kiểm thử (Tests)
* **Smoke tests (không cần DB)**: chạy `npm test` tại `api-gateway/`, `services/identity-service/`, `services/payment-service/`, `services/return-service/`, `services/policy-service/`.
* **Integration tests (PostgreSQL thật)**: chạy `npm run test:integration` tại `services/identity-service/`, `services/payment-service/`, `services/return-service/`, `services/policy-service/`.

---

## Internal API Contracts (Service-to-Service)

Tất cả các endpoint `/internal/*` bắt buộc truyền header `X-Internal-Service-Key` khớp biến môi trường `INTERNAL_SERVICE_KEY` và trả JSON chuẩn `{ success: true, data: ... }`.

### 1. Các Internal API đã mở sẵn

| Service | Endpoint | Mục đích |
| :--- | :--- | :--- |
| `identity-service` (`:5001`) | `POST /internal/auth/verify` | Xác thực JWT & `sessionVersion` tập trung (Gateway / các service gọi) |
| `identity-service` (`:5001`) | `GET /internal/users/:id` | Lấy thông tin public của 1 user (`id`, `name`, `email`, `role`, ...) |
| `identity-service` (`:5001`) | `POST /internal/users/batch` | Lấy danh sách user theo mảng `ids` (tối đa 200) |
| `identity-service` (`:5001`) | `GET /internal/users/:id/addresses/:addressId` | Đọc chi tiết địa chỉ giao hàng của user |
| `payment-service` (`:5008`) | `GET /internal/payments/orders/:orderId` | Lấy danh sách giao dịch VNPay của đơn hàng (phục vụ kiểm tra trước khi hủy đơn hết hạn) |
| `return-service` (`:5003`) | `GET /internal/returns/by-order/:orderId` | Lấy các phiếu đổi trả (kèm `aiInspection`, `refund`) theo `orderId` |

### 2. Các Internal API yêu cầu `order-service` (`:5006`) cung cấp

Để ghép End-to-End với `payment-service` và `return-service`, `order-service` cần cài đặt 5 endpoint sau:

| Bên gọi | Endpoint phía `order-service` | Mục đích & Quy ước phản hồi |
| :--- | :--- | :--- |
| `payment-service` | `GET /internal/orders/:orderId/payment-context` | Trả về `{ id, customerId, totalAmount, paymentMethod, orderStatus, paymentStatus, paymentExpiresAt, paidAt }`; trả `404` nếu không tồn tại. |
| `payment-service` | `PATCH /internal/orders/:orderId/payment-status` | Idempotent cập nhật `PAID`. Body: `{ paymentStatus: 'PAID', paidAt, transactionReference, attemptCreatedAt, attemptExpiresAt }`. Tự kiểm tra `VNPAY` + `PENDING` + `withinWindow` theo `paidAt`: trả `200` nếu cập nhật thành công hoặc đã `PAID`, trả `409` nếu đơn đã hủy/quá hạn (để `payment-service` đánh dấu `requiresReview` và không yêu cầu VNPay retry), trả `5xx` khi lỗi hệ thống. |
| `return-service` | `GET /internal/orders/eligible-for-return?customerId=...&windowDays=...` | Trả về mảng các đơn `COMPLETED` trong `windowDays` kèm `orderDetails` (gồm `id`, `productName`, `classification`, `unitPrice`, `quantity`, `subTotal`, `isReturnable`, `aiProductCode`, `image`). |
| `return-service` | `GET /internal/orders/details/:orderDetailId/return-context?customerId=...` | Kiểm tra quyền sở hữu, `COMPLETED`, hạn đổi trả, `isReturnable === true` và trả snapshot đầy đủ để `return-service` khởi tạo phiếu `ReturnRequest`. |
| `return-service` | `GET /internal/orders/by-code/:orderCode` | Tra cứu thông tin đơn hàng theo `orderCode` (phục vụ `GET /api/returns/order-lookup/:orderCode`). |
