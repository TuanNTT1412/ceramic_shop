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

Đặt bộ cấu hình được cấp theo cột Windows trong bảng [Tệp cấu hình Backend](#tệp-cấu-hình-backend). Chạy `npm ci` trong từng thành phần và `npm run prisma:generate` trong service nếu chưa có Prisma Client. Dùng Node.js tương thích với Vite, từ 20.19 trong nhánh 20.x hoặc từ 22.12.

Gateway dùng `CERAMIC_ASSISTANT_SERVICE_URL` trỏ tới Ceramic Assistant ở cổng `5010`. Cấu hình `CHATBOT_SERVICE_URL` và `CHATBOT_INTERNAL_SECRET` trong `services/ceramic-assistant-service/.env` để kết nối với FastAPI ở cổng `8019`. Khởi động FastAPI riêng từ repository `ceramic_shop_chatbot`.

Từ thư mục gốc, chạy trong PowerShell:

```powershell
# Khởi động
.\scripts\start-all.ps1

# Khi kiểm thử xong
.\scripts\stop-all.ps1
```

`start-all.ps1` mở một cửa sổ PowerShell có tiêu đề riêng cho mỗi thành phần, kiểm tra cổng và chờ HTTP health trước khi báo sẵn sàng. Địa chỉ mặc định là Frontend `http://127.0.0.1:5173` và Gateway `http://127.0.0.1:5000`. Nếu đổi cổng Gateway, cập nhật cả proxy `/api` trong `frontend/vite.config.js`. `stop-all.ps1` chỉ dừng cây tiến trình do script khởi động trong checkout hiện tại.

Script dùng `npm start` cho Backend và `npm run dev` cho Frontend, không chạy migration, seed hoặc reset. Order chạy thử lại xác nhận giỏ hàng và chỉ chạy worker hết hạn VNPay khi `VNPAY_EXPIRY_WORKER_ENABLED=true`. Để biến thể mới có tồn kho, khởi động riêng consumer Order và publisher Catalog theo [hướng dẫn RabbitMQ](#khởi-tạo-tồn-kho-qua-rabbitmq). Dùng cấu hình database và tích hợp dành cho kiểm thử thủ công, vì worker và thao tác trên giao diện có thể ghi dữ liệu.

### Chạy Docker Compose với dữ liệu thử

Dùng Docker Engine với Linux containers và Docker Compose v2.24.4 trở lên. Với Docker Desktop cài theo người dùng trên Windows, nếu PowerShell chưa tìm thấy `docker`, thêm `$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin` vào PATH của phiên hiện tại. Đặt tệp cấu hình fixture do người quản lý dự án cấp tại `docker/fixture.env` và truyền tệp này vào `docker compose --env-file` như bên dưới. Tệp này cấp cấu hình RabbitMQ, mật khẩu PostgreSQL fixture, khóa nội bộ và hai khóa JWT của fixture. Compose dùng database và volume riêng cho phiên thử. Bốn worker RabbitMQ JavaScript dùng profile `messaging`.

```powershell
if (-not (Test-Path -LiteralPath 'docker/fixture.env' -PathType Leaf)) {
    throw 'Đặt tệp cấu hình fixture được cấp tại docker/fixture.env trước khi chạy Compose.'
}
$dc = @('-p', 'ceramic-fixture', '--env-file', 'docker/fixture.env',
        '-f', 'compose.yaml', '-f', 'compose.fixture.yaml')
docker compose @dc config --quiet
docker compose @dc build
docker compose @dc pull postgres-fixture rabbitmq
docker compose @dc up -d --wait postgres-fixture
```

Migrate riêng từng database trước khi khởi động API. Đoạn lệnh dưới kiểm tra endpoint nội bộ, tên database và phiên PostgreSQL mà Prisma kết nối. Hai lần chạy `20261212000000_projection_publication` trong Catalog và Policy dùng chung tên migration và được ghi trong hai database riêng.

```powershell
$services = 'identity','catalog','return','policy','order','cart','payment','review','ceramic-assistant','marketing'
foreach ($name in $services) {
    $service = "$name-service"
    $database = $name.Replace('-', '_') + '_db'
    docker compose @dc run --rm --no-deps -e "EXPECTED_DB=$database" $service node /app/docker/verify-fixture-db.cjs
    if ($LASTEXITCODE) { throw "Sai database hoặc không kết nối được: $service" }
    docker compose @dc run --rm --no-deps $service ./node_modules/.bin/prisma migrate deploy
    if ($LASTEXITCODE) { throw "Migration thất bại: $service" }
}

docker compose @dc up -d --wait --no-build
docker compose @dc ps
docker compose @dc exec rabbitmq rabbitmq-diagnostics -q ping
docker compose @dc exec frontend nginx -t
# Kiểm tra trang chủ, truy cập trực tiếp route React và truy vấn Catalog qua Nginx.
Invoke-WebRequest http://127.0.0.1:8080/
Invoke-WebRequest http://127.0.0.1:8080/products
Invoke-RestMethod http://127.0.0.1:8080/api/v1/categories
```

Các URL kiểm thử ở trên dùng `WEB_PORT=8080`. Dùng cổng đã cấu hình nếu đặt `WEB_PORT` khác. Nếu chỉ kiểm tra stack cơ sở, chạy `docker compose @dc down` khi xong. Nếu kiểm tra chatbot, giữ stack chạy và thực hiện mục tiếp theo.

Khi chạy Compose chính, dùng bộ cấu hình triển khai do người quản lý dự án cấp. Đặt tệp cấu hình chung tại `docker/compose.env` và dùng `docker compose --env-file docker/compose.env -f compose.yaml <lệnh>`. Đặt các tệp runtime theo bảng **Tệp cấu hình Backend** bên dưới. Compose tự đọc chúng qua `env_file` từ `docker/env/`, hoặc từ thư mục do `CERAMIC_ENV_DIR` trong cấu hình chung chỉ định. Compose cấp các URL nội bộ giữa container. Trước khi áp migration riêng, xác minh database đích từ cấu hình runtime của service tương ứng.

Web mặc định mở ở `127.0.0.1:8080`. Nginx phục vụ bản build và chuyển nguyên đường dẫn `/api/` tới Gateway. `VITE_API_URL` và `VITE_AI_URL` là cấu hình công khai lúc build. Các API và RabbitMQ có healthcheck nội bộ. Overlay `compose.python.yaml` publish riêng các cổng loopback Catalog `5002`, Order `5006`, Policy `5005` và AMQP `5672`. Ceramic Assistant mặc định gọi `host.docker.internal:8019` trên Docker Desktop. Trên Linux, đặt `CHATBOT_SERVICE_URL` trong tệp truyền cho `docker compose --env-file` hoặc môi trường shell thành địa chỉ bridge hoặc URL mạng riêng mà container có thể gọi.

#### Nối chatbot Python trên Windows với stack thử

Trước bước `docker compose @dc up -d --wait --no-build`, thêm overlay bằng `$dc += @('-f', 'compose.python.yaml')`. Nếu stack đã chạy, chạy lại lệnh `up` với overlay. Trong `docker/fixture.env`, đặt `CHATBOT_SERVICE_URL=http://host.docker.internal:18019` và điền `FIXTURE_CHATBOT_INTERNAL_SECRET` bằng một giá trị riêng từ 32 ký tự trở lên. Dùng cùng giá trị cho `CHATBOT_INTERNAL_SECRET` của Python và dùng `FIXTURE_INTERNAL_SERVICE_KEY` làm `INTERNAL_SERVICE_KEY` của Python.

Clone thêm repository `ceramic_shop_chatbot` nhánh `main`. Nếu chưa có môi trường và cache model, dùng Python 3.14 x64 để chuẩn bị từ thư mục chatbot. Script `scripts/setup.ps1` bên chatbot kiểm tra cấu hình Aura, nên với fixture local cài trực tiếp như sau.

```powershell
py -3.14 -m venv .venv-embedding
$python = '.\.venv-embedding\Scripts\python.exe'
& $python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.15.0+cpu
& $python -m pip install -r requirements-embedding.txt
@'
from huggingface_hub import hf_hub_download
from scripts.windows_setup import MODEL_FILES

for name in MODEL_FILES:
    hf_hub_download("Alibaba-NLP/gte-multilingual-base", name,
                    revision="6dde5e2ebcac02a5459a3cf310346901fa1dc8ff", token=False)
'@ | & $python -
```

Dùng một instance Neo4j thử trên loopback với Domain KG từ release đã ghim và vector index được khởi tạo. Xác minh đích DB, Neo4j và vhost RabbitMQ trước khi nạp dữ liệu hoặc chạy worker. Với graph trống, nạp tệp `data/releases/kg-v1-3316b40e76112304ccd0/domain_kg.cypher` của chatbot bằng Cypher Shell trên instance thử, theo `docs/domain-knowledge-graph.md`. Khi stack cơ sở đã chạy và các biến Python bên dưới đã được đặt, chạy `& $python -m pipelines.vector_index.run --output (Join-Path $env:TEMP 'ceramic-fixture-vector-index.json')` để tạo index trên graph thử và ghi báo cáo ngoài repo. Đợi lệnh chạy thành công trước khi bật worker.

Trong **mỗi** cửa sổ PowerShell của chatbot, đặt các biến theo phiên như dưới đây. Nếu dùng tệp cấu hình chatbot thử do người quản lý dự án cấp, đặt tệp tại `ceramic_shop_chatbot/.env`. FastAPI và các consumer Python tự đọc tệp này khi khởi động. Các câu hỏi cần LLM dùng provider, model và credential trong cấu hình thử được cấp.

```powershell
$env:CHATBOT_HOST = '127.0.0.1'
$env:CHATBOT_PORT = '18019'
$env:CATALOG_SERVICE_URL = 'http://127.0.0.1:5002'
$env:ORDER_SERVICE_URL = 'http://127.0.0.1:5006'
$env:POLICY_SERVICE_URL = 'http://127.0.0.1:5005'
$env:NEO4J_TARGET = 'local'
$env:CDKG_NEO4J_URI = 'bolt://127.0.0.1:18687'
$env:CDKG_NEO4J_DATABASE = 'neo4j'
# Dùng cổng Bolt thật của Neo4j thử, đặt CDKG_NEO4J_USERNAME và CDKG_NEO4J_PASSWORD theo instance đó.
# Chỉ đặt CDKG_NEO4J_NO_AUTH=true khi instance thử trên loopback đã tắt xác thực.
# Đặt INTERNAL_SERVICE_KEY, CHATBOT_INTERNAL_SECRET và cấu hình Neo4j thử trong từng phiên.
# Đặt PROJECTION_RABBITMQ_URL theo mẫu amqp://<user>:<password>@127.0.0.1:5672/<vhost> từ cấu hình fixture.
$python = '.\.venv-embedding\Scripts\python.exe'
& $python -m app.api
# Chạy mỗi worker dưới đây ở một cửa sổ riêng với cùng cấu hình thử.
& $python -m pipelines.projection_consumer product-kg
& $python -m pipelines.projection_consumer policy-vector
```

Kiểm tra FastAPI từ container Ceramic Assistant qua endpoint `/internal/health` với header `X-Chatbot-Secret`. PostgreSQL fixture chỉ được migrate, nên lượt chat qua Gateway cần có tài khoản thử đã xác thực trước khi đăng nhập.

Bật consumer Order và hai consumer Python trước khi bật publisher. Trong lệnh kiểm tra queue, thay `ceramic` bằng giá trị `RABBITMQ_VHOST` được cấp nếu khác. Các container JavaScript trong profile `messaging` dùng chung image với API tương ứng.

| Thứ tự | Lệnh Compose |
| --- | --- |
| 1 | `docker compose @dc --profile messaging up -d --no-build order-inventory-consumer` |
| 2 | `docker compose @dc exec rabbitmq rabbitmqctl -q list_queues -p ceramic name consumers`. Đợi mỗi queue chính có consumer gồm `ceramic.order.inventory-init.v1`, `ceramic.projection.product-kg.v1` và `ceramic.projection.policy-vector.v1`. |
| 3 | `docker compose @dc --profile messaging up -d --no-build catalog-inventory-publisher catalog-projection-publisher policy-projection-publisher` |

Dừng FastAPI và hai worker Python bằng Ctrl+C trong các cửa sổ tương ứng. Dùng `docker compose @dc --profile messaging down` để dừng stack thử và giữ image, cache và volume.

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

#### Tệp cấu hình Backend

Nhận bộ tệp của môi trường cần chạy từ người quản lý dự án và đặt theo bảng. Đường dẫn tính từ gốc repo. Khi chạy Windows trực tiếp, `start-all.ps1` và các lệnh `npm` của Backend dùng cột Windows. Khi chạy từng API hoặc migration, mở terminal ở thư mục chứa tệp `.env` của API đó. Với Compose chính, dùng cột Compose hoặc đường dẫn tương ứng dưới `CERAMIC_ENV_DIR`.

| Thành phần | Windows trực tiếp | Compose chính |
| --- | --- | --- |
| Gateway | `api-gateway/.env` | `docker/env/api-gateway.env` |
| Identity | `services/identity-service/.env` | `docker/env/identity-service.env` |
| Catalog | `services/catalog-service/.env` | `docker/env/catalog-service.env` |
| Return | `services/return-service/.env` | `docker/env/return-service.env` |
| Policy | `services/policy-service/.env` | `docker/env/policy-service.env` |
| Order | `services/order-service/.env` | `docker/env/order-service.env` |
| Cart | `services/cart-service/.env` | `docker/env/cart-service.env` |
| Payment | `services/payment-service/.env` | `docker/env/payment-service.env` |
| Review | `services/review-service/.env` | `docker/env/review-service.env` |
| Ceramic Assistant | `services/ceramic-assistant-service/.env` | `docker/env/ceramic-assistant-service.env` |
| Marketing | `services/marketing-service/.env` | `docker/env/marketing-service.env` |

Mỗi API dùng `DATABASE_URL` của mình và cùng một `INTERNAL_SERVICE_KEY` với Gateway. Với database rỗng đã được xác minh, chạy trong thư mục service:

```bash
npm ci
npx prisma migrate deploy
npm run dev
```

`npm run prisma:deploy` gọi cùng lệnh migration. Lệnh này áp dụng các tệp SQL đã lưu trong repo, gồm các `CHECK`, chỉ mục có điều kiện, sequence và hàm Outbox của từng service. Với database đã tạo bằng `db push`, cần đối chiếu schema và SQL tùy chỉnh rồi lập baseline riêng trước khi áp dụng lịch sử migration. Hướng dẫn trên dành cho database rỗng.

Policy có lệnh `npm run seed` tùy chọn cho môi trường cần chính sách mẫu. Nếu chuẩn bị nạp dữ liệu từ monolith, bỏ qua seed để giữ ID, nội dung nháp và bản công bố từ nguồn.

### Chạy Gateway và Frontend

Identity gửi email xác thực tài khoản, đặt lại mật khẩu và xác nhận đổi mật khẩu trực tiếp qua Resend. Cấu hình `RESEND_API_KEY`, `EMAIL_FROM` và `FRONTEND_URL` trong `services/identity-service/.env`.

1. **API Gateway (`:5000`)**. Đặt tệp được cấp tại `api-gateway/.env` trước khi chạy.
   ```bash
   cd api-gateway
   npm install
   npm run dev
   ```
2. **Frontend (`:5173`)**. Nếu được cấp cấu hình Vite riêng, đặt tại `frontend/.env.local` trước khi chạy `npm run dev`. Bản build Docker lấy các biến Vite công khai từ `--env-file` của Compose.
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

Catalog và Policy ghi Outbox trong cùng giao dịch với dữ liệu nghiệp vụ. Mỗi service có publisher chạy riêng bằng `npm run projection:publish` từ thư mục service, dùng `DATABASE_URL` của mình và `PROJECTION_RABBITMQ_URL`. Cần giữ thư mục `infra/` khi triển khai publisher. `start-all.ps1` khởi động HTTP như trước. Sự kiện `INVENTORY_SYNC_REQUESTED` dùng publisher và queue riêng.

Thứ tự chạy local với dữ liệu thử nghiệm cô lập:

1. Chuẩn bị RabbitMQ 4.x, vhost riêng và Neo4j thử nghiệm có Domain KG, embedding release và vector index tương ứng. Chạy `npm ci` và `npm run prisma:deploy` trong Catalog và Policy với database thử nghiệm tương ứng. Migration bổ sung `publishedAt`, giữ nguyên lịch sử Outbox.
2. Cấu hình `PROJECTION_RABBITMQ_URL` cùng vhost trong Catalog, Policy và chatbot. Khởi động HTTP Catalog và Policy, sau đó chạy hai consumer theo README của `ceramic_shop_chatbot` để khai báo topology và kiểm tra Neo4j. Khởi động hai publisher sau cùng.
3. Xác nhận URL, quyền vhost, đúng mỗi database và checkpoint trước khi đưa lên môi trường phục vụ. Publisher chỉ chọn các sự kiện projection có `status = PENDING` và `publishedAt IS NULL`. `publishedAt` nghĩa là broker đã xác nhận nhận message được định tuyến. `PROCESSED` giữ nghĩa lịch sử.

Trước khi bật trên hệ thống thật, xuất bản kiểm kê chỉ đọc gồm `id`, `aggregateType`, `aggregateId`, `aggregateVersion`, `eventType`, `status` và `publishedAt` từ Outbox Catalog/Policy. Đối chiếu version lớn nhất của từng aggregate với checkpoint Aura (`CPKGSync` có `aggregateId` ở Product KG và `VectorState` có key `policy/<id>` ở Policy). Kiểm tra mỗi sequence nguồn cấp được version lớn hơn lịch sử thuộc nguồn đó. Không phát lại hàng loạt `PROCESSED` và không reset checkpoint. Đối soát riêng các bản ghi `PROCESSING`, `DEAD`, trường hợp checkpoint vượt version nguồn hoặc thấp hơn lịch sử được đánh dấu đã áp dụng. Xác minh snapshot và projection của các aggregate chênh lệch trước khi quyết định phát lại có chọn lọc.

Queue `ceramic.projection.product-kg.v1` và `ceramic.projection.policy-vector.v1` có retry queue và DLQ riêng. Khi xử lý DLQ, giữ nguyên body, `eventId` và version để đối soát với Outbox và checkpoint. Sửa nguyên nhân, xác minh snapshot, rồi phát lại message đã chọn vào queue nguồn với publish confirm và bỏ header `projection-retry` cũ. Chỉ xác nhận/xóa bản DLQ sau khi message phát lại được broker xác nhận và định tuyến. Tạm dừng publisher trước nếu cần chặn phát thêm, sau đó dừng consumer. Giữ lại queue và dấu `publishedAt` để tiếp tục từ trạng thái hiện có.

API projection đọc snapshot và version trong cùng giao dịch `RepeatableRead`. Catalog cung cấp `GET /internal/chat/catalog-snapshot/:kind/:id` với `kind` là `product`, `category` hoặc `attribute-value`. Policy tái sử dụng `GET /internal/chat/policies/:id`. Hai endpoint yêu cầu `X-Internal-Service-Key`.

### Khởi tạo tồn kho qua RabbitMQ

Catalog ghi `INVENTORY_SYNC_REQUESTED` cùng giao dịch tạo biến thể. Publisher gửi riêng vào `ceramic.order.inventory-init.v1`. Message mang `variantId`, `quantity` và `aggregateVersion` dạng chuỗi, dùng trực tiếp làm `catalogVersion` trong Order. Order khởi tạo một lần theo ID biến thể, kể cả tồn bằng 0. Khi gửi lại, dòng tồn đã có giữ nguyên số lượng và version. Catalog ghi `publishedAt` sau broker confirm và kiểm tra routing. Các bản ghi HTTP cũ có `PROCESSED` tiếp tục được giữ làm lịch sử. Sử dụng lại schema Outbox và InventoryStock hiện hành.

Trên Windows, dùng RabbitMQ 4.x với vhost riêng. Nếu còn bộ portable từ đợt 1, dùng `rabbitmq-server.bat` trong thư mục `$env:TEMP\ceramic-projection-rabbit4\rabbitmq_server-4.4.1\sbin`. Đặt `ERLANG_HOME` trỏ vào Erlang portable, `RABBITMQ_BASE` vào thư mục dữ liệu thử, `RABBITMQ_NODE_IP_ADDRESS=127.0.0.1` và `RABBITMQ_NODE_PORT=15672`. Cấp quyền publisher và consumer trên vhost rồi cấu hình cùng đích `INVENTORY_RABBITMQ_URL` cho Catalog và Order, ví dụ `amqp://<user>:<password>@127.0.0.1:15672/ceramic_inventory_test`. Khi cần cài dependencies, chạy `npm.cmd ci` trong cả hai service. Sau khi database đã có các migration hiện hành, chạy các lệnh ở hai terminal riêng:

| Thứ tự | Thư mục | Lệnh |
| --- | --- | --- |
| 1 | `services/order-service` | `npm.cmd run inventory:consume`. Chờ log `Order inventory consumer ready`. |
| 2 | `services/catalog-service` | `npm.cmd run inventory:publish` |

`start-all.ps1` không tự bật hai tiến trình RabbitMQ này. Dùng **Ctrl+C** trong từng terminal để dừng chúng.

Consumer khai báo queue khi khởi động. Dùng `npm.cmd run inventory:consume -- --declare-only` khi chỉ cần tạo topology. Consumer ACK sau khi câu lệnh DB commit hoặc xác nhận dòng tồn đã có. Lỗi tạm thời chuyển qua retry queue với thời gian chờ 5, 30 và 120 giây. Payload lỗi hoặc hết lượt thử chuyển vào `ceramic.order.inventory-init.v1.dlq`. Khi phát lại từ DLQ, giữ nguyên body và `eventId`, bỏ header `inventory-retry` cũ và chỉ xóa bản DLQ sau publish confirm đã định tuyến.

**Cắt chuyển từ worker HTTP cũ**

1. Tạm ngừng ghi Catalog hoặc bố trí cửa sổ bảo trì. Dừng mọi tiến trình Catalog phiên bản cũ vì chúng tự khởi động worker HTTP. Chờ lượt gửi đang chạy hoàn tất, đối chiếu các bản ghi `PROCESSING` và lease đang mở. Chỉ tiếp tục khi đã xác nhận tiến trình cũ kết thúc và sẽ không tự khởi động lại.
2. Đối soát `INVENTORY_SYNC_REQUESTED` theo ID, variant, version, `status`, lease và `publishedAt` với dòng tồn thực tế của Order. Giữ nguyên lịch sử `PROCESSED`. Xử lý từng bản `PROCESSING` hoặc `DEAD` đã xác minh trước khi cho phát lại. Nếu một biến thể đã có tồn, dùng sự hiện diện của dòng tồn để đối chiếu và giữ số lượng hiện hành, vì checkout có thể đã thay đổi nó.
3. Triển khai bản Catalog mới, bật consumer Order và publisher Catalog theo thứ tự ở trên. Publisher chỉ lấy bản ghi `PENDING` có `publishedAt` rỗng. Theo dõi backlog, DLQ và xác nhận dòng tồn xuất hiện ở Order. Dấu `publishedAt` chỉ xác nhận broker đã nhận. Giữ endpoint PUT tương thích cho caller ngoài repo đã được cấp quyền, đồng thời ngừng mọi worker khởi tạo tồn qua HTTP trong lần cắt chuyển.

Nếu cần quay về bản Catalog cũ, dừng publisher và consumer tồn trước và đối soát các message đã phát, các queue retry/DLQ và dòng tồn Order. Worker HTTP ở bản cũ chọn theo `status` nên có thể lấy lại bản ghi `PENDING` đã có `publishedAt`.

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
| Caller nội bộ tương thích | `PUT /internal/inventory/:variantId` | Khởi tạo tồn kho cho biến thể. Gửi lại cùng ID giữ nguyên dòng tồn kho đã có. Catalog mới gửi sự kiện qua RabbitMQ. |
| Catalog | `GET /internal/products/:id/sold` | Đọc số lượng đã bán theo sản phẩm. |
| Cart | `GET /internal/orders/checkout-claims/:claimId/outcome` | Xác định kết quả tạo đơn trước khi giải phóng claim. |
| Identity | `POST /internal/orders/users/batch-summary` | Thống kê đơn hàng, chi tiêu và đơn gần nhất theo lô người dùng. |
| Review | `GET /internal/orders/details/:id/review-context` | Đọc ngữ cảnh chi tiết đơn hàng để kiểm tra quyền đánh giá. |
| Tương thích | `GET /internal/orders/:id`, `POST /internal/orders/:id/payment-result` | Các route vẫn còn trong mã nguồn. Client Payment hiện dùng `payment-context` và `payment-status`. |
