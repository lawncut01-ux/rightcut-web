// QuickBooks sends the user back here after login. Add https://rightcutlawncare.com/api/qb-callback as a Redirect URI in the Intuit app.
import { configured, cookies, cookie, seal, exchangeCode, redirectUri } from "./_qb.js";

export default async function handler(req, res) {
  if (!configured()) return res.redirect(302, "/camila");
  const { code, state, realmId, error } = req.query || {};
  if (error || !code || !realmId || !state || state !== cookies(req).rc_state) {
    return res.redirect(302, "/camila?qb=error");
  }
  try {
    const t = await exchangeCode(String(code), redirectUri(req));
    const s = { at: t.access_token, rt: t.refresh_token, realm: String(realmId), exp: Date.now() + (t.expires_in || 3600) * 1000 };
    res.setHeader("Set-Cookie", [cookie("rc_qb", seal(s), 60 * 60 * 24 * 100), cookie("rc_state", "", 0)]);
    return res.redirect(302, "/camila?qb=connected");
  } catch {
    return res.redirect(302, "/camila?qb=error");
  }
}
