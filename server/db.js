import mysql from "mysql2/promise";
import { hashPassword } from "./auth.js";

const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "techkart_db",
  ...(process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
  connectTimeout: 20000,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

export const pool = mysql.createPool(dbConfig);

const SEED_PRODUCTS = [
  {
    name: "Wireless Mechanical Keyboard",
    category: "Peripherals",
    price: 3499,
    stock: 18,
    image_emoji: "KB",
    description: "Compact 75% hot-swappable mechanical keyboard with tactile switches and RGB backlight.",
  },
  {
    name: "Noise-Canceling Headphones",
    category: "Audio",
    price: 4999,
    stock: 12,
    image_emoji: "HD",
    description: "Over-ear Bluetooth headphones with active noise cancellation and 40-hour battery life.",
  },
  {
    name: "Raspberry Pi 5 Starter Kit",
    category: "Hardware",
    price: 7899,
    stock: 9,
    image_emoji: "PI",
    description: "Complete IoT & AI prototyping bundle with Raspberry Pi 5 (8GB), cooling case, and power supply.",
  },
  {
    name: "USB-C 8-in-1 Multiport Hub",
    category: "Accessories",
    price: 1899,
    stock: 25,
    image_emoji: "HUB",
    description: "Aluminum hub with 4K HDMI, Gigabit Ethernet, USB 3.0 ports, SD card reader, and PD charging.",
  },
  {
    name: "4K Ultra HD Webcam Pro",
    category: "Peripherals",
    price: 2999,
    stock: 14,
    image_emoji: "CAM",
    description: "Auto-focus streaming webcam with dual noise-reducing microphones and privacy shutter.",
  },
  {
    name: "Ergonomic Laptop Stand",
    category: "Accessories",
    price: 1299,
    stock: 30,
    image_emoji: "STD",
    description: "Foldable aluminum laptop riser with adjustable height angles for comfortable coding sessions.",
  },
];

export async function initializeDatabase() {
  const isLocal = dbConfig.host === "localhost" || dbConfig.host === "127.0.0.1";
  if (isLocal) {
    const { database, ...serverConfig } = dbConfig;
    const conn = await mysql.createConnection(serverConfig);
    try {
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } finally {
      await conn.end();
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS techkart_users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS techkart_products (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      category VARCHAR(60) NOT NULL DEFAULT 'Accessories',
      price DECIMAL(10, 2) NOT NULL,
      stock INT NOT NULL DEFAULT 10,
      image_emoji VARCHAR(32) DEFAULT 'BOX',
      description TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS techkart_orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      customer_name VARCHAR(120) NOT NULL,
      shipping_address TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_amount DECIMAL(10, 2) NOT NULL,
      status ENUM('Placed', 'Packed', 'Shipped', 'Delivered') NOT NULL DEFAULT 'Placed',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_techkart_order_user (user_id)
    )
  `);

  // Seed default Admin and User accounts if missing
  const [adminCheck] = await pool.query("SELECT id FROM techkart_users WHERE email = ?", [
    "admin@techkart.com",
  ]);
  if (adminCheck.length === 0) {
    await pool.query(
      "INSERT INTO techkart_users (name, email, password_hash, role) VALUES (?, ?, ?, 'ADMIN')",
      ["Store Admin", "admin@techkart.com", hashPassword("admin123")]
    );
  }

  const [userCheck] = await pool.query("SELECT id FROM techkart_users WHERE email = ?", [
    "user@techkart.com",
  ]);
  if (userCheck.length === 0) {
    await pool.query(
      "INSERT INTO techkart_users (name, email, password_hash, role) VALUES (?, ?, ?, 'USER')",
      ["Selva Kumar", "user@techkart.com", hashPassword("user123")]
    );
  }

  // Seed products if table is empty
  const [prodCount] = await pool.query("SELECT COUNT(*) AS cnt FROM techkart_products");
  if (Number(prodCount[0]?.cnt || 0) === 0) {
    for (const p of SEED_PRODUCTS) {
      await pool.query(
        `INSERT INTO techkart_products (name, category, price, stock, image_emoji, description)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [p.name, p.category, p.price, p.stock, p.image_emoji, p.description]
      );
    }
  }

  await pool.query("SELECT 1");
}
