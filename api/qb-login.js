// PIN login for /camila. POST {pin} → sets rc_auth cookie. GET → status.
import crypto from "node:crypto";
import { configured, loggedIn, seal, cookie, cookies, unseal } from "./_qb.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    const qb = unseal(cookies(req).rc_qb);
    return res.status(200).json({ configured: configured(), loggedIn: loggedIn(req), qbConnected: !!(qb && qb.rt) });
  }
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", [cookie("rc_auth", "", 0), cookie("rc_qb", "", 0)]);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!configured()) return res.status(503).json({ ok: false, error: "Portal not set up yet" });
  const pin = String((req.body && req.body.pin) || "");
  const want = String(process.env.PORTAL_PIN);
  const a = crypto.createHash("sha256").update(pin).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    await new Promise((r) => setTimeout(r, 800));
    return res.status(401).json({ ok: false, error: "Wrong PIN" });
  }
  res.setHeader("Set-Cookie", cookie("rc_auth", seal({ ok: true, exp: Date.now() + 30 * 864e5 }), 30 * 86400));
  return res.status(200).json({ ok: true });
}
