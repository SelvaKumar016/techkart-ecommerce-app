import cors from "cors";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createToken, hashPassword, requireAdmin, requireAuth, verifyPassword } from "./auth.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, "../public");

const VALID_ORDER_STATUSES = ["Placed", "Packed", "Shipped", "Delivered"];

function mapProduct(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    stock: Number(row.stock),
    imageEmoji: row.image_emoji || "📦",
    description: row.description,
    createdAt: row.created_at,
  };
}

function mapOrder(row) {
  let items = [];
  try {
    items = JSON.parse(row.items_json || "[]");
  } catch {
    items = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    customerName: row.customer_name,
    shippingAddress: row.shipping_address,
    items,
    totalAmount: Number(row.total_amount),
    status: row.status,
    createdAt: row.created_at,
  };
}

export function createApp(dbPool) {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.static(publicDir));

  // Health Check
  app.get("/api/health", async (_req, res) => {
    try {
      await dbPool.query("SELECT 1");
      res.json({ success: true, status: "ok", database: "connected" });
    } catch (err) {
      res.status(503).json({ success: false, status: "error", database: "disconnected", message: err.message });
    }
  });

  // Auth: Register (always USER role for self-signup)
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      if (name.length < 2) {
        return res.status(400).json({ success: false, message: "Name must be at least 2 characters." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, message: "Enter a valid email address." });
      }
      if (password.length < 6) {
        return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
      }

      const [existing] = await dbPool.query("SELECT id FROM techkart_users WHERE email = ?", [email]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, message: "Email is already registered." });
      }

      const [result] = await dbPool.query(
        "INSERT INTO techkart_users (name, email, password_hash, role) VALUES (?, ?, ?, 'USER')",
        [name, email, hashPassword(password)]
      );

      const user = { id: result.insertId, name, email, role: "USER" };
      res.status(201).json({
        success: true,
        message: "Account created!",
        token: createToken(user),
        user,
      });
    } catch (err) {
      next(err);
    }
  });

  // Auth: Login
  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      const [rows] = await dbPool.query("SELECT * FROM techkart_users WHERE email = ?", [email]);
      if (rows.length === 0 || !verifyPassword(password, rows[0].password_hash)) {
        return res.status(401).json({ success: false, message: "Invalid email or password." });
      }

      const user = {
        id: rows[0].id,
        name: rows[0].name,
        email: rows[0].email,
        role: rows[0].role,
      };
      res.json({
        success: true,
        message: `Welcome back, ${user.name}!`,
        token: createToken(user),
        user,
      });
    } catch (err) {
      next(err);
    }
  });

  // Auth: Current User
  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ success: true, user: req.user });
  });

  // Products: Public Catalog
  app.get("/api/products", async (req, res, next) => {
    try {
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      const category = typeof req.query.category === "string" ? req.query.category.trim() : "";

      const conditions = [];
      const params = [];

      if (search) {
        conditions.push("(name LIKE ? OR description LIKE ?)");
        params.push(`%${search}%`, `%${search}%`);
      }
      if (category && category !== "All") {
        conditions.push("category = ?");
        params.push(category);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const [rows] = await dbPool.query(
        `SELECT * FROM techkart_products ${where} ORDER BY id DESC`,
        params
      );

      res.json({ success: true, count: rows.length, data: rows.map(mapProduct) });
    } catch (err) {
      next(err);
    }
  });

  // Products: Create (Admin Only)
  app.post("/api/products", requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const category = typeof req.body?.category === "string" ? req.body.category.trim() : "Accessories";
      const price = Number(req.body?.price);
      const stock = Number.isInteger(Number(req.body?.stock)) ? Number(req.body.stock) : 10;
      const imageEmoji = typeof req.body?.imageEmoji === "string" && req.body.imageEmoji.trim()
        ? req.body.imageEmoji.trim().slice(0, 12)
        : "BOX";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";

      if (name.length < 2 || Number.isNaN(price) || price <= 0 || description.length < 5) {
        return res.status(400).json({
          success: false,
          message: "Provide valid product name, positive price, and description.",
        });
      }

      const [result] = await dbPool.query(
        `INSERT INTO techkart_products (name, category, price, stock, image_emoji, description)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [name, category, price, Math.max(0, stock), imageEmoji, description]
      );

      const [rows] = await dbPool.query("SELECT * FROM techkart_products WHERE id = ?", [
        result.insertId,
      ]);
      res.status(201).json({
        success: true,
        message: "Product added to catalog!",
        data: mapProduct(rows[0]),
      });
    } catch (err) {
      next(err);
    }
  });

  // Products: Delete (Admin Only)
  app.delete("/api/products/:id", requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const [result] = await dbPool.query("DELETE FROM techkart_products WHERE id = ?", [id]);
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: "Product not found." });
      }
      res.json({ success: true, message: "Product deleted." });
    } catch (err) {
      next(err);
    }
  });

  // Orders: Place Order (Authenticated User or Admin)
  app.post("/api/orders", requireAuth, async (req, res, next) => {
    try {
      const shippingAddress =
        typeof req.body?.shippingAddress === "string" ? req.body.shippingAddress.trim() : "";
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (shippingAddress.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Please enter a complete shipping address (min 8 characters).",
        });
      }
      if (rawItems.length === 0) {
        return res.status(400).json({ success: false, message: "Your cart is empty." });
      }

      // Compute authoritative total from database prices
      const resolvedItems = [];
      let totalAmount = 0;

      for (const item of rawItems) {
        const productId = Number(item.productId);
        const qty = Number(item.quantity);
        if (!Number.isInteger(productId) || !Number.isInteger(qty) || qty <= 0) {
          return res.status(400).json({ success: false, message: "Invalid cart item." });
        }

        const [pRows] = await dbPool.query("SELECT * FROM techkart_products WHERE id = ?", [productId]);
        if (pRows.length === 0) {
          return res.status(404).json({ success: false, message: `Product #${productId} not found.` });
        }

        const prod = pRows[0];
        const linePrice = Number(prod.price);
        totalAmount += linePrice * qty;
        resolvedItems.push({
          productId: prod.id,
          name: prod.name,
          price: linePrice,
          quantity: qty,
        });
      }

      const [result] = await dbPool.query(
        `INSERT INTO techkart_orders (user_id, customer_name, shipping_address, items_json, total_amount, status)
         VALUES (?, ?, ?, ?, ?, 'Placed')`,
        [
          req.user.id,
          req.user.name,
          shippingAddress,
          JSON.stringify(resolvedItems),
          Number(totalAmount.toFixed(2)),
        ]
      );

      const [rows] = await dbPool.query("SELECT * FROM techkart_orders WHERE id = ?", [
        result.insertId,
      ]);

      res.status(201).json({
        success: true,
        message: `Order #${result.insertId} placed successfully!`,
        data: mapOrder(rows[0]),
      });
    } catch (err) {
      next(err);
    }
  });

  // Orders: My Orders (Authenticated)
  app.get("/api/orders/my", requireAuth, async (req, res, next) => {
    try {
      const [rows] = await dbPool.query(
        "SELECT * FROM techkart_orders WHERE user_id = ? ORDER BY id DESC",
        [req.user.id]
      );
      res.json({ success: true, count: rows.length, data: rows.map(mapOrder) });
    } catch (err) {
      next(err);
    }
  });

  // Orders: All Orders (Admin Only)
  app.get("/api/orders", requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      const [rows] = await dbPool.query("SELECT * FROM techkart_orders ORDER BY id DESC");
      res.json({ success: true, count: rows.length, data: rows.map(mapOrder) });
    } catch (err) {
      next(err);
    }
  });

  // Orders: Update Tracking Status (Admin Only)
  app.patch("/api/orders/:id/status", requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const status = typeof req.body?.status === "string" ? req.body.status.trim() : "";
      if (!VALID_ORDER_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Status must be one of: ${VALID_ORDER_STATUSES.join(", ")}`,
        });
      }

      const [result] = await dbPool.query(
        "UPDATE techkart_orders SET status = ? WHERE id = ?",
        [status, id]
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: "Order not found." });
      }

      const [rows] = await dbPool.query("SELECT * FROM techkart_orders WHERE id = ?", [id]);
      res.json({
        success: true,
        message: `Order #${id} updated to ${status}.`,
        data: mapOrder(rows[0]),
      });
    } catch (err) {
      next(err);
    }
  });

  // SPA fallback
  app.get("*", (req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ success: false, message: "API endpoint not found." });
    }
    res.sendFile(path.join(publicDir, "index.html"));
  });

  app.use((err, _req, res, _next) => {
    console.error("Server error:", err);
    res.status(500).json({ success: false, message: "Internal server error." });
  });

  return app;
}
