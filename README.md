# Ceramic Shop — Microservices Platform (Hữu Nhật Ceramics)

Monorepo gồm **Frontend (`frontend/`)**, **API Gateway (`api-gateway/`)** và **10 Domain Microservices (`services/`)** tách từ `ceramic_shop_server` (chạy trực tiếp bằng Node.js/Python local, chưa dùng Docker).

## Cấu trúc thư mục & Quy hoạch cổng

```text
ceramic_shop/
├── frontend/                     # React + Vite (port 5173) -> gọi API Gateway (:5000)
├── api-gateway/                  # Edge Reverse Proxy + Auth tập trung (port 5000)
├── services/                     # 10 Domain Microservices
│   ├── identity-service/         # 1. Identity (port 5001, identity_db) — ĐÃ TRIỂN KHAI
│   ├── catalog-service/          # 2. Catalog (port 5002, catalog_db)
│   ├── return-service/           # 3. Return (port 5003, return_db)
│   ├── ceramic-assistant/        # 4. Ceramic Assistant (port 8019, Neo4j)
│   ├── policy-service/           # 5. Policy (port 5005, policy_db)
│   ├── order-service/            # 6. Order (port 5006, order_db)
│   ├── cart-service/             # 7. Cart (port 5007, cart_db)
│   ├── payment-service/          # 8. Payment (port 5008, payment_db)
│   ├── review-service/           # 9. Review (port 5009, review_db)
│   └── notification-service/     # 10. Notification (port 5010, notification_db)
└── infra/postgres/init-dbs.sql   # Script tạo các database PostgreSQL riêng
```

## Quy ước nhánh Git
* `main`: nhánh gốc.
* `hung`: nhánh phát triển chính của Hùng (`api-gateway`, `identity-service`, `return-service`, `payment-service`).

## Chạy cục bộ (Local Dev)
1. **Identity Service (`:5001`):**
   ```bash
   cd services/identity-service
   cp .env.example .env
   npm install
   npx prisma db push
   npm run dev
   ```
2. **API Gateway (`:5000`):**
   ```bash
   cd api-gateway
   cp .env.example .env
   npm install
   npm run dev
   ```
3. **Frontend (`:5173`):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
