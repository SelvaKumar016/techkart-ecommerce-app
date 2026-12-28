import "dotenv/config";
import { createApp } from "./app.js";
import { initializeDatabase, pool } from "./db.js";

const PORT = Number(process.env.PORT || 5080);
const app = createApp(pool);

async function start() {
  try {
    await initializeDatabase();
    console.log(
      `MySQL connected & TechKart tables ready (database: ${process.env.DB_NAME || "techkart_db"}).`
    );
  } catch (err) {
    console.warn("Warning: Could not initialize MySQL on startup:", err.message);
  }

  app.listen(PORT, () => {
    console.log(`TechKart E-Commerce App running at http://localhost:${PORT}`);
  });
}

start();
