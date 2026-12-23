const SESSION_SECONDS = 8 * 60 * 60;
const PBKDF2_ROUNDS = 100000;
const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return {};
  const ownOrigin = new URL(request.url).origin;
  const allowed = new Set((env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean));
  allowed.add(ownOrigin);
  if (!allowed.has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
  };
}

function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return "";
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function sha256(text) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

async function passwordHash(password, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g) || [], x => parseInt(x, 16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ROUNDS }, key, 256);
  return hex(bits);
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > 24000) throw new Error("Request is too large.");
  const data = text ? JSON.parse(text) : {};
  if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Invalid request.");
  return data;
}

async function adminSession(request, env) {
  const token = cookieValue(request, "ob_admin");
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare("SELECT expires_at FROM admin_sessions WHERE token_hash = ?").bind(tokenHash).first();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) {
    await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  await env.DB.prepare("UPDATE admin_sessions SET expires_at = ? WHERE token_hash = ?").bind(expiry, tokenHash).run();
  return { token, tokenHash, expiry };
}

async function newSession(env) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256(token);
  const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  await env.DB.prepare("INSERT INTO admin_sessions(token_hash, expires_at) VALUES(?, ?)").bind(tokenHash, expiry).run();
  return json({ ok: true }, 200, { "Set-Cookie": `ob_admin=${token}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax` });
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const isTrack = url.pathname === "/api/track";
  const cors = isTrack
    ? { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }
    : corsHeaders(request, env);
  if (cors === null) return json({ error: "Origin is not allowed." }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors || {} });
  const response = async (data, status = 200, headers = {}) => json(data, status, { ...(cors || {}), ...headers });

  if (request.method === "GET" && url.pathname === "/api/status") {
    const admin = await env.DB.prepare("SELECT 1 AS ok FROM admins WHERE id = 1").first();
    return response({ admin_configured: !!admin, authenticated: !!(await adminSession(request, env)) });
  }

  if (request.method === "POST" && url.pathname === "/api/setup") {
    let body; try { body = await readBody(request); } catch (e) { return response({ error: e.message || "Invalid request." }, 400); }
    const password = String(body.password || "");
    if (password.length < 10 || password.length > 256) return response({ error: "Use a password between 10 and 256 characters." }, 400);
    const existing = await env.DB.prepare("SELECT 1 AS ok FROM admins WHERE id = 1").first();
    if (existing) return response({ error: "Admin access is already set up. Sign in instead." }, 409);
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(password, salt);
    try {
      await env.DB.prepare("INSERT INTO admins(id, salt, password_hash, created_at) VALUES(1, ?, ?, ?)").bind(salt, hash, new Date().toISOString()).run();
    } catch {
      return response({ error: "Admin access was just created. Sign in instead." }, 409);
    }
    return newSession(env);
  }

  if (request.method === "POST" && url.pathname === "/api/login") {
    let body; try { body = await readBody(request); } catch (e) { return response({ error: e.message || "Invalid request." }, 400); }
    const password = String(body.password || "");
    const row = await env.DB.prepare("SELECT salt, password_hash FROM admins WHERE id = 1").first();
    if (!row || !equal(await passwordHash(password, row.salt), row.password_hash)) return response({ error: "That password did not match." }, 401);
    return newSession(env);
  }

  if (request.method === "POST" && url.pathname === "/api/logout") {
    const session = await adminSession(request, env);
    if (session) await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(session.tokenHash).run();
    return response({ ok: true }, 200, { "Set-Cookie": "ob_admin=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax" });
  }

  if (request.method === "GET" && url.pathname === "/api/admin/leads") {
    if (!await adminSession(request, env)) return response({ error: "Please sign in again." }, 401);
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS lead_contacts (flow_id TEXT PRIMARY KEY, phone TEXT NOT NULL DEFAULT '')").run();
    const rows = await env.DB.prepare("SELECT leads.*, COALESCE(lead_contacts.phone, '') AS phone FROM leads LEFT JOIN lead_contacts ON leads.flow_id=lead_contacts.flow_id ORDER BY leads.updated_at DESC LIMIT 5000").all();
    return response({ leads: rows.results || [] });
  }

  if (request.method === "POST" && url.pathname === "/api/track") {
    let body; try { body = await readBody(request); } catch (e) { return response({ error: e.message || "Invalid request." }, 400); }
    const flowId = String(body.flow_id || "").slice(0, 80);
    if (!flowId) return response({ error: "Missing flow id." }, 400);
    const allowedSteps = new Set(["welcome", "details", "platform", "guide", "social", "done", "access"]);
    const step = String(body.current_step || "welcome");
    if (!allowedSteps.has(step)) return response({ error: "Invalid step." }, 400);
    const phone = String(body.phone || "").trim();
    if (phone && (!/^[+()\d\s-]{7,22}$/.test(phone) || phone.replace(/\D/g, "").length < 7)) return response({ error: "Invalid phone number." }, 400);
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS lead_contacts (flow_id TEXT PRIMARY KEY, phone TEXT NOT NULL DEFAULT '')").run();
    if (phone) await env.DB.prepare("INSERT INTO lead_contacts(flow_id,phone) VALUES(?,?) ON CONFLICT(flow_id) DO UPDATE SET phone=excluded.phone").bind(flowId,phone).run();
    const now = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO leads(flow_id,name,city,platform,platform_label,topic,topic_label,current_step,social_youtube,social_instagram,social_whatsapp,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(flow_id) DO UPDATE SET name=excluded.name,city=excluded.city,platform=excluded.platform,platform_label=excluded.platform_label,topic=excluded.topic,topic_label=excluded.topic_label,current_step=excluded.current_step,social_youtube=excluded.social_youtube,social_instagram=excluded.social_instagram,social_whatsapp=excluded.social_whatsapp,updated_at=excluded.updated_at`)
      .bind(flowId,String(body.name||"").slice(0,120),String(body.city||"").slice(0,120),String(body.platform||"").slice(0,40),String(body.platform_label||"").slice(0,80),String(body.topic||"").slice(0,60),String(body.topic_label||"").slice(0,120),step,body.social_youtube?1:0,body.social_instagram?1:0,body.social_whatsapp?1:0,now,now).run();
    return response({ ok: true });
  }

  return response({ error: "Not found." }, 404);
}

async function serveAsset(request, env) {
  const res = await env.ASSETS.fetch(request);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    if (url.pathname === "/") return serveAsset(new Request(new URL("/dashboard.html", request.url), request), env);
    return serveAsset(request, env);
  },
};
