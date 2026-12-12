# Ceramic Shop — Microservices Platform (Hữu Nhật Ceramics)

Monorepo gồm **Frontend (`frontend/`)**, **API Gateway (`api-gateway/`)** và **10 microservice (`services/`)** tách từ `ceramic_shop_server`.

## Cấu trúc thư mục & Quy hoạch cổng

```text
ceramic_shop/
├── frontend/                     # React + Vite (port 5173) -> gọi API Gateway (:5000)
├── api-gateway/                  # Edge Reverse Proxy + Auth tập trung (port 5000) — ĐÃ TRIỂN KHAI
├── services/                     # 10 Domain Microservices
│   ├── identity-service/         # 1. Identity (port 5001, identity_db) — ĐÃ TRIỂN KHAI
│   ├── catalog-service/          # 2. Catalog (port 5002, catalog_db) — ĐÃ TRIỂN KHAI
│   ├── return-service/           # 3. Return (port 5003, return_db) — ĐÃ TRIỂN KHAI
│   ├── ceramic-assistant-service/ # 4. Ceramic Assistant (port 5010, ceramic_assistant_db)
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

Chuẩn bị `.env` cho Gateway và 10 microservice. Chạy `npm ci` trong từng thành phần và `npm run prisma:generate` trong service nếu chưa có Prisma Client. Dùng Node.js tương thích với Vite, từ 20.19 trong nhánh 20.x hoặc từ 22.12.

Gateway dùng `CERAMIC_ASSISTANT_SERVICE_URL` trỏ tới Ceramic Assistant ở cổng `5010`. Cấu hình `CHATBOT_SERVICE_URL` và `CHATBOT_INTERNAL_SECRET` trong `services/ceramic-assistant-service/.env` để kết nối với FastAPI ở cổng `8019`. Khởi động FastAPI riêng từ repository `ceramic_shop_chatbot`.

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
| `ceramic-assistant-service` | `ceramic_assistant_db` | 5010 |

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

### Đồng bộ Product KG và Policy Vector Index qua RabbitMQ

Catalog và Policy ghi Outbox trong cùng giao dịch với dữ liệu nghiệp vụ. Mỗi service có publisher chạy riêng bằng `npm run projection:publish` từ thư mục service, dùng `DATABASE_URL` của mình và `PROJECTION_RABBITMQ_URL`. Cần giữ thư mục `infra/` khi triển khai publisher. `start-all.ps1` khởi động HTTP như trước. Sự kiện `INVENTORY_SYNC_REQUESTED` vẫn thuộc worker khởi tạo tồn hiện có.

Thứ tự chạy local với dữ liệu thử nghiệm cô lập:

1. Chuẩn bị RabbitMQ 4.x, vhost riêng và Neo4j thử nghiệm có Domain KG, embedding release và vector index tương ứng. Chạy `npm ci` và `npm run prisma:deploy` trong Catalog và Policy với database thử nghiệm tương ứng. Migration bổ sung `publishedAt`, giữ nguyên lịch sử Outbox.
2. Cấu hình `PROJECTION_RABBITMQ_URL` cùng vhost trong Catalog, Policy và chatbot. Khởi động HTTP Catalog và Policy, sau đó chạy hai consumer theo README của `ceramic_shop_chatbot` để khai báo topology và kiểm tra Neo4j. Khởi động hai publisher sau cùng.
3. Xác nhận URL, quyền vhost, đúng mỗi database và checkpoint trước khi đưa lên môi trường phục vụ. Publisher chỉ chọn các sự kiện projection có `status = PENDING` và `publishedAt IS NULL`. `publishedAt` nghĩa là broker đã xác nhận nhận message được định tuyến. `PROCESSED` giữ nghĩa lịch sử.

Trước khi bật trên hệ thống thật, xuất bản kiểm kê chỉ đọc gồm `id`, `aggregateType`, `aggregateId`, `aggregateVersion`, `eventType`, `status` và `publishedAt` từ Outbox Catalog/Policy. Đối chiếu version lớn nhất của từng aggregate với checkpoint Aura (`CPKGSync` có `aggregateId` ở Product KG và `VectorState` có key `policy/<id>` ở Policy). Kiểm tra mỗi sequence nguồn cấp được version lớn hơn lịch sử thuộc nguồn đó. Không phát lại hàng loạt `PROCESSED` và không reset checkpoint. Đối soát riêng các bản ghi `PROCESSING`, `DEAD`, trường hợp checkpoint vượt version nguồn hoặc thấp hơn lịch sử được đánh dấu đã áp dụng. Xác minh snapshot và projection của các aggregate chênh lệch trước khi quyết định phát lại có chọn lọc.

Queue `ceramic.projection.product-kg.v1` và `ceramic.projection.policy-vector.v1` có retry queue và DLQ riêng. Khi xử lý DLQ, giữ nguyên body, `eventId` và version để đối soát với Outbox và checkpoint. Sửa nguyên nhân, xác minh snapshot, rồi phát lại message đã chọn vào queue nguồn với publish confirm và bỏ header `projection-retry` cũ. Chỉ xác nhận/xóa bản DLQ sau khi message phát lại được broker xác nhận và định tuyến. Tạm dừng publisher trước nếu cần chặn phát thêm, sau đó dừng consumer. Giữ lại queue và dấu `publishedAt` để tiếp tục từ trạng thái hiện có.

API projection đọc snapshot và version trong cùng giao dịch `RepeatableRead`. Catalog cung cấp `GET /internal/chat/catalog-snapshot/:kind/:id` với `kind` là `product`, `category` hoặc `attribute-value`. Policy tái sử dụng `GET /internal/chat/policies/:id`. Hai endpoint yêu cầu `X-Internal-Service-Key`.

## Internal API Contracts (Service-to-Service)

Các Internal API dưới đây nhận HTTP trực tiếp giữa các service. Bên gọi truyền `X-Internal-Service-Key` khớp với `INTERNAL_SERVICE_KEY`. Phản hồi thành công thường có dạng `{ success: true, data: ... }`.

### 1. Các Internal API của Identity, Catalog, Cart, Payment, Return và Review

| Service | Endpoint | Mục đích |
| :--- | :--- | :--- |
| `identity-service` (`:5001`) | `POST /internal/auth/verify` | Xác thực JWT & `sessionVersion` tập trung (Gateway / các service gọi) |
| `identity-service` (`:5001`) | `GET /internal/users/stats` | Cung cấp thống kê tài khoản cho Dashboard của Order |
| `identity-service` (`:5001`) | `GET /internal/users/:id` | Lấy thông tin public của 1 user (`id`, `name`, `email`, `role`, ...) |
| `identity-service` (`:5001`) | `POST /internal/users/batch` | Lấy danh sách user theo mảng `ids` (tối đa 200) |
| `identity-service` (`:5001`) | `GET /internal/users/:id/addresses/:addressId` | Đọc chi tiết địa chỉ giao hàng của user |
| `catalog-service` (`:5002`) | `POST /internal/variants/lookup` | Đọc dữ liệu biến thể theo lô tối đa 100 ID |
| `catalog-service` (`:5002`) | `GET /internal/chat/catalog-snapshot` | Cung cấp một snapshot Catalog gồm dữ liệu sản phẩm, thuộc tính, ánh xạ Domain KG, giá và ảnh cho chatbot |
| `catalog-service` (`:5002`) | `POST /internal/products/batch` | Marketing gửi tối đa 100 `productIds` mỗi lượt với `newsletter: true` để xác minh sản phẩm đang bán, được tạo trong tháng theo giờ Việt Nam và có biến thể còn hàng với giá dương |
| `catalog-service` (`:5002`) | `GET /internal/stats` | Cung cấp thống kê danh mục, sản phẩm và biến thể cho Dashboard |
| `cart-service` (`:5007`) | `POST /internal/checkout/claims`, `GET /internal/checkout/claims/stale`, `GET /internal/checkout/claims/:id` | Giữ chỗ các mục giỏ hàng, đọc claim và tìm claim cần phục hồi |
| `cart-service` (`:5007`) | `POST /internal/checkout/claims/:id/commit`, `POST /internal/checkout/claims/:id/release` | Hoàn tất hoặc giải phóng claim theo kết quả checkout |
| `payment-service` (`:5008`) | `GET /internal/payments/orders/:orderId` | Lấy danh sách giao dịch VNPay của đơn hàng (phục vụ kiểm tra trước khi hủy đơn hết hạn) |
| `return-service` (`:5003`) | `GET /internal/returns/by-order/:orderId` | Lấy các phiếu đổi trả (kèm `aiInspection`, `refund`) theo `orderId` |
| `return-service` (`:5003`) | `GET /internal/returns/stats` | Cung cấp thống kê đổi trả và hoàn tiền cho Dashboard |
| `policy-service` (`:5005`) | `GET /internal/chat/policies`, `GET /internal/chat/policies/:id` | Đọc nội dung công bố và ID chính sách. Endpoint theo ID cung cấp cả version nguồn để đối chiếu Policy Vector Index |
| `review-service` (`:5009`) | `POST /internal/reviews/users/batch-count`, `POST /internal/reviews/by-order-details` | Đếm đánh giá theo người dùng và tra đánh giá theo chi tiết đơn hàng |
| `review-service` (`:5009`) | `GET /internal/reviews/products/:productId/stats`, `GET /internal/reviews/stats` | Cung cấp thống kê đánh giá theo sản phẩm và cho Dashboard |

### 2. Các Internal API đã triển khai ở `order-service` (`:5006`)

| Bên gọi | Endpoint phía `order-service` | Mục đích & Quy ước phản hồi |
| :--- | :--- | :--- |
| `payment-service` | `GET /internal/orders/:orderId/payment-context` | Trả về `{ id, customerId, totalAmount, paymentMethod, orderStatus, paymentStatus, paymentExpiresAt, paidAt }`; trả `404` nếu không tồn tại. |
| `payment-service` | `PATCH /internal/orders/:orderId/payment-status` | Idempotent cập nhật `PAID`. Body: `{ paymentStatus: 'PAID', paidAt, transactionReference, attemptCreatedAt, attemptExpiresAt }`. Tự kiểm tra `VNPAY` + `PENDING` + `withinWindow` theo `paidAt`: trả `200` nếu cập nhật thành công hoặc đã `PAID`, trả `409` nếu đơn đã hủy/quá hạn (để `payment-service` đánh dấu `requiresReview` và không yêu cầu VNPay retry), trả `5xx` khi lỗi hệ thống. |
| `return-service` | `GET /internal/orders/eligible-for-return?customerId=...&windowDays=...` | Trả về mảng các đơn `COMPLETED` trong `windowDays` kèm `orderDetails` (gồm `id`, `productName`, `classification`, `unitPrice`, `quantity`, `subTotal`, `isReturnable`, `aiProductCode`, `image`). |
| `return-service` | `GET /internal/orders/details/:orderDetailId/return-context?customerId=...` | Kiểm tra quyền sở hữu, `COMPLETED`, hạn đổi trả, `isReturnable === true` và trả snapshot đầy đủ để `return-service` khởi tạo phiếu `ReturnRequest`. |
| `return-service` | `GET /internal/orders/by-code/:orderCode` | Tra cứu thông tin đơn hàng theo `orderCode` (phục vụ `GET /api/returns/order-lookup/:orderCode`). |
| Catalog, Cart | `POST /internal/inventory/lookup` | Đọc tồn kho hiện tại theo lô tối đa 100 ID biến thể. |
| Catalog | `PUT /internal/inventory/:variantId` | Khởi tạo tồn kho cho biến thể. Gửi lại cùng ID giữ nguyên dòng tồn kho đã có. |
| Catalog | `GET /internal/products/:id/sold` | Đọc số lượng đã bán theo sản phẩm. |
| Cart | `GET /internal/orders/checkout-claims/:claimId/outcome` | Xác định kết quả tạo đơn trước khi giải phóng claim. |
| Identity | `POST /internal/orders/users/batch-summary` | Thống kê đơn hàng, chi tiêu và đơn gần nhất theo lô người dùng. |
| Review | `GET /internal/orders/details/:id/review-context` | Đọc ngữ cảnh chi tiết đơn hàng để kiểm tra quyền đánh giá. |
| Tương thích | `GET /internal/orders/:id`, `POST /internal/orders/:id/payment-result` | Các route vẫn còn trong mã nguồn. Client Payment hiện dùng `payment-context` và `payment-status`. |
