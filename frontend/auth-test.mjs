import { chromium } from "playwright";

const BASE = "http://localhost:3000";
const API  = "http://localhost:8000/api";

const ts = Date.now();
const CUSTOMER_EMAIL = `testcustomer_${ts}@example.com`;
const CUSTOMER_PASS  = "testpass123";
const ADMIN_EMAIL    = process.env.ADMIN_EMAIL || "test2@example.com";
const ADMIN_PASS     = process.env.ADMIN_PASS  || "test1234";

// From backend/.env
const SUPABASE_URL = "https://kpyywhvrwkbxeioexpla.supabase.co";
const SERVICE_KEY  = "sb_secret_Umx3PqiLlrzWF4M-quKgCg_sLYpps8w";

const results = [];
function pass(name) { results.push({ name, ok: true });  console.log(`  ✅ ${name}`); }
function fail(name, reason) { results.push({ name, ok: false, reason }); console.error(`  ❌ ${name}: ${reason}`); }
function skip(name, reason) { results.push({ name, ok: null, reason }); console.log(`  ⏭️  ${name}: ${reason}`); }

async function shot(page, name) {
  const { mkdirSync } = await import("fs");
  mkdirSync("test-screenshots", { recursive: true });
  await page.screenshot({ path: `test-screenshots/${name}.png` });
}

// Confirm a Supabase user's email via admin API so we don't need email confirmation flow
async function supabaseConfirmEmail(userId) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: {
      "apikey": SERVICE_KEY,
      "Authorization": `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email_confirm: true }),
  });
  return res.ok;
}

async function run() {
  const browser = await chromium.launch({ headless: true });

  // ══ SECTION 1: Guest tests (fresh context) ════════════════════════════════
  console.log("\n── Guest browsing ──────────────────────────────────────────");
  {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();

    try {
      await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "01-home");
      pass("Guest can view home page (/)");
    } catch (e) { fail("Guest can view home page (/)", e.message); }

    try {
      await page.goto(`${BASE}/shop`, { waitUntil: "domcontentloaded", timeout: 15000 });
      pass("Guest can view /shop");
    } catch (e) { fail("Guest can view /shop", e.message); }

    try {
      await page.goto(`${BASE}/account`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "02-account-guest");
      if (page.url().includes("/login")) pass("Guest /account → redirected to /login");
      else fail("Guest /account → redirected to /login", `URL=${page.url()}`);
    } catch (e) { fail("Guest /account redirect", e.message); }

    try {
      await page.goto(`${BASE}/admin/dashboard`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "03-admin-guest");
      if (page.url().includes("/admin/login")) pass("Guest /admin/dashboard → redirected to /admin/login");
      else fail("Guest /admin/dashboard → redirected to /admin/login", `URL=${page.url()}`);
    } catch (e) { fail("Guest /admin/dashboard redirect", e.message); }

    try {
      await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "04-admin-login-page");
      const h1 = await page.locator("h1").first().textContent();
      if (h1?.includes("Admin")) pass("/admin/login renders correctly (h1='" + h1 + "')");
      else fail("/admin/login renders correctly", `h1="${h1}"`);
    } catch (e) { fail("/admin/login page loads", e.message); }

    try {
      await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "05-customer-login-page");
      const h1 = await page.locator("h1").first().textContent();
      const hasAdminLink = await page.locator('a[href="/admin/login"]').count() > 0;
      if (!h1?.toLowerCase().includes("owner") && hasAdminLink)
        pass(`/login is customer page (h1='${h1}', has admin link)`);
      else fail("/login is customer page", `h1="${h1}", adminLink=${hasAdminLink}`);
    } catch (e) { fail("/login page", e.message); }

    try {
      await page.goto(`${BASE}/register`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "06-register-page");
      const h1 = await page.locator("h1").first().textContent();
      // Should NOT have shop_name field
      const hasShopField = await page.locator("#shop_name").count() > 0;
      if (!hasShopField && (h1?.toLowerCase().includes("account") || h1?.toLowerCase().includes("create")))
        pass(`/register is customer register form (h1='${h1}', no shop field)`);
      else fail("/register is customer form", `h1="${h1}", hasShopField=${hasShopField}`);
    } catch (e) { fail("/register page", e.message); }

    await ctx.close();
  }

  // ══ SECTION 2: Customer register + login (via API + admin confirm) ════════
  console.log("\n── Customer auth flow ──────────────────────────────────────");
  let customerSession = null;

  try {
    // Register via backend API
    const regRes = await fetch(`${API}/auth/customer/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: CUSTOMER_EMAIL, password: CUSTOMER_PASS, name: "Test Customer" }),
    });
    const regData = await regRes.json();

    if (!regRes.ok) {
      fail("Customer API registration", regData.detail || JSON.stringify(regData));
    } else {
      pass("Customer API registration (201)");

      // Auto-confirm email via Supabase admin API
      if (!regData.access_token) {
        // Need to get the user's auth_user_id — it's in the customer record
        // We can get it by calling signup again or by looking at the customer id
        // Instead: confirm via Supabase email confirm using the service role
        // We need to find the user in Supabase — search by email
        const searchRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?email=${encodeURIComponent(CUSTOMER_EMAIL)}`, {
          headers: { "apikey": SERVICE_KEY, "Authorization": `Bearer ${SERVICE_KEY}` },
        });
        const searchData = await searchRes.json();
        const userId = searchData?.users?.[0]?.id;
        if (userId) {
          const confirmed = await supabaseConfirmEmail(userId);
          if (confirmed) pass("Customer email auto-confirmed via admin API");
          else fail("Customer email auto-confirm", "admin API returned error");
        } else {
          fail("Customer email auto-confirm", "user not found in Supabase");
        }
      } else {
        pass("Customer registered with session (no email confirmation required)");
        customerSession = { access_token: regData.access_token, refresh_token: regData.refresh_token };
      }
    }
  } catch (e) { fail("Customer registration API call", e.message); }

  // Login via backend API if no session yet
  if (!customerSession) {
    try {
      const loginRes = await fetch(`${API}/auth/customer/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: CUSTOMER_EMAIL, password: CUSTOMER_PASS }),
      });
      const loginData = await loginRes.json();
      if (loginRes.ok && loginData.access_token) {
        customerSession = { access_token: loginData.access_token, refresh_token: loginData.refresh_token };
        pass("Customer API login (200)");
      } else {
        fail("Customer API login", loginData.detail || JSON.stringify(loginData));
      }
    } catch (e) { fail("Customer API login", e.message); }
  }

  // ══ SECTION 3: Customer browser tests (with session injected) ════════════
  if (customerSession) {
    console.log("\n── Customer browser tests ───────────────────────────────");
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();

    // Inject session into the browser via Supabase
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.evaluate(async ({ at, rt }) => {
      const { createClient } = await import("/_next/static/chunks/node_modules_supabase_ssr_dist_index_browser_js.js").catch(() => null) ?? {};
      // Use localStorage directly since we know the Supabase storage key format
      window.__testAccessToken = at;
      window.__testRefreshToken = rt;
    }, { at: customerSession.access_token, rt: customerSession.refresh_token });

    // Better approach: use the login form to log in
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.fill("#email", CUSTOMER_EMAIL);
    await page.fill("#password", CUSTOMER_PASS);
    await page.click('button[type="submit"]');
    try {
      await page.waitForURL(/\/account/, { timeout: 20000 });
      await shot(page, "07-customer-account");
      pass("Customer login → lands on /account");
    } catch (e) {
      await shot(page, "07-customer-login-error");
      const errorText = await page.locator('[role="alert"]').textContent().catch(() => "");
      fail("Customer login → /account", `${e.message}. Error on page: "${errorText}"`);
    }

    // Account page
    try {
      await page.goto(`${BASE}/account`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "08-account-page");
      if (!page.url().includes("/login")) pass("Logged-in customer can view /account");
      else fail("Logged-in customer can view /account", "Redirected to login");
    } catch (e) { fail("Customer /account access", e.message); }

    // Orders page
    try {
      await page.goto(`${BASE}/account/orders`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "09-orders-page");
      if (!page.url().includes("/login")) pass("Customer can view /account/orders");
      else fail("Customer can view /account/orders", "Redirected to login");
    } catch (e) { fail("Customer /account/orders access", e.message); }

    // Customer blocked from admin
    try {
      await page.goto(`${BASE}/admin/dashboard`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "10-customer-blocked-admin");
      if (!page.url().includes("/admin/dashboard")) pass("Customer blocked from /admin/dashboard");
      else fail("Customer blocked from /admin/dashboard", "Got through!");
    } catch (e) { fail("Customer blocked from /admin/dashboard", e.message); }

    // Sign out
    try {
      await page.goto(`${BASE}/account`, { waitUntil: "domcontentloaded", timeout: 15000 });
      // Wait for the page to finish loading customer data (Loading… disappears)
      await page.waitForFunction(
        () => !document.body.innerText.includes("Loading"),
        { timeout: 20000 }
      ).catch(() => {});
      await shot(page, "11-before-signout");
      const btn = page.locator("button", { hasText: /sign out/i }).first();
      if (await btn.isVisible({ timeout: 15000 })) {
        await btn.click();
        await page.waitForURL(url => new URL(url).pathname === "/", { timeout: 10000 });
        await shot(page, "11-after-signout");
        pass("Customer sign out → redirected to /");
      } else {
        await shot(page, "11-signout-missing");
        fail("Customer sign out button visible", "Button not found on account page");
      }
    } catch (e) { fail("Customer sign out", e.message); }

    await ctx.close();
  } else {
    skip("Customer browser tests", "no customer session available");
  }

  // ══ SECTION 4: Admin login ════════════════════════════════════════════════
  console.log("\n── Admin login ──────────────────────────────────────────────");
  {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();

    await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded", timeout: 15000 });
    // Wait for Suspense/React hydration to complete before filling controlled inputs
    await page.waitForLoadState("networkidle");
    await page.locator("#email").fill(ADMIN_EMAIL);
    await page.locator("#password").fill(ADMIN_PASS);
    await shot(page, "12-admin-login-before");
    await page.click('button[type="submit"]');

    try {
      await page.waitForURL(/\/admin\/dashboard/, { timeout: 20000 });
      await shot(page, "13-admin-dashboard");
      pass(`Admin login → /admin/dashboard`);

      // Check sidebar is visible
      const sidebar = await page.locator("aside").isVisible();
      if (sidebar) pass("Admin dashboard shows sidebar");
      else fail("Admin dashboard shows sidebar", "aside not visible");

      // Admin can view products
      await page.goto(`${BASE}/admin/products`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await shot(page, "14-admin-products");
      if (!page.url().includes("/login")) pass("Admin can view /admin/products");
      else fail("Admin can view /admin/products", "Redirected to login");

    } catch (e) {
      // Login didn't redirect — capture the error message on screen
      await shot(page, "12-admin-login-error");
      const errorText = await page.locator('[role="alert"]').textContent().catch(() => "no alert found");
      const url = page.url();
      fail(`Admin login → /admin/dashboard`, `Timeout. URL=${url}, page error: "${errorText}"`);
    }

    await ctx.close();
  }

  // ══ SECTION 5: Backend API direct checks ════════════════════════════════
  console.log("\n── Backend API checks ───────────────────────────────────────");
  {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 10000 });

    try {
      const s = await page.evaluate(async (api) => {
        const r = await fetch(`${api}/auth/whoami`);
        return r.status;
      }, API);
      if (s === 401) pass("GET /api/auth/whoami without token → 401");
      else fail("GET /api/auth/whoami without token → 401", `Got ${s}`);
    } catch (e) { fail("GET /api/auth/whoami sans token", e.message); }

    try {
      const s = await page.evaluate(async (api) => {
        const r = await fetch(`${api}/orders/my-orders`);
        return r.status;
      }, API);
      if (s === 401) pass("GET /api/orders/my-orders without token → 401");
      else fail("GET /api/orders/my-orders without token → 401", `Got ${s}`);
    } catch (e) { fail("GET /api/orders/my-orders sans token", e.message); }

    // Verify catalog is still public
    try {
      const s = await page.evaluate(async (api) => {
        const r = await fetch(`${api}/catalog/products`);
        return r.status;
      }, API);
      if (s === 200) pass("GET /api/catalog/products is public (200)");
      else fail("GET /api/catalog/products is public", `Got ${s}`);
    } catch (e) { fail("Public catalog", e.message); }

    await ctx.close();
  }

  await browser.close();

  // ══ Summary ═══════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(64));
  console.log("RESULTS");
  console.log("═".repeat(64));
  const passed  = results.filter(r => r.ok === true).length;
  const failed  = results.filter(r => r.ok === false).length;
  const skipped = results.filter(r => r.ok === null).length;
  for (const r of results) {
    const icon = r.ok === true ? "✅" : r.ok === false ? "❌" : "⏭️";
    console.log(`${icon} ${r.name}${r.reason ? ` — ${r.reason}` : ""}`);
  }
  console.log(`\n${passed} passed · ${failed} failed · ${skipped} skipped`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(e => { console.error("Fatal:", e); process.exit(1); });
