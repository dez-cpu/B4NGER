const DOMAINS = new Set(["spaceglide.net", "kassakitty.com", "janna1v9.com"]);
const RESERVED = new Set(["dez", "abuse", "postmaster"]);
const HOUR = 60 * 60 * 1000;

function cors() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
  };
}
function parseAddress(raw) {
  const address = String(raw || "").toLowerCase().trim();
  const at = address.lastIndexOf("@");
  if (at < 1) return null;
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  if (!DOMAINS.has(domain) || RESERVED.has(local)) return null;
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/.test(local)) return null;
  return address;
}
async function human(token, ip, env) {
  if (!token || !env.TURNSTILE_SECRET) return false;
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip || "" }),
  });
  const data = await response.json();
  return data.success === true;
}
async function ready(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS claims (
    mailbox TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`).run();
}
async function sweep(env) {
  const now = Date.now();
  await env.DB.prepare(
    `DELETE FROM letters WHERE mailbox IN (SELECT mailbox FROM claims WHERE expires_at <= ?)`,
  ).bind(now).run();
  await env.DB.prepare(`DELETE FROM claims WHERE expires_at <= ?`).bind(now).run();
  await env.DB.prepare(
    `DELETE FROM letters WHERE received_at < ? AND mailbox NOT IN (SELECT mailbox FROM claims)`,
  ).bind(now - HOUR).run();
}

export default {
  async email(message, env) {
    const to = String(message.to || "").toLowerCase().trim();
    if (!parseAddress(to)) return;
    await ready(env);
    await sweep(env);
    const raw = await new Response(message.raw).text();
    const body = raw.split(/\r?\n\r?\n/).slice(1).join("\n\n").slice(0, 100000);
    await env.DB.prepare(
      `INSERT INTO letters (id, mailbox, sender, subject, body, received_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      to,
      message.from || "",
      message.headers.get("subject") || "(no subject)",
      body,
      Date.now(),
    ).run();
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors();
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    await ready(env);
    await sweep(env);
    if (url.pathname === "/claim" && request.method === "POST") {
      const payload = await request.json().catch(() => ({}));
      const address = parseAddress(payload.address);
      if (!address) return Response.json({ error: "bad address" }, { status: 400, headers });
      const ok = await human(payload.token, request.headers.get("CF-Connecting-IP"), env);
      if (!ok) return Response.json({ error: "captcha" }, { status: 401, headers });
      const token = crypto.randomUUID();
      const now = Date.now();
      const expiresAt = now + HOUR;
      await env.DB.prepare(
        `INSERT INTO claims (mailbox, token, expires_at) VALUES (?, ?, ?)
         ON CONFLICT(mailbox) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
         WHERE claims.expires_at <= ?`,
      ).bind(address, token, expiresAt, now).run();
      const row = await env.DB.prepare(
        `SELECT token, expires_at FROM claims WHERE mailbox = ?`,
      ).bind(address).first();
      if (!row || row.token !== token) return Response.json({ error: "taken" }, { status: 409, headers });
      await env.DB.prepare(`DELETE FROM letters WHERE mailbox = ? AND received_at < ?`).bind(address, now).run();
      return Response.json({ token, expiresAt: row.expires_at }, { headers });
    }
    if (url.pathname === "/inbox") {
      const address = parseAddress(url.searchParams.get("address"));
      const token = url.searchParams.get("token") || "";
      if (!address) return Response.json({ letters: [] }, { headers });
      const row = await env.DB.prepare(
        `SELECT token, expires_at FROM claims WHERE mailbox = ?`,
      ).bind(address).first();
      if (!row || row.token !== token || row.expires_at <= Date.now()) {
        return Response.json({ error: "reserved" }, { status: 403, headers });
      }
      const { results } = await env.DB.prepare(
        `SELECT id, sender, subject, body, received_at FROM letters
         WHERE mailbox = ? AND received_at >= ?
         ORDER BY received_at DESC LIMIT 50`,
      ).bind(address, row.expires_at - HOUR).all();
      return Response.json({ letters: results || [] }, { headers });
    }
    return Response.json({ ok: true }, { headers });
  },
  async scheduled(event, env, ctx) {
    await ready(env);
    await sweep(env);
  },
};
