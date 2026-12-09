"""Export a consistent monolith snapshot and load it with PostgreSQL COPY.

Requires Python 3.11+, psycopg[binary], python-dotenv and neo4j. The default is a
read-only dry run with a temporary export. See --help for explicit modes.
"""

import argparse
import csv
import hashlib
import json
import socket
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit

import psycopg
from dotenv import dotenv_values
from neo4j import GraphDatabase, READ_ACCESS
from neo4j.exceptions import DriverError, Neo4jError
from psycopg import sql
from psycopg.rows import dict_row


REPO = Path(__file__).resolve().parents[1]
SERVICES = {
    "identity": ("User", "AccountActionToken", "RefreshToken", "UserAddress"),
    "catalog": ("Category", "Product", "ProductVariant", "VariantImage", "AttributeType",
                "AttributeValue", "ProductAttributeAssignment", "VariantAttributeAssignment", "OutboxEvent"),
    "policy": ("StorePolicy", "OutboxEvent"),
    "order": ("Order", "OrderDetail", "InventoryStock"),
    "payment": ("PaymentTransaction",),
    "cart": ("Cart", "CartItem", "CheckoutClaim"),
    "return": ("ReturnRequest", "AiInspection", "Refund"),
    "review": ("Review",),
}
PARKED = ("Subscriber", "ChatConversation", "ChatMessage")
SEQUENCE = 'public."OutboxAggregateVersionSeq"'
COPY_FORMAT = " WITH (FORMAT CSV, NULL '\\N', ENCODING 'UTF8')"
PG_MAX_BIGINT = 2**63 - 1

# Old Order and Payment committed in one transaction. For a single exact match
# only, use Order.paidAt as the historical sync marker, not an observed HTTP time.
PAYMENT_MATCH = """
    SELECT p."orderId", min(p.reference) AS reference
    FROM public."PaymentTransaction" p JOIN public."Order" o ON o.id=p."orderId"
    WHERE p.status='SUCCEEDED' AND p.provider='VNPAY' AND o."paymentMethod"='VNPAY'
      AND o."paymentStatus"='PAID' AND p.amount=o."totalAmount"
      AND p."providerPaidAt"=o."paidAt"
      AND p."providerPaidAt">=date_trunc('second',p."createdAt")
      AND p."providerPaidAt"<=LEAST(p."expiresAt",o."paymentExpiresAt")
    GROUP BY p."orderId" HAVING count(*)=1
"""

RETURN_FIELDS = {
    "orderCode": 'o."orderCode"', "productName": 'd."productName"',
    "classification": "d.classification", "unitPrice": 'd."unitPrice"',
    "quantity": "d.quantity", "subTotal": 'd."subTotal"',
    "aiProductCode": 'p."aiProductCode"', "productImage": 'image."imageUrl"',
    "customerName": "u.name", "customerEmail": "u.email",
    "receiverName": 'o."receiverName"', "receiverPhone": 'o."receiverPhone"',
}

LINKS = (
    ("order", "Order", ("customerId",), "identity", "User", ("id",)),
    ("order", "OrderDetail", ("productId", "variantId"), "catalog", "ProductVariant", ("productId", "id")),
    ("order", "InventoryStock", ("variantId",), "catalog", "ProductVariant", ("id",)),
    ("payment", "PaymentTransaction", ("orderId", "customerId"), "order", "Order", ("id", "customerId")),
    ("order", "Order", ("id", "customerId", "paidTransactionId"), "payment", "PaymentTransaction",
     ("orderId", "customerId", "reference")),
    ("cart", "Cart", ("userId",), "identity", "User", ("id",)),
    ("cart", "CartItem", ("variantId",), "catalog", "ProductVariant", ("id",)),
    ("return", "ReturnRequest", ("orderId", "customerId"), "order", "Order", ("id", "customerId")),
    ("return", "ReturnRequest", ("orderId", "orderDetailId"), "order", "OrderDetail", ("orderId", "id")),
    ("review", "Review", ("userId",), "identity", "User", ("id",)),
    ("review", "Review", ("productId", "orderDetailId"), "order", "OrderDetail", ("productId", "id")),
)


class TransferError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise TransferError(message)


def table(name):
    return sql.Identifier("public", name)


def columns(names):
    return sql.SQL(", ").join(map(sql.Identifier, names))


def dsn(file):
    value = dotenv_values(file, interpolate=False).get("DATABASE_URL")
    require(value, "A required .env has no DATABASE_URL")
    return value


def identity(url):
    u = urlsplit(url)
    require(u.scheme in ("postgres", "postgresql") and u.hostname and u.username and u.password,
            "Use explicit PostgreSQL URLs")
    return u.hostname.removesuffix("."), unquote(u.path[1:]), unquote(u.username)


def configuration():
    source = dsn(REPO.parent / "ceramic_shop_server/.env")
    targets = {s: dsn(REPO / f"services/{s}-service/.env") for s in SERVICES}
    old = identity(source)[0].replace("-pooler.", ".")
    hosts = set()
    for service, value in targets.items():
        host, database, user = identity(value)
        parsed = urlsplit(value)
        options = dict(parse_qsl(parsed.query, keep_blank_values=True))
        require((database, user) == (f"{service}_db", f"{service}_user") and
                host.endswith(".neon.tech") and "-pooler." not in host and host != old and
                parsed.port in (None, 5432) and options.get("sslmode") in ("require", "verify-ca", "verify-full") and
                set(options) <= {"sslmode", "channel_binding", "schema"} and options.get("schema", "public") == "public",
                f"Unsafe database configuration for {service}")
        hosts.add(host)
    require(old.endswith(".neon.tech") and len(hosts) == 1, "Expected distinct Neon source and target endpoints")
    return source, targets


@contextmanager
def transaction(url, *, read_only=True):
    # Prisma's schema URI option is not understood by libpq.
    parts = urlsplit(url)
    local_options = urlencode([(key, value) for key, value in parse_qsl(parts.query) if key != "schema"])
    conninfo = parts._replace(query=local_options).geturl()
    with psycopg.connect(conninfo, connect_timeout=10, row_factory=dict_row) as conn:
        mode = "REPEATABLE READ, READ ONLY" if read_only else "READ COMMITTED, READ WRITE"
        conn.execute("SET TRANSACTION ISOLATION LEVEL " + mode)
        conn.execute("SET LOCAL search_path TO public")
        conn.execute("SET LOCAL timezone TO 'UTC'")
        conn.execute("SET LOCAL DateStyle TO 'ISO, YMD'")
        conn.execute("SET LOCAL standard_conforming_strings TO on")
        conn.execute("SET LOCAL statement_timeout TO '60s'")
        who = conn.execute("SELECT current_database() AS db, current_user AS role, "
                           "current_setting('transaction_read_only') AS readonly").fetchone()
        require((who["db"], who["role"]) == identity(url)[1:] and
                who["readonly"] == ("on" if read_only else "off"), "Connection identity or transaction safety check failed")
        yield conn


def checkpoint_versions(file):
    env = dotenv_values(file, interpolate=False)
    url = env.get("AURA_NEO4J_URI") or ""
    uri = urlsplit(url)
    require(uri.scheme == "neo4j+s" and uri.hostname and env.get("AURA_NEO4J_PASSWORD"),
            "Configure the intended Aura graph before selecting Outbox sequences")
    try:
        socket.getaddrinfo(uri.hostname, uri.port or 7687, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise TransferError("Neo4j Aura hostname could not be resolved (DNS)") from None
    auth = (env.get("AURA_NEO4J_USERNAME") or "neo4j", env["AURA_NEO4J_PASSWORD"])
    with GraphDatabase.driver(url, auth=auth, connection_timeout=8, max_transaction_retry_time=0) as driver:
        with driver.session(database=env.get("AURA_NEO4J_DATABASE") or "neo4j",
                            default_access_mode=READ_ACCESS) as session:
            def read(tx):
                product = tx.run(
                    "MATCH (s:CPKGSync) WHERE s.key STARTS WITH $prefix "
                    "RETURN s.aggregateId AS id, s.version AS version",
                    prefix="ceramic_shop_chatbot_product/event/",
                ).data()
                policy = tx.run("MATCH (s:VectorState) WHERE s.key STARTS WITH 'policy/' "
                                "RETURN substring(s.key, 7) AS id, s.version AS version").data()
                return {"catalog": product, "policy": policy}
            rows = session.execute_read(read)
    result = {}
    for service, records in rows.items():
        require(all(isinstance(r["id"], str) and r["id"] and type(r["version"]) is int
                    and 0 <= r["version"] < PG_MAX_BIGINT for r in records),
                f"Unexpected {service} checkpoint format")
        require(len({r["id"] for r in records}) == len(records), f"Duplicate {service} checkpoints")
        result[service] = {r["id"]: r["version"] for r in records}
    return result


def schema(conn):
    result = {}
    for row in conn.execute("""
        SELECT c.relname AS name, a.attname AS column, a.attnotnull AS required,
               format_type(a.atttypid,a.atttypmod) AS type, t.typtype AS kind,
               ARRAY(SELECT enumlabel::text FROM pg_enum WHERE enumtypid=t.oid ORDER BY enumsortorder) AS labels,
               CASE WHEN typname='varchar' AND a.atttypmod>=4 THEN a.atttypmod-4 END AS width
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_attribute a ON a.attrelid=c.oid JOIN pg_type t ON t.oid=a.atttypid
        WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname<>'_prisma_migrations'
          AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum
    """):
        result.setdefault(row.pop("name"), {"fields": [], "checks": [], "unique": [], "foreign": []})["fields"].append(row)
    for row in conn.execute("""
        SELECT c.relname AS name, k.conname AS label, pg_get_expr(k.conbin,k.conrelid) AS predicate
        FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND k.contype='c' ORDER BY c.relname,k.conname
    """):
        result[row.pop("name")]["checks"].append(row)
    for row in conn.execute("""
        SELECT t.relname AS name, i.relname AS label, x.indisprimary AS primary_key,
               x.indisvalid AS valid, x.indexprs IS NULL AS simple, pg_get_expr(x.indpred,x.indrelid) AS predicate,
               ARRAY(SELECT a.attname::text FROM unnest(x.indkey) WITH ORDINALITY AS k(num,ord)
                     JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.num
                     WHERE k.ord<=x.indnkeyatts ORDER BY k.ord) AS key
        FROM pg_index x JOIN pg_class t ON t.oid=x.indrelid JOIN pg_class i ON i.oid=x.indexrelid
        JOIN pg_namespace n ON n.oid=t.relnamespace
        WHERE n.nspname='public' AND t.relname<>'_prisma_migrations' AND x.indisunique
        ORDER BY t.relname,i.relname
    """):
        require(row["valid"] and row["simple"] and row["key"], "Unsupported unique index")
        result[row.pop("name")]["unique"].append(row)
    for row in conn.execute("""
        SELECT t.relname AS name,k.conname AS label,f.relname AS parent,k.convalidated AS valid,
               ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY AS c(num,ord)
                     JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=c.num ORDER BY c.ord) AS key,
               ARRAY(SELECT a.attname::text FROM unnest(k.confkey) WITH ORDINALITY AS c(num,ord)
                     JOIN pg_attribute a ON a.attrelid=f.oid AND a.attnum=c.num ORDER BY c.ord) AS parent_key
        FROM pg_constraint k JOIN pg_class t ON t.oid=k.conrelid JOIN pg_class f ON f.oid=k.confrelid
        JOIN pg_namespace n ON n.oid=t.relnamespace
        WHERE n.nspname='public' AND k.contype='f' ORDER BY t.relname,k.conname
    """):
        require(row["valid"] and row["parent"] in result, "Unvalidated or external foreign key")
        result[row.pop("name")]["foreign"].append(row)
    return result


def count(conn, query):
    return conn.execute(sql.SQL("SELECT count(*) AS n FROM ({}) AS rows").format(query)).fetchone()["n"]


def fields(meta):
    return [c["column"] for c in meta["fields"]]


def primary_key(meta):
    return next(index["key"] for index in meta["unique"] if index["primary_key"])


def target_metadata(conn, service):
    result = schema(conn)
    require(set(result) == set(SERVICES[service]), f"Unexpected target tables in {service}")
    versions = {p.name for p in (REPO / f"services/{service}-service/prisma/migrations").iterdir() if p.is_dir()}
    rows = conn.execute("""SELECT migration_name, finished_at IS NOT NULL AND rolled_back_at IS NULL AS applied
                           FROM public._prisma_migrations""").fetchall()
    require(all(r["applied"] for r in rows) and len(rows) == len(versions)
            and {r["migration_name"] for r in rows} == versions, f"Migration history mismatch in {service}")
    return result


def select_all(name):
    return sql.SQL("SELECT * FROM {}").format(table(name))


def projection(service, name, src, dest):
    if name == "CheckoutClaim":
        return None
    if name == "InventoryStock":
        # catalogVersion identifies an inventory-init event, absent in the
        # monolith. stockVersion is the new Order CAS counter, initially zero.
        return sql.SQL('SELECT id AS "variantId", "stockQuantity" AS quantity, '
                       '0::bigint AS "catalogVersion", 0::bigint AS "stockVersion" FROM public."ProductVariant"')
    extra = {}
    tail = sql.SQL("")
    if name == "OutboxEvent":
        tail = sql.SQL(' WHERE a."aggregateType"::text = {}').format(
            sql.Literal("PRODUCT" if service == "catalog" else "STORE_POLICY"))
    elif name == "Order":
        tail = sql.SQL(' LEFT JOIN ({}) matched ON matched."orderId"=a.id').format(sql.SQL(PAYMENT_MATCH))
        extra = {"checkoutClaimId": "NULL::text", "cartFinalizedAt": "NULL::timestamp(3)",
                 "cartRetryAt": "NULL::timestamp(3)", "paidTransactionId": "matched.reference",
                 "paymentRequiresReview": """EXISTS (SELECT 1 FROM public."PaymentTransaction" p
                   WHERE p."orderId"=a.id AND ((p.status='SUCCEEDED' AND p.reference IS DISTINCT FROM matched.reference)
                       OR (a."orderStatus"='CANCELED' AND p.status='PENDING_CONFIRMATION')))"""}
    elif name == "PaymentTransaction":
        tail = sql.SQL(' JOIN public."Order" o ON o.id=a."orderId" '
                       'LEFT JOIN ({}) matched ON matched."orderId"=o.id').format(sql.SQL(PAYMENT_MATCH))
        extra = {"customerId": 'o."customerId"',
                 "orderSyncedAt": 'CASE WHEN matched.reference=a.reference THEN o."paidAt" END'}
    elif name == "ReturnRequest":
        extra = RETURN_FIELDS
        tail = sql.SQL(""" JOIN public."Order" o ON o.id=a."orderId"
          JOIN public."OrderDetail" d ON d.id=a."orderDetailId" AND d."orderId"=o.id
          JOIN public."User" u ON u.id=a."customerId" AND u.id=o."customerId"
          LEFT JOIN public."Product" p ON p.id=d."productId"
          LEFT JOIN LATERAL (SELECT i."imageUrl" FROM public."VariantImage" i WHERE i."variantId"=d."variantId"
                             ORDER BY i."isPrimary" DESC,i."displayOrder",i.id LIMIT 1) image ON true""")
    elif name == "Review":
        tail = sql.SQL(' JOIN public."OrderDetail" d ON d.id=a."orderDetailId" '
                       'JOIN public."Order" o ON o.id=d."orderId" AND o."customerId"=a."userId"')
        extra = {"classification": "d.classification"}
    elif name == "CartItem":
        extra = {"checkoutClaimId": "NULL::text"}
    expected_source = set(fields(dest)) - set(extra)
    expected_source.update({"stockQuantity"} if name == "ProductVariant" else ())
    require(set(fields(src[name])) == expected_source, f"Source column drift in {name}")
    original_types = {c["column"]: c["type"] for c in src[name]["fields"]}
    require(all(c["type"] == original_types[c["column"]] for c in dest["fields"] if c["column"] not in extra),
            f"Source type drift in {name}")
    query_fields = [
        sql.SQL("{} AS {}").format(sql.SQL(extra[c]), sql.Identifier(c)) if c in extra
        else sql.Identifier("a", c) for c in fields(dest)
    ]
    return sql.SQL("SELECT {} FROM {} a{}").format(sql.SQL(", ").join(query_fields), table(name), tail)


def invalid(conn, query, predicate):
    return count(conn, sql.SQL("SELECT 1 FROM ({}) r WHERE {}").format(query, predicate))


def check_table(conn, query, meta, name):
    rules = []
    for col in meta["fields"]:
        ident = sql.Identifier(col["column"])
        if col["required"]:
            rules.append(sql.SQL("{} IS NULL").format(ident))
        if col["width"]:
            rules.append(sql.SQL("char_length({}) > {}").format(ident, sql.Literal(col["width"])))
        if col["kind"] == "e":
            rules.append(sql.SQL("{}::text NOT IN ({})").format(
                ident, sql.SQL(", ").join(map(sql.Literal, col["labels"]))))
    rules.extend(sql.SQL("({}) IS FALSE").format(sql.SQL(c["predicate"])) for c in meta["checks"])
    if rules:
        require(invalid(conn, query, sql.SQL(" OR ").join(rules)) == 0, f"Destination checks failed for {name}")
    for index in meta["unique"]:
        key = columns(index["key"])
        predicate = [sql.SQL("{} IS NOT NULL").format(sql.Identifier(c)) for c in index["key"]]
        if index["predicate"]:
            predicate.append(sql.SQL(index["predicate"]))
        group = sql.SQL("SELECT 1 FROM ({}) r WHERE {} GROUP BY {} HAVING count(*)>1").format(
            query, sql.SQL(" AND ").join(predicate), key)
        require(count(conn, group) == 0, f"Duplicate destination key in {name}: {index['label']}")


def check_link(conn, child, parts, parent, parent_parts, label):
    has_key = sql.SQL(" AND ").join(sql.SQL("{} IS NOT NULL").format(sql.Identifier("c", k)) for k in parts)
    if parent is None:
        query = sql.SQL("SELECT 1 FROM ({}) c WHERE {}").format(child, has_key)
        require(count(conn, query) == 0, f"Nonempty references to a new table: {label}")
        return
    join = sql.SQL(" AND ").join(sql.SQL("{} = {}").format(sql.Identifier("c", a), sql.Identifier("p", b))
                               for a, b in zip(parts, parent_parts, strict=True))
    query = sql.SQL("SELECT 1 FROM ({}) c WHERE {} AND NOT EXISTS (SELECT 1 FROM ({}) p WHERE {})").format(
        child, has_key, parent, join)
    require(count(conn, query) == 0, f"Invalid ID references: {label}")


def copy_query(query, meta):
    return sql.SQL("COPY (SELECT {} FROM ({}) r ORDER BY {}) TO STDOUT" + COPY_FORMAT).format(
        columns(fields(meta)), query, columns(primary_key(meta)))


def sha_file(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def copy_to_file(conn, query, meta, file):
    with conn.cursor().copy(copy_query(query, meta)) as copy, file.open("xb") as out:
        for chunk in copy:
            out.write(chunk)
    with file.open(encoding="utf-8", newline="") as stream:
        rows = sum(1 for _ in csv.reader(stream, strict=True))
    return {"file": file.name, "rows": rows, "sha256": sha_file(file)}


def graph_plan(graph, versions, high_water):
    return {
        service: {
            "checkpoints": len(graph[service]), "max_checkpoint": max(graph[service].values(), default=0),
            "ahead_or_unmapped": sum(v > versions[service].get(key, -1) for key, v in graph[service].items()),
            "projection_behind_or_missing": sum(v > graph[service].get(key, -1) for key, v in versions[service].items()),
            "next_version": max(high_water, max(graph[service].values(), default=0)) + 1,
        } for service in ("catalog", "policy")
    }


def fingerprint(url):
    return hashlib.sha256(json.dumps(identity(url)).encode()).hexdigest()


def inspect_targets(targets, *, empty):
    result = {}
    for service, url in targets.items():
        with transaction(url) as conn:
            meta = target_metadata(conn, service)
            if empty:
                require(all(count(conn, select_all(name)) == 0 for name in meta), f"{service} target is not empty")
            result[service] = meta
    return result


def export_bundle(source, targets, graph, dest, folder):
    files = {}
    with transaction(source) as conn:
        snapshot = conn.execute("SELECT transaction_timestamp() AS ts").fetchone()["ts"].isoformat()
        src = schema(conn)
        old_tables = ({t for group in SERVICES.values() for t in group}
                      - {"InventoryStock", "CheckoutClaim"}) | set(PARKED)
        require(set(src) == old_tables, "Source table list drifted")
        source_counts = {name: count(conn, select_all(name)) for name in src}
        queries = {(s, n): projection(s, n, src, dest[s][n]) for s in SERVICES for n in SERVICES[s]}
        for (s, n), query in queries.items():
            if query is None:
                continue
            check_table(conn, query, dest[s][n], f"{s}.{n}")
            for fk in dest[s][n]["foreign"]:
                check_link(conn, query, fk["key"], queries[s, fk["parent"]], fk["parent_key"], fk["label"])
        for s, n, key, parent_s, parent, parent_key in LINKS:
            check_link(conn, queries[s, n], key, queries[parent_s, parent], parent_key, f"{s}.{n}")

        payment = conn.execute(sql.SQL("""
            WITH matched AS ({})
            SELECT (SELECT count(*) FROM matched) AS reconciled,
                   (SELECT count(*) FROM "Order" WHERE "paymentMethod"='VNPAY' AND "paymentStatus"='PAID') AS paid,
                   (SELECT count(*) FROM "PaymentTransaction" p JOIN "Order" o ON o.id=p."orderId"
                     WHERE p.amount<>o."totalAmount" OR o."paymentMethod"<>'VNPAY') AS mismatched,
                   (SELECT count(*) FROM "PaymentTransaction" p JOIN "Order" o ON o.id=p."orderId"
                     WHERE p.status='PENDING_CONFIRMATION' AND o."orderStatus"='CANCELED') AS canceled_pending
        """).format(sql.SQL(PAYMENT_MATCH))).fetchone()
        require(payment["mismatched"] == 0 and payment["reconciled"] == payment["paid"],
                "Unresolved Payment/Order financial backfill")
        source_stock = conn.execute('SELECT count(*) AS variants, coalesce(sum("stockQuantity"),0) AS units '
                                    'FROM public."ProductVariant"').fetchone()
        target_stock = conn.execute(sql.SQL("SELECT count(*) AS variants, coalesce(sum(quantity),0) AS units "
                                           "FROM ({}) stock").format(queries["order", "InventoryStock"])).fetchone()
        require(source_stock == target_stock, "Inventory totals do not match")

        outbox = {}
        versions = {}
        high_water = conn.execute(sql.SQL("SELECT last_value FROM " + SEQUENCE)).fetchone()["last_value"]
        for service in ("catalog", "policy"):
            query = queries[service, "OutboxEvent"]
            outbox[service] = conn.execute(sql.SQL("SELECT status::text, count(*) AS rows FROM ({}) r "
                                                  "GROUP BY status ORDER BY status").format(query)).fetchall()
            require(all(r["status"] == "PROCESSED" for r in outbox[service]),
                    "Source has non-PROCESSED Outbox events; reconcile before exporting")
            versions[service] = {r["aggregateId"]: r["version"] for r in conn.execute(sql.SQL(
                'SELECT "aggregateId", max("aggregateVersion") AS version FROM ({}) r GROUP BY 1').format(query))}
            high_water = max(high_water, max(versions[service].values(), default=0))
        require(sum(r["rows"] for group in outbox.values() for r in group) == source_counts["OutboxEvent"],
                "Outbox split does not cover source events")
        plan = graph_plan(graph, versions, high_water) if graph is not None else None
        if plan:
            require(all(info["next_version"] <= PG_MAX_BIGINT for info in plan.values()), "Outbox version overflow")

        for (service, name), query in queries.items():
            if query is None:
                continue
            record = copy_to_file(conn, query, dest[service][name], folder / f"{service}.{name}.csv")
            expected = (source_counts["ProductVariant"] if name == "InventoryStock" else
                        sum(r["rows"] for r in outbox[service]) if name == "OutboxEvent" else source_counts[name])
            require(record["rows"] == expected, f"Export row count mismatch for {service}.{name}")
            files.setdefault(service, {})[name] = record
        files["parked"] = {n: copy_to_file(conn, select_all(n), src[n], folder / f"parked.{n}.csv") for n in PARKED}
        require(all(files["parked"][n]["rows"] == source_counts[n] for n in PARKED), "Parked export lost rows")
    return {"format": 1, "snapshot_utc": snapshot, "targets": {s: fingerprint(u) for s, u in targets.items()},
            "schema": dest, "files": files, "stock": source_stock, "payment": payment, "outbox": outbox,
            "versions": versions, "source_high_water": high_water, "graph_plan": plan}


def table_hash(conn, name, meta):
    digest = hashlib.sha256()
    with conn.cursor().copy(copy_query(select_all(name), meta)) as copy:
        for chunk in copy:
            digest.update(chunk)
    return digest.hexdigest()


def check_bundle(folder, manifest, targets, dest):
    require(manifest["format"] == 1 and manifest["targets"] == {s: fingerprint(u) for s, u in targets.items()}
            and manifest["schema"] == dest, "Bundle was exported against different target identities or schema")
    require(set(manifest["files"]) == {*SERVICES, "parked"}, "Unexpected bundle groups")
    for group, entries in manifest["files"].items():
        expected = set(PARKED if group == "parked" else SERVICES[group]) - {"CheckoutClaim"}
        require(set(entries) == expected, f"Bundle tables do not match {group}")
        for name, entry in entries.items():
            filename = f"{group}.{name}.csv"
            require(entry["file"] == filename and sha_file(folder / filename) == entry["sha256"],
                    f"Bundle checksum failed for {group}.{name}")
    require(sum(entry["rows"] for group in SERVICES for entry in manifest["files"][group].values())
            == manifest["expected_rows"], "Bundle row count differs from its approved count")


def destination_state(conn, service, meta, entries):
    sizes = {n: count(conn, select_all(n)) for n in meta}
    if not any(sizes.values()):
        return "empty"
    if sizes.get("CheckoutClaim", 0) or any(
        sizes[n] != entry["rows"] or table_hash(conn, n, meta[n]) != entry["sha256"]
        for n, entry in entries.items()
    ):
        return "conflict"
    return "complete"


def apply_bundle(folder, manifest, targets, dest, graph, resume):
    check_bundle(folder, manifest, targets, dest)
    plan = graph_plan(graph, manifest["versions"], manifest["source_high_water"])
    require(all(not row["ahead_or_unmapped"] and row["next_version"] <= PG_MAX_BIGINT for row in plan.values()),
            "Neo4j checkpoint ahead of or absent from bundle history; reconcile before apply")
    states = {}
    for service, url in targets.items():
        with transaction(url) as conn:
            states[service] = destination_state(conn, service, dest[service], manifest["files"][service])
    require(all(s == "empty" or (resume and s == "complete") for s in states.values()),
            "Targets must be empty; --resume accepts only byte-identical committed tables")
    for service, url in targets.items():
        entries = manifest["files"][service]
        with transaction(url, read_only=False) as conn:
            conn.execute(sql.SQL("LOCK TABLE {} IN ACCESS EXCLUSIVE MODE").format(
                sql.SQL(", ").join(map(table, SERVICES[service]))))
            require(target_metadata(conn, service) == dest[service], f"Target schema changed for {service}")
            state = destination_state(conn, service, dest[service], entries)
            require(state == "empty" or (resume and state == "complete"), f"Target changed for {service}")
            if state == "empty":
                for name in SERVICES[service]:
                    if name == "CheckoutClaim":
                        continue
                    query = sql.SQL("COPY {} ({}) FROM STDIN" + COPY_FORMAT).format(
                        table(name), columns(fields(dest[service][name])))
                    digest = hashlib.sha256()
                    with (folder / entries[name]["file"]).open("rb") as stream, conn.cursor().copy(query) as copy:
                        while chunk := stream.read(1024 * 1024):
                            digest.update(chunk)
                            copy.write(chunk)
                    require(digest.hexdigest() == entries[name]["sha256"], f"Bundle changed while reading {service}.{name}")
                require(all(table_hash(conn, n, dest[service][n]) == entry["sha256"]
                            for n, entry in entries.items()), f"Post-COPY contents differ in {service}")
        print(f"{service}: {state if state == 'complete' else 'loaded'}", flush=True)
    # setval is nontransactional. Advance only after all service commits and
    # never move an already advanced sequence backwards. Workers stay stopped.
    for service, row in plan.items():
        with transaction(targets[service], read_only=False) as conn:
            seq = conn.execute(sql.SQL("SELECT last_value,is_called FROM " + SEQUENCE)).fetchone()
            if seq["last_value"] + int(seq["is_called"]) < row["next_version"]:
                conn.execute("SELECT setval(%s::regclass,%s,false)", (SEQUENCE, row["next_version"]))
                seq = conn.execute(sql.SQL("SELECT last_value,is_called FROM " + SEQUENCE)).fetchone()
            require(seq["last_value"] + int(seq["is_called"]) >= row["next_version"],
                    f"Outbox sequence verification failed in {service}")


def fresh_folder(path):
    folder = path.resolve()
    require(not folder.is_relative_to(REPO.parent), "Keep the unencrypted data bundle outside the workspace")
    folder.mkdir(mode=0o700)
    return folder


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="read-only rehearsal; the default")
    mode.add_argument("--export", type=Path, metavar="NEW_DIRECTORY", help="retain a read-only export outside the workspace")
    mode.add_argument("--apply", type=Path, metavar="BUNDLE", help="load a previously verified export")
    parser.add_argument("--resume", action="store_true", help="skip only committed targets matching the bundle byte for byte")
    parser.add_argument("--confirm-quiesced", action="store_true", help="confirm all writers and workers are stopped")
    parser.add_argument("--neo4j-env", type=Path, default=REPO.parent / "ceramic_shop_chatbot/.env")
    parser.add_argument("--expected-rows", type=int, default=1170)
    args = parser.parse_args()
    require(not args.resume or args.apply, "--resume requires --apply")
    require(not args.apply or args.confirm_quiesced, "--apply requires --confirm-quiesced")
    csv.field_size_limit(2**31 - 1)
    source, targets = configuration()
    graph_error = None
    try:
        graph = checkpoint_versions(args.neo4j_env)
    except (DriverError, Neo4jError, OSError, ValueError, TransferError) as error:
        if args.apply:
            raise TransferError("Cannot verify Neo4j checkpoints; apply blocked") from None
        graph = None
        graph_error = str(error) if isinstance(error, TransferError) else type(error).__name__
    dest = inspect_targets(targets, empty=not args.apply)
    if args.apply:
        folder = args.apply.resolve()
        manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
        apply_bundle(folder, manifest, targets, dest, graph, args.resume)
        return
    if args.export:
        folder = fresh_folder(args.export)
        manifest = export_bundle(source, targets, graph, dest, folder)
    else:
        with tempfile.TemporaryDirectory(prefix="ceramic-copy-dry-run-") as temporary:
            manifest = export_bundle(source, targets, graph, dest, Path(temporary))
    counts = {s: sum(record["rows"] for record in entries.values()) for s, entries in manifest["files"].items()}
    total = sum(counts[s] for s in SERVICES)
    print(json.dumps({"snapshot_utc": manifest["snapshot_utc"], "rows": counts, "target_total": total,
                      "expected_rows": args.expected_rows, "stock": manifest["stock"], "payment": manifest["payment"],
                      "outbox": manifest["outbox"], "source_high_water": manifest["source_high_water"],
                      "graph_plan": manifest["graph_plan"], "graph_error": graph_error}, indent=2))
    require(total == args.expected_rows, "Source row count changed; review before selecting a new expected count")
    if args.export:
        manifest["expected_rows"] = total
        with (folder / "manifest.json").open("x", encoding="utf-8") as stream:
            json.dump(manifest, stream, indent=2)


if __name__ == "__main__":
    try:
        main()
    except TransferError as error:
        print(f"Transfer stopped: {error}", file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        # PostgreSQL and Neo4j diagnostics may contain connection settings or row values.
        code = getattr(error, "sqlstate", None)
        print(f"Transfer stopped: {type(error).__name__}" + (f" ({code})" if code else ""), file=sys.stderr)
        sys.exit(1)
