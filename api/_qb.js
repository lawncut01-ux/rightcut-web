// Shared helpers for the /camila invoice texting portal (files starting with _ are not deployed as routes).
// Vercel env vars needed: QB_CLIENT_ID, QB_CLIENT_SECRET. Optional: QB_REDIRECT_URI, SESSION_SECRET, QB_ENV=sandbox.
// Signing in with QuickBooks is the login: no QuickBooks session cookie = no access.
import crypto from "node:crypto";

const KEY = () => crypto.createHash("sha256").update("rc-portal:" + String(process.env.SESSION_SECRET || process.env.QB_CLIENT_SECRET || "")).digest();

export function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", KEY(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}

export function unseal(str) {
  try {
    const b = Buffer.from(String(str || ""), "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", KEY(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
  } catch { return null; }
}

export function cookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach((p) => {
    const i = p.indexOf("=");
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

export function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function configured() {
  return !!(process.env.QB_CLIENT_ID && process.env.QB_CLIENT_SECRET);
}

export function redirectUri(req) {
  if (process.env.QB_REDIRECT_URI) return process.env.QB_REDIRECT_URI;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "rightcutlawncare.com").split(",")[0].trim();
  return `https://${host}/api/qb-callback`;
}

export function qbConnected(req) {
  if (!configured()) return false;
  const s = unseal(cookies(req).rc_qb);
  return !!(s && s.rt && s.realm);
}

const SANDBOX = () => process.env.QB_ENV === "sandbox";
export const apiBase = () => (SANDBOX() ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com");
// OAuth endpoints come from Intuit's discovery document, with known defaults as a fallback.
const DISCOVERY = () => (SANDBOX()
  ? "https://developer.api.intuit.com/.well-known/openid_sandbox_configuration"
  : "https://developer.api.intuit.com/.well-known/openid_configuration");
let endpoints = null;
export async function oauthEndpoints() {
  if (endpoints && endpoints.at > Date.now() - 864e5) return endpoints;
  const fallback = { auth: "https://appcenter.intuit.com/connect/oauth2", token: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer" };
  try {
    const r = await fetch(DISCOVERY(), { headers: { Accept: "application/json" } });
    const j = await r.json();
    endpoints = { auth: j.authorization_endpoint || fallback.auth, token: j.token_endpoint || fallback.token, at: Date.now() };
  } catch { endpoints = { ...fallback, at: Date.now() - 864e5 + 3e5 }; }
  return endpoints;
}

export class AuthError extends Error {}

async function tokenCall(params) {
  const basic = Buffer.from(`${process.env.QB_CLIENT_ID}:${process.env.QB_CLIENT_SECRET}`).toString("base64");
  const { token } = await oauthEndpoints();
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    let r;
    try {
      r = await fetch(token, {
        method: "POST",
        headers: { Authorization: `Basic ${basic}`, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params).toString(),
      });
    } catch (e) { last = e; continue; } // network error: retry once
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    console.error("QBO token error", JSON.stringify({ status: r.status, intuit_tid: r.headers && r.headers.get ? r.headers.get("intuit_tid") : null, error: j.error || null }));
    if (r.status >= 500) { last = new Error(`token ${r.status}`); continue; } // server error: retry once
    // invalid_grant (expired/revoked refresh token) and other 4xx: the user must reconnect
    throw new AuthError(j.error_description || j.error || `token ${r.status}`);
  }
  throw last || new Error("token request failed");
}

export async function exchangeCode(code, redirect_uri) {
  return tokenCall({ grant_type: "authorization_code", code, redirect_uri });
}

// Returns a fresh QuickBooks session {at, rt, realm, exp} and sets the updated cookie on res.
export async function qbSession(req, res) {
  const s = unseal(cookies(req).rc_qb);
  if (!s || !s.rt || !s.realm) return null;
  if (s.at && s.exp > Date.now() + 60000) return s;
  const t = await tokenCall({ grant_type: "refresh_token", refresh_token: s.rt });
  const next = { at: t.access_token, rt: t.refresh_token || s.rt, realm: s.realm, exp: Date.now() + (t.expires_in || 3600) * 1000 };
  res.setHeader("Set-Cookie", cookie("rc_qb", seal(next), 60 * 60 * 24 * 100));
  return next;
}

export async function qbGet(s, path) {
  const r = await fetch(`${apiBase()}/v3/company/${s.realm}${path}`, {
    headers: { Authorization: `Bearer ${s.at}`, Accept: "application/json" },
  });
  const j = await r.json().catch(() => ({}));
  const tid = r.headers && r.headers.get ? r.headers.get("intuit_tid") : null;
  if (!r.ok) {
    // Logged to Vercel function logs for troubleshooting with Intuit support (intuit_tid identifies the request).
    console.error("QBO API error", JSON.stringify({ status: r.status, intuit_tid: tid, path: path.split("?")[0], fault: j.Fault || null }));
  }
  if (r.status === 401) throw new AuthError("QuickBooks authorization expired");
  if (!r.ok) throw new Error((j.Fault && j.Fault.Error && j.Fault.Error[0] && (j.Fault.Error[0].Detail || j.Fault.Error[0].Message)) || `QuickBooks ${r.status}`);
  return j;
}

export const qbQuery = (s, q) => qbGet(s, `/query?minorversion=75&query=${encodeURIComponent(q)}`);
