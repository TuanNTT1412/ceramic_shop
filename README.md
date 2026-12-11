# Ceramic Shop — Microservices Platform (Hữu Nhật Ceramics)

Monorepo gồm **Frontend (`frontend/`)**, **API Gateway (`api-gateway/`)** và **9 microservice đã triển khai trong mã nguồn (`services/`)** tách từ `ceramic_shop_server`. Sơ đồ bên dưới gồm cả các service theo quy hoạch.

## Cấu trúc thư mục & Quy hoạch cổng

```text
ceramic_shop/
├── frontend/                     # React + Vite (port 5173) -> gọi API Gateway (:5000)
├── api-gateway/                  # Edge Reverse Proxy + Auth tập trung (port 5000) — ĐÃ TRIỂN KHAI
├── services/                     # 10 Domain Microservices
│   ├── identity-service/         # 1. Identity (port 5001, identity_db) — ĐÃ TRIỂN KHAI
│   ├── catalog-service/          # 2. Catalog (port 5002, catalog_db) — ĐÃ TRIỂN KHAI
│   ├── return-service/           # 3. Return (port 5003, return_db) — ĐÃ TRIỂN KHAI
│   ├── ceramic-assistant/        # 4. Ceramic Assistant (port 8019, Neo4j)
│   ├── policy-service/           # 5. Policy (port 5005, policy_db) — ĐÃ TRIỂN KHAI
│   ├── order-service/            # 6. Order (port 5006, order_db) — ĐÃ TRIỂN KHAI
│   ├── cart-service/             # 7. Cart (port 5007, cart_db) — ĐÃ TRIỂN KHAI
│   ├── payment-service/          # 8. Payment (port 5008, payment_db) — ĐÃ TRIỂN KHAI
│   ├── review-service/           # 9. Review (port 5009, review_db) — ĐÃ TRIỂN KHAI
│   └── marketing-service/        # 10. Marketing (port 5011, marketing_db) — ĐÃ TRIỂN KHAI
└── infra/postgres/init-dbs.sql   # Script tạo các database PostgreSQL riêng
```

> **AI Return Server (Module 4 Python, cổng `8000`)**: chạy như một service độc lập (Python/CV/GPU), không gộp vào `return-service`. Kết nối 2 chiều qua `AI_CAPTURE_BASE_URL` (tạo mã QR chụp ảnh) và webhook `POST /api/returns/:id/ai-inspection` (xác thực qua header `X-Ai-Service-Key`).

## Quy ước nhánh Git
* `main`: nhánh gốc.
* `hung`: nhánh phát triển chính của Hùng (`api-gateway`, `identity-service`, `return-service`, `payment-service`).

## Chạy cục bộ (Local Dev)

### Khởi động cả hệ thống trên Windows

Chuẩn bị `.env` cho Gateway và 9 microservice. Chạy `npm ci` trong từng thành phần và `npm run prisma:generate` trong service nếu chưa có Prisma Client. Dùng Node.js tương thích với Vite, từ 20.19 trong nhánh 20.x hoặc từ 22.12.

Từ thư mục gốc, chạy trong PowerShell:

```powershell
# Khởi động
.\scripts\start-all.ps1

# Khi kiểm thử xong
.\scripts\stop-all.ps1
```

`start-all.ps1` mở một cửa sổ PowerShell có tiêu đề riêng cho mỗi thành phần, kiểm tra cổng và chờ HTTP health trước khi báo sẵn sàng. Địa chỉ mặc định là Frontend `http://127.0.0.1:5173` và Gateway `http://127.0.0.1:5000`. Nếu đổi cổng Gateway, cập nhật cả proxy `/api` trong `frontend/vite.config.js`. `stop-all.ps1` chỉ dừng cây tiến trình do script khởi động trong checkout hiện tại.

Script dùng `npm start` cho Backend và `npm run dev` cho Frontend, không chạy migration, seed hoặc reset. Khi dùng lệnh khởi động bình thường, Catalog chạy đồng bộ tồn kho và Order chạy thử lại xác nhận giỏ hàng. Order chỉ chạy worker hết hạn VNPay khi `VNPAY_EXPIRY_WORKER_ENABLED=true`. Dùng cấu hình database và tích hợp dành cho kiểm thử thủ công, vì worker và thao tác trên giao diện có thể ghi dữ liệu.

### Khởi tạo database theo service

Tạo một database PostgreSQL rỗng cho mỗi service. `infra/postgres/init-dbs.sql` là danh sách tạo database cho môi trường local. Với Neon Project mới, tạo các database riêng theo bảng và dùng đường dẫn kết nối trực tiếp đến đúng database khi chạy migration.

| Service trong `services/` | Database | Cổng mặc định |
| --- | --- | --- |
| `identity-service` | `identity_db` | 5001 |
| `catalog-service` | `catalog_db` | 5002 |
| `return-service` | `return_db` | 5003 |
| `policy-service` | `policy_db` | 5005 |
| `order-service` | `order_db` | 5006 |
| `cart-service` | `cart_db` | 5007 |
| `payment-service` | `payment_db` | 5008 |
| `review-service` | `review_db` | 5009 |
| `marketing-service` | `marketing_db` | 5011 |

Trong thư mục của từng service, sao chép `.env.example` thành `.env`. Điền `DATABASE_URL` của riêng service, các URL phụ thuộc và cùng một `INTERNAL_SERVICE_KEY` với Gateway. Sau đó chạy các lệnh sau.

```bash
npm ci
npx prisma migrate deploy
npm run dev
```

`npm run prisma:deploy` gọi cùng lệnh migration. Lệnh này áp dụng các tệp SQL đã lưu trong repo, gồm các `CHECK`, chỉ mục có điều kiện, sequence và hàm Outbox của từng service. Với database đã tạo bằng `db push`, cần đối chiếu schema và SQL tùy chỉnh rồi lập baseline riêng trước khi áp dụng lịch sử migration. Hướng dẫn trên dành cho database rỗng.

Policy có lệnh `npm run seed` tùy chọn cho môi trường cần chính sách mẫu. Nếu chuẩn bị nạp dữ liệu từ monolith, bỏ qua seed để giữ ID, nội dung nháp và bản công bố từ nguồn.

### Chạy Gateway và Frontend

Identity gửi email xác thực tài khoản, đặt lại mật khẩu và xác nhận đổi mật khẩu trực tiếp qua Resend. Cấu hình `RESEND_API_KEY`, `EMAIL_FROM` và `FRONTEND_URL` trong `services/identity-service/.env`.

1. **API Gateway (`:5000`)**
   ```bash
   cd api-gateway
   cp .env.example .env
   npm install
   npm run dev
   ```
2. **Frontend (`:5173`)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Chạy kiểm thử (Tests)
* **Smoke tests (không cần DB)**. Chạy `npm test` tại `api-gateway/` và từng service trong bảng.
* **Integration tests (PostgreSQL)**. Identity, Payment, Return và Policy có `npm run test:integration`. Chỉ cấu hình database kiểm thử cô lập đã áp dụng migration. Policy yêu cầu `TEST_DATABASE_URL` riêng.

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
| `catalog-service` (`:5002`) | `POST /internal/products/batch` | Marketing gửi tối đa 100 `productIds` mỗi lượt với `newsletter: true` để xác minh sản phẩm đang bán, được tạo trong tháng theo giờ Việt Nam và có biến thể còn hàng với giá dương |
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
