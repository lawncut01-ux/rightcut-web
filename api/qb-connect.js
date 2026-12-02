// "Sign in with QuickBooks": sends the user to Intuit to log in and approve access.
import crypto from "node:crypto";
import { configured, cookie, redirectUri, oauthEndpoints } from "./_qb.js";

export default async function handler(req, res) {
  if (!configured()) return res.redirect(302, "/camila");
  const state = crypto.randomBytes(16).toString("hex");
  const { auth } = await oauthEndpoints();
  const url = auth + "?" + new URLSearchParams({
    client_id: process.env.QB_CLIENT_ID,
    response_type: "code",
    scope: "com.intuit.quickbooks.accounting",
    redirect_uri: redirectUri(req),
    state,
  });
  res.setHeader("Set-Cookie", cookie("rc_state", state, 600));
  return res.redirect(302, url);
}
