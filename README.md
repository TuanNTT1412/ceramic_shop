# Ceramic Shop — Microservices Platform (Hữu Nhật Ceramics)

Monorepo kiến trúc Microservice (10 services + API Gateway) tách từ `ceramic_shop_server`.

## Quy hoạch 10 Services & Cổng mặc định

| # | Service | Thư mục | Port mặc định | Database riêng |
| :---: | :--- | :--- | :---: | :--- |
| 0 | **API Gateway** | `services/api-gateway` | `5000` | — |
| 1 | **Identity Service** *(đã triển khai)* | `services/identity-service` | `5001` | `identity_db` |
| 2 | **Catalog Service** | `services/catalog-service` | `5002` | `catalog_db` |
| 3 | **Return Service** | `services/return-service` | `5003` | `return_db` |
| 4 | **Ceramic Assistant** | `services/ceramic-assistant` | `8019` | Neo4j |
| 5 | **Policy Service** | `services/policy-service` | `5005` | `policy_db` |
| 6 | **Order Service** | `services/order-service` | `5006` | `order_db` |
| 7 | **Cart Service** | `services/cart-service` | `5007` | `cart_db` |
| 8 | **Payment Service** | `services/payment-service` | `5008` | `payment_db` |
| 9 | **Review Service** | `services/review-service` | `5009` | `review_db` |
| 10 | **Notification Service** | `services/notification-service` | `5010` | `notification_db` |

## Quy ước nhánh Git
* `main`: nhánh ổn định.
* `hung`: nhánh phát triển chính của Hùng (`identity-service`, `return-service`, `payment-service`, `api-gateway`).

## Chạy nhanh `identity-service` cục bộ
```bash
cd services/identity-service
cp .env.example .env
npm install
npx prisma db push
npm run dev
```
