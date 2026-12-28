import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";

function createMockDbPool() {
  const users = [
    { id: 1, name: "Admin", email: "admin@techkart.com", password_hash: hashPassword("admin123"), role: "ADMIN" },
    { id: 2, name: "User", email: "user@techkart.com", password_hash: hashPassword("user123"), role: "USER" },
  ];
  const products = [];
  const orders = [];
  let nextProdId = 1;
  let nextOrderId = 1;

  return {
    async query(sql, params = []) {
      const upper = sql.trim().toUpperCase();
      if (upper === "SELECT 1") return [[{ 1: 1 }]];
      if (upper.startsWith("SELECT * FROM TECHKART_USERS WHERE EMAIL = ?")) {
        return [users.filter((u) => u.email === params[0])];
      }
      if (upper.startsWith("INSERT INTO TECHKART_PRODUCTS")) {
        const p = {
          id: nextProdId++,
          name: params[0],
          category: params[1],
          price: params[2],
          stock: params[3],
          image_emoji: params[4],
          description: params[5],
          created_at: new Date().toISOString(),
        };
        products.push(p);
        return [{ insertId: p.id }];
      }
      if (upper.startsWith("SELECT * FROM TECHKART_PRODUCTS WHERE ID = ?")) {
        return [products.filter((p) => p.id === Number(params[0]))];
      }
      if (upper.startsWith("SELECT * FROM TECHKART_PRODUCTS")) {
        return [[...products].reverse()];
      }
      if (upper.startsWith("INSERT INTO TECHKART_ORDERS")) {
        const o = {
          id: nextOrderId++,
          user_id: params[0],
          customer_name: params[1],
          shipping_address: params[2],
          items_json: params[3],
          total_amount: params[4],
          status: "Placed",
          created_at: new Date().toISOString(),
        };
        orders.push(o);
        return [{ insertId: o.id }];
      }
      if (upper.startsWith("SELECT * FROM TECHKART_ORDERS WHERE ID = ?")) {
        return [orders.filter((o) => o.id === Number(params[0]))];
      }
      if (upper.startsWith("SELECT * FROM TECHKART_ORDERS WHERE USER_ID = ?")) {
        return [orders.filter((o) => o.user_id === Number(params[0]))];
      }
      if (upper.startsWith("UPDATE TECHKART_ORDERS SET STATUS = ? WHERE ID = ?")) {
        const idx = orders.findIndex((o) => o.id === Number(params[1]));
        if (idx === -1) return [{ affectedRows: 0 }];
        orders[idx].status = params[0];
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
}

test("TechKart API enforces Admin/User RBAC, cart checkout, and order tracking", async () => {
  const app = createApp(createMockDbPool());
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const adminLogin = await (
      await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@techkart.com", password: "admin123" }),
      })
    ).json();

    const userLogin = await (
      await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "user@techkart.com", password: "user123" }),
      })
    ).json();

    // User cannot create product (403 Forbidden)
    const forbiddenRes = await fetch(`${base}/api/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userLogin.token}` },
      body: JSON.stringify({ name: "Test", price: 500, description: "Blocked item" }),
    });
    assert.equal(forbiddenRes.status, 403);

    // Admin creates product (201)
    const createProd = await fetch(`${base}/api/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminLogin.token}` },
      body: JSON.stringify({
        name: "Mechanical Keyboard",
        category: "Peripherals",
        price: 3499,
        stock: 10,
        description: "RGB wireless mechanical keyboard",
      }),
    });
    assert.equal(createProd.status, 201);
    const prodId = (await createProd.json()).data.id;

    // User places order (201)
    const orderRes = await fetch(`${base}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userLogin.token}` },
      body: JSON.stringify({
        shippingAddress: "123 Anna Salai, Chennai 600002",
        items: [{ productId: prodId, quantity: 2 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const order = (await orderRes.json()).data;
    assert.equal(order.totalAmount, 6998);

    // Admin updates order status to Shipped
    const patchRes = await fetch(`${base}/api/orders/${order.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminLogin.token}` },
      body: JSON.stringify({ status: "Shipped" }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).data.status, "Shipped");
  } finally {
    server.close();
  }
});
