// Portal status (GET) and sign out (DELETE). Signing in happens through QuickBooks (/api/qb-connect).
import { configured, qbConnected, cookie } from "./_qb.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    return res.status(200).json({ configured: configured(), qbConnected: qbConnected(req) });
  }
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", [cookie("rc_qb", "", 0), cookie("rc_auth", "", 0)]);
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ ok: false });
}
