# TechKart — Full-Stack E-Commerce Web Application

A full-stack online store built with **HTML5, CSS3, JavaScript**, **Node.js, Express.js**, and **MySQL**.

## Key Features
- **Product Catalog, Cart & Checkout:** Browse seeded products, search & filter by category, manage cart quantities, and place orders with server-verified pricing.
- **Role-Based Access Control (Admin / User):**
  - **User:** Sign up, log in, shop, checkout, and track personal orders (`Placed → Packed → Shipped → Delivered`).
  - **Admin:** Manage product catalog (add/delete) and update order tracking statuses.
- **Demo Accounts (Pre-seeded):**
  - Admin: `admin@techkart.com` / `admin123`
  - User: `user@techkart.com` / `user123`

## Run Locally
```powershell
npm install
npm start
```
Open `http://localhost:5080`.

## Deploy on Render
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Environment Variables:** `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`
