import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import {
  reviewContext,
  isReviewRequest,
  isReviewToken,
  type ReviewDatabase,
} from "./review-context.js";
import {
  pool,
  tx,
  fail,
  databaseSchema,
  schemaIdentifier,
  connectSchema,
} from "./db.js";
import type { PoolClient } from "pg";

export function reviewAvailable() {
  return (
    process.env.REVIEW_DEMO_ENABLED === "true" &&
    /^[a-f0-9]{64}$/.test(process.env.REVIEW_DEMO_PASSWORD_SHA256 || "")
  );
}
const attempts = new Map<string, { count: number; until: number }>();
export function validateReviewCredential(ip: string, body: any) {
  if (!reviewAvailable()) fail(404, "Demostración no disponible");
  const now = Date.now();
  for (const [key, entry] of attempts)
    if (entry.until <= now) attempts.delete(key);
  if (attempts.size > 1000) fail(429, "Intenta más tarde");
  const entry = attempts.get(ip) || { count: 0, until: now + 60000 };
  attempts.set(ip, entry);
  if (++entry.count > 10)
    fail(429, "Espera un minuto antes de intentarlo nuevamente");
  const supplied = createHash("sha256")
    .update(String(body?.password || "").slice(0, 1024))
    .digest();
  const expected = Buffer.from(process.env.REVIEW_DEMO_PASSWORD_SHA256!, "hex");
  if (
    !timingSafeEqual(supplied, expected) ||
    body?.email !== "revision@delipina.demo"
  )
    fail(401, "Credenciales de demostración incorrectas");
  if (!["admin", "client", "preparation", "courier"].includes(body?.role))
    fail(400, "Perfil de demostración inválido");
}

// Same PostgreSQL server, separate namespace; normal requests never select it.
export const reviewSchema = databaseSchema.slice(0, 56) + "_review";
schemaIdentifier(reviewSchema);
let initializing: Promise<ReviewDatabase> | undefined;
async function createDatabase(): Promise<ReviewDatabase> {
  const setup: ReviewDatabase = { connect: () => connectSchema(reviewSchema) };
  await reviewContext.run(setup, async () => {
    const { migrate } = await import("./migrate.js");
    await migrate(reviewSchema);
    await seedReview();
  });
  return {
    async connect() {
      const client = await connectSchema(reviewSchema);
      return {
        async query(sql: string, values?: any[]) {
          // Controllers use parameterized, unqualified SQL. Fail closed if a future
          // endpoint attempts schema-qualified access or administrative commands.
          if (
            /\b(?:public|information_schema|pg_catalog|"?delipina"?)\s*\.|^\s*(?:set|reset|create|alter|drop|grant|revoke|copy|truncate)\b/i.test(
              sql.replace(/'[^']*'/g, "''"),
            )
          )
            fail(403, "Operación no disponible en demostración");
          return client.query(sql, values);
        },
        release() {
          client.release();
        },
      } as unknown as PoolClient;
    },
  };
}
export function reviewDatabase() {
  initializing ||= createDatabase().catch((error) => {
    initializing = undefined;
    throw error;
  });
  return initializing;
}
export async function reviewMiddleware(req: any, res: any, next: any) {
  const login = req.path === "/api/auth/demo" && req.method === "POST";
  const review = isReviewToken(req.cookies?.session);
  if (!login && !review) return next();
  try {
    if (!reviewAvailable()) fail(401, "La demostración no está disponible");
    if (login) validateReviewCredential(req.ip, req.body);
    const provider = await reviewDatabase();
    reviewContext.run(provider, () => {
      // These integrations can send real credentials, notifications or location externally.
      if (
        /^\/api\/(?:auth\/(?!demo$|account\/delete$)|native-push|push|subscriptions|location|geocode|payment-gateway|maintenance)/.test(
          req.path,
        )
      )
        return res
          .status(403)
          .json({ error: "Integración externa no disponible en demostración" });
      next();
    });
  } catch (error) {
    next(error);
  }
}
export async function reviewUser(role: string) {
  if (!isReviewRequest()) fail(403, "Sesión de demostración requerida");
  await pool.query(
    "UPDATE users SET active=true,deleted_at=NULL WHERE email=$1",
    [`${role}@demo.invalid`],
  );
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      reviewSchema + ":daily",
    ]);
    if (
      !(
        await c.query(
          "SELECT 1 FROM orders WHERE operation_day=(now() AT TIME ZONE 'America/Bogota')::date LIMIT 1",
        )
      ).rowCount
    ) {
      const ids = Object.fromEntries(
        (
          await c.query(
            "SELECT role,id FROM users WHERE email LIKE '%@demo.invalid'",
          )
        ).rows.map((u) => [u.role, u.id]),
      );
      const branch = (
        await c.query(
          "SELECT id FROM branches WHERE client_id=$1 AND deleted_at IS NULL LIMIT 1",
          [ids.client],
        )
      ).rows[0];
      const products = (
        await c.query(
          "SELECT id,name,price FROM products WHERE active ORDER BY id",
        )
      ).rows;
      if (branch && products.length)
        await seedReviewOrders(c, ids, products, branch.id);
    }
  });
  return (
    await pool.query("SELECT * FROM users WHERE email=$1 AND active", [
      `${role}@demo.invalid`,
    ])
  ).rows[0];
}

async function seedReview() {
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      reviewSchema + ":seed",
    ]);
    // Migration 010 supplies legacy starter variants. Keep a single synthetic
    // catalog instead of showing those starters alongside the demo fixtures.
    await c.query(`UPDATE products SET active=false WHERE id IN (
      SELECT md5('delipina:initial:'||n.name||':'||u.unit)::uuid
      FROM (VALUES ('Entera'),('En trozos'),('Picada'),('Rayada'),('Panela'),('Azúcar')) n(name)
      CROSS JOIN (VALUES ('kg'),('lb'),('arroba')) u(unit))`);
    await c.query(`UPDATE catalog_products SET active=false WHERE id IN (
      SELECT md5('group:'||name)::uuid FROM (VALUES ('Piña'),('Panela'),('Azúcar')) n(name)) AND NOT EXISTS(SELECT 1 FROM products p WHERE p.catalog_product_id=catalog_products.id AND p.active)`);
    if ((await c.query("SELECT 1 FROM users LIMIT 1")).rowCount) return;
    await c.query("DELETE FROM products");

    const ids: Record<string, string> = {};
    for (const [role, name] of [
      ["admin", "Administración demo"],
      ["client", "Café Aurora · Demo"],
      ["courier", "Mensajero demo"],
      ["preparation", "Planta demo"],
    ]) {
      ids[role] = randomUUID();
      await c.query(
        "INSERT INTO users(id,email,name,role,credit_limit) VALUES($1,$2,$3,$4,$5)",
        [
          ids[role],
          `${role}@demo.invalid`,
          name,
          role,
          role === "client" ? 50000000 : 0,
        ],
      );
    }
    const branch = randomUUID();
    await c.query(
      "INSERT INTO branches(id,client_id,address,city,lat,lng) VALUES($1,$2,$3,'Bucaramanga',7.128,-73.119)",
      [branch, ids.client, "Sucursal Centro · Dirección ficticia"],
    );
    const variants: { id: string; name: string; price: number }[] = [];
    for (const [name, presentations] of [
      ["Piña", ["Entera", "En trozos", "Picada", "Rayada"]],
      ["Panela", ["Estándar"]],
      ["Azúcar", ["Estándar"]],
    ] as [string, string[]][]) {
      const group =
        (
          await c.query(
            "SELECT id FROM catalog_products WHERE name=$1 ORDER BY id LIMIT 1",
            [name],
          )
        ).rows[0]?.id || randomUUID();
      await c.query(
        "INSERT INTO catalog_products(id,name,has_loss) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET active=true",
        [group, name, name === "Piña"],
      );
      for (const presentation of presentations) {
        const id = randomUUID(),
          price = name === "Piña" ? 600000 : 400000;
        const image =
          (
            {
              Entera: "entera",
              "En trozos": "trozos",
              Picada: "picada",
              Rayada: "rayada",
            } as any
          )[presentation] || null;
        await c.query(
          "INSERT INTO products(id,name,presentation,unit,price,catalog_product_id,image_key,allows_fraction) VALUES($1,$2,$3,'kg',$4,$5,$6,true)",
          [id, name, presentation, price, group, image],
        );
        variants.push({ id, name: `${name} · ${presentation}`, price });
      }
    }
    await c.query("UPDATE settings SET data=data || $1::jsonb WHERE id=1", [
      JSON.stringify({
        open: 0,
        close: 23,
        leadHours: 1,
        origin: "Plaza San Francisco · Punto demo",
        originCity: "Bucaramanga",
        originLocation: { lat: 7.136, lng: -73.12 },
        weeklySchedule: Object.fromEntries(
          Array.from({ length: 7 }, (_, day) => [
            day + 1,
            { enabled: true, open: "00:00", close: "23:59", leadHours: 1 },
          ]),
        ),
      }),
    ]);
    await seedReviewOrders(c, ids, variants, branch);
    await c.query(
      "UPDATE users SET credit_used=(SELECT COALESCE(sum(balance),0) FROM invoices WHERE client_id=$1) WHERE id=$1",
      [ids.client],
    );
  });
}

async function seedReviewOrders(
  c: PoolClient,
  ids: Record<string, string>,
  variants: { id: string; name: string; price: number }[],
  branch: string,
) {
  for (let n = 0; n < 12; n++) {
    const id = randomUUID(),
      status = [
        "pending",
        "confirmed",
        "preparing",
        "ready",
        "enroute",
        "delivered",
      ][n % 6];
    const product = variants[n % variants.length],
      quantity = 3 + (n % 4),
      total = quantity * product.price;
    await c.query(
      "INSERT INTO orders(id,client_id,branch_id,status,courier_id,window_start,window_end,operation_day,sale_day,total,credit,payment_method,delivery_address,delivery_city,delivery_lat,delivery_lng,created_at) VALUES($1,$2,$3,$4,$5,(date_trunc('day',now() AT TIME ZONE 'America/Bogota')+interval '12 hours') AT TIME ZONE 'America/Bogota',(date_trunc('day',now() AT TIME ZONE 'America/Bogota')+interval '20 hours') AT TIME ZONE 'America/Bogota',(now() AT TIME ZONE 'America/Bogota')::date,(now() AT TIME ZONE 'America/Bogota')::date,$6,true,'credit',$7,'Bucaramanga',7.128,-73.119,now()-$8::int*interval '10 minutes')",
      [
        id,
        ids.client,
        branch,
        status,
        ["enroute", "delivered"].includes(status) ? ids.courier : null,
        total,
        "Sucursal Centro · Dirección ficticia",
        n,
      ],
    );
    await c.query(
      "INSERT INTO items(order_id,product_id,name,quantity,price) VALUES($1,$2,$3,$4,$5)",
      [id, product.id, product.name, quantity, product.price],
    );
    for (const userId of [ids.admin, ids.client])
      await c.query(
        "INSERT INTO notifications(id,user_id,title,order_id,event_key,status,module) VALUES($1,$2,$3,$4,$5,$6,'orders')",
        [
          randomUUID(),
          userId,
          status === "pending" ? "Nuevo pedido" : "Pedido",
          id,
          "order:" + id,
          status,
        ],
      );
    if (status !== "pending")
      await c.query(
        "INSERT INTO invoices(id,order_id,client_id,total,balance) VALUES($1,$2,$3,$4,$4)",
        [randomUUID(), id, ids.client, total],
      );
  }
}
