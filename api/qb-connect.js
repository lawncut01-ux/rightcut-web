// Starts the "Connect QuickBooks" sign-in.
import crypto from "node:crypto";
import { loggedIn, cookie } from "./_qb.js";

export default async function handler(req, res) {
  if (!loggedIn(req)) return res.redirect(302, "/camila");
  const state = crypto.randomBytes(16).toString("hex");
  const url = "https://appcenter.intuit.com/connect/oauth2?" + new URLSearchParams({
    client_id: process.env.QB_CLIENT_ID || "",
    response_type: "code",
    scope: "com.intuit.quickbooks.accounting",
    redirect_uri: process.env.QB_REDIRECT_URI || "",
    state,
  });
  res.setHeader("Set-Cookie", cookie("rc_state", state, 600));
  return res.redirect(302, url);
}
