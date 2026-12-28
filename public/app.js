const TOKEN_KEY = "techkart_token";
const CART_KEY = "techkart_cart";
const ORDER_STEPS = ["Placed", "Packed", "Shipped", "Delivered"];

let currentUser = null;
let allProducts = [];
let activeCategory = "All";
let authMode = "login";
let cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");

const ICON_MAP = {
  KB: "⌨️",
  HD: "🎧",
  PI: "🔌",
  HUB: "🧩",
  CAM: "📷",
  STD: "💻",
  BOX: "📦",
};

function renderIcon(code) {
  return ICON_MAP[code] || code || "📦";
}

function escapeHtml(val) {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  el.className = `toast ${type}`;
  el.textContent = msg;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
}

// Theme toggle
const themeBtn = document.getElementById("theme-toggle");
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeBtn.textContent = theme === "dark" ? "☀️" : "🌙";
  localStorage.setItem("techkart_theme", theme);
}
applyTheme(localStorage.getItem("techkart_theme") || "dark");
themeBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

// Views
function switchView(view) {
  document.querySelectorAll(".nav-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.view === view);
  });
  document.getElementById("view-store").classList.toggle("hidden", view !== "store");
  document.getElementById("view-orders").classList.toggle("hidden", view !== "orders");
  document.getElementById("view-admin").classList.toggle("hidden", view !== "admin");

  if (view === "orders") loadMyOrders();
  if (view === "admin") {
    loadAdminOrders();
    renderAdminProducts();
  }
}

document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
document.getElementById("nav-store-logo").addEventListener("click", () => switchView("store"));

// Cart state
function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById("cart-count").textContent = count;
}
saveCart();

function addToCart(product) {
  const existing = cart.find((i) => i.productId === product.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: 1,
    });
  }
  saveCart();
  showToast(`Added "${product.name}" to cart!`);
}

function renderCartModal() {
  const container = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");
  if (cart.length === 0) {
    container.innerHTML = `<p class="muted">Your cart is empty.</p>`;
    totalEl.textContent = "₹0";
    return;
  }

  let total = 0;
  container.innerHTML = cart
    .map((item) => {
      total += item.price * item.quantity;
      return `
        <div class="cart-row">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <div class="muted">₹${item.price.toLocaleString("en-IN")} × ${item.quantity}</div>
          </div>
          <div class="qty-btns">
            <button class="qty-btn" type="button" data-act="dec" data-id="${item.productId}">-</button>
            <span>${item.quantity}</span>
            <button class="qty-btn" type="button" data-act="inc" data-id="${item.productId}">+</button>
          </div>
        </div>
      `;
    })
    .join("");

  totalEl.textContent = `₹${total.toLocaleString("en-IN")}`;

  container.querySelectorAll(".qty-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.id);
      const item = cart.find((i) => i.productId === id);
      if (!item) return;
      if (btn.dataset.act === "inc") item.quantity += 1;
      if (btn.dataset.act === "dec") {
        item.quantity -= 1;
        if (item.quantity <= 0) cart = cart.filter((i) => i.productId !== id);
      }
      saveCart();
      renderCartModal();
    });
  });
}

const cartModal = document.getElementById("cart-modal");
document.getElementById("cart-open-btn").addEventListener("click", () => {
  renderCartModal();
  cartModal.classList.remove("hidden");
});
document.getElementById("cart-close-btn").addEventListener("click", () => cartModal.classList.add("hidden"));

// Checkout
document.getElementById("checkout-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) {
    cartModal.classList.add("hidden");
    openAuthModal("login");
    showToast("Please sign in to place an order.", "error");
    return;
  }
  if (cart.length === 0) {
    showToast("Add at least one item to your cart.", "error");
    return;
  }
  const shippingAddress = document.getElementById("shipping-address").value.trim();
  try {
    const res = await apiFetch("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        shippingAddress,
        items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      }),
    });
    cart = [];
    saveCart();
    document.getElementById("shipping-address").value = "";
    cartModal.classList.add("hidden");
    showToast(res.message);
    switchView("orders");
  } catch (err) {
    showToast(err.message, "error");
  }
});

// Products
async function loadProducts() {
  const search = document.getElementById("search-input").value.trim();
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (activeCategory !== "All") params.set("category", activeCategory);

  try {
    const res = await apiFetch(`/api/products?${params.toString()}`);
    allProducts = res.data || [];
    const grid = document.getElementById("products-grid");

    if (allProducts.length === 0) {
      grid.innerHTML = `<div class="panel empty-panel">No products match your search.</div>`;
      return;
    }

    grid.innerHTML = allProducts
      .map(
        (p) => `
        <article class="product-card">
          <div class="product-emoji">${escapeHtml(renderIcon(p.imageEmoji))}</div>
          <div class="product-meta">
            <span class="cat-tag">${escapeHtml(p.category)}</span>
            <span class="stock-tag">${p.stock} in stock</span>
          </div>
          <h3>${escapeHtml(p.name)}</h3>
          <p>${escapeHtml(p.description)}</p>
          <div class="product-foot">
            <span class="price">₹${p.price.toLocaleString("en-IN")}</span>
            <button class="btn btn-primary btn-sm add-cart-btn" data-id="${p.id}" type="button">Add to Cart</button>
          </div>
        </article>
      `
      )
      .join("");

    grid.querySelectorAll(".add-cart-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const prod = allProducts.find((p) => p.id === Number(btn.dataset.id));
        if (prod) addToCart(prod);
      });
    });

    if (currentUser?.role === "ADMIN") renderAdminProducts();
  } catch (err) {
    document.getElementById("products-grid").innerHTML = `<div class="panel empty-panel">${escapeHtml(err.message)}</div>`;
  }
}

document.querySelectorAll(".cat-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".cat-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeCategory = pill.dataset.cat;
    loadProducts();
  });
});

let searchTimer = null;
document.getElementById("search-input").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadProducts, 200);
});

// My Orders
async function loadMyOrders() {
  const list = document.getElementById("my-orders-list");
  if (!currentUser) {
    list.innerHTML = `<div class="panel empty-panel">Please sign in to view your orders.</div>`;
    return;
  }
  try {
    const res = await apiFetch("/api/orders/my");
    const orders = res.data || [];
    if (orders.length === 0) {
      list.innerHTML = `<div class="panel empty-panel">You haven't placed any orders yet.</div>`;
      return;
    }

    list.innerHTML = orders
      .map((o) => {
        const stepIdx = ORDER_STEPS.indexOf(o.status);
        const stepsHtml = ORDER_STEPS.map((s, idx) => {
          const cls = idx < stepIdx ? "done" : idx === stepIdx ? "current" : "";
          return `<span class="step ${cls}">${s}</span>`;
        }).join("");
        const itemsText = o.items.map((i) => `${i.name} × ${i.quantity}`).join(", ");
        return `
          <article class="order-card">
            <div class="order-head">
              <strong>Order #${o.id}</strong>
              <strong>₹${o.totalAmount.toLocaleString("en-IN")}</strong>
            </div>
            <div class="order-items">${escapeHtml(itemsText)}</div>
            <div class="order-items">Ship to: ${escapeHtml(o.shippingAddress)}</div>
            <div class="status-track">${stepsHtml}</div>
          </article>
        `;
      })
      .join("");
  } catch (err) {
    list.innerHTML = `<div class="panel empty-panel">${escapeHtml(err.message)}</div>`;
  }
}

// Admin Functions
document.getElementById("admin-product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/products", {
      method: "POST",
      body: JSON.stringify({
        name: document.getElementById("p-name").value.trim(),
        category: document.getElementById("p-cat").value,
        imageEmoji: document.getElementById("p-emoji").value.trim() || "📦",
        price: Number(document.getElementById("p-price").value),
        stock: Number(document.getElementById("p-stock").value),
        description: document.getElementById("p-desc").value.trim(),
      }),
    });
    e.target.reset();
    document.getElementById("p-emoji").value = "📦";
    showToast("Product added!");
    await loadProducts();
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function loadAdminOrders() {
  const list = document.getElementById("admin-orders-list");
  try {
    const res = await apiFetch("/api/orders");
    const orders = res.data || [];
    if (orders.length === 0) {
      list.innerHTML = `<p class="muted">No orders yet.</p>`;
      return;
    }
    list.innerHTML = orders
      .map(
        (o) => `
        <div class="admin-order-row">
          <div>
            <strong>#${o.id} — ${escapeHtml(o.customerName)}</strong>
            <div class="muted">₹${o.totalAmount.toLocaleString("en-IN")} (${o.items.length} item(s))</div>
          </div>
          <select class="order-status-select" data-id="${o.id}">
            ${ORDER_STEPS.map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
          </select>
        </div>
      `
      )
      .join("");

    list.querySelectorAll(".order-status-select").forEach((sel) => {
      sel.addEventListener("change", async () => {
        try {
          const r = await apiFetch(`/api/orders/${sel.dataset.id}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: sel.value }),
          });
          showToast(r.message);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    list.innerHTML = `<p class="err-msg">${escapeHtml(err.message)}</p>`;
  }
}

function renderAdminProducts() {
  const list = document.getElementById("admin-products-list");
  list.innerHTML = allProducts
    .map(
      (p) => `
      <div class="admin-prod-row">
        <span><strong>${escapeHtml(renderIcon(p.imageEmoji))} ${escapeHtml(p.name)}</strong> — ₹${p.price.toLocaleString("en-IN")} (${p.stock} stock)</span>
        <button class="btn btn-danger btn-sm del-prod-btn" data-id="${p.id}" type="button">Delete</button>
      </div>
    `
    )
    .join("");

  list.querySelectorAll(".del-prod-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this product?")) return;
      try {
        await apiFetch(`/api/products/${btn.dataset.id}`, { method: "DELETE" });
        showToast("Product removed.");
        await loadProducts();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

// Auth Modal
const authModal = document.getElementById("auth-modal");
function openAuthModal(mode = "login") {
  authMode = mode;
  document.getElementById("tab-login").classList.toggle("active", mode === "login");
  document.getElementById("tab-register").classList.toggle("active", mode === "register");
  document.getElementById("auth-name-wrap").classList.toggle("hidden", mode === "login");
  document.getElementById("auth-submit-btn").textContent = mode === "login" ? "Sign In" : "Create Account";
  document.getElementById("auth-title").textContent = mode === "login" ? "Sign In to TechKart" : "Create Account";
  document.getElementById("auth-error").textContent = "";
  authModal.classList.remove("hidden");
}
document.getElementById("auth-open-btn").addEventListener("click", () => openAuthModal("login"));
document.getElementById("auth-close-btn").addEventListener("click", () => authModal.classList.add("hidden"));
document.getElementById("tab-login").addEventListener("click", () => openAuthModal("login"));
document.getElementById("tab-register").addEventListener("click", () => openAuthModal("register"));

document.getElementById("fill-user-btn").addEventListener("click", () => {
  openAuthModal("login");
  document.getElementById("auth-email").value = "user@techkart.com";
  document.getElementById("auth-password").value = "user123";
});
document.getElementById("fill-admin-btn").addEventListener("click", () => {
  openAuthModal("login");
  document.getElementById("auth-email").value = "admin@techkart.com";
  document.getElementById("auth-password").value = "admin123";
});

function updateUserUi() {
  const loggedIn = Boolean(currentUser);
  document.getElementById("auth-open-btn").classList.toggle("hidden", loggedIn);
  document.getElementById("user-pill").classList.toggle("hidden", !loggedIn);
  document.getElementById("admin-tab-btn").classList.toggle("hidden", currentUser?.role !== "ADMIN");
  if (loggedIn) {
    document.getElementById("user-name-label").textContent = currentUser.name;
    document.getElementById("user-role-badge").textContent = currentUser.role;
  }
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errEl = document.getElementById("auth-error");
  errEl.textContent = "";
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const name = document.getElementById("auth-name").value.trim();

  try {
    const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
    const body = authMode === "login" ? { email, password } : { name, email, password };
    const data = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(body) });
    localStorage.setItem(TOKEN_KEY, data.token);
    currentUser = data.user;
    updateUserUi();
    authModal.classList.add("hidden");
    showToast(data.message);
  } catch (err) {
    errEl.textContent = err.message;
  }
});

document.getElementById("logout-btn").addEventListener("click", () => {
  localStorage.removeItem(TOKEN_KEY);
  currentUser = null;
  updateUserUi();
  switchView("store");
  showToast("Logged out.");
});

async function bootstrap() {
  if (getToken()) {
    try {
      const res = await apiFetch("/api/auth/me");
      currentUser = res.user;
    } catch {
      localStorage.removeItem(TOKEN_KEY);
    }
  }
  updateUserUi();
  loadProducts();
}
bootstrap();
