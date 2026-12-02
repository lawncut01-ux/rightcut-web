// Returns unpaid QuickBooks invoices with the customer's first name, phone and the invoice's online link.
import { configured, qbSession, qbQuery, qbGet, AuthError, cookie } from "./_qb.js";

const firstName = (c) => (c.GivenName || String(c.DisplayName || "").split(/\s+/)[0] || "").trim();
const phoneOf = (c) => (c.Mobile && c.Mobile.FreeFormNumber) || (c.PrimaryPhone && c.PrimaryPhone.FreeFormNumber) || "";

async function mapLimit(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!configured()) return res.status(503).json({ ok: false, error: "setup" });
  try {
    const s = await qbSession(req, res);
    if (!s) return res.status(409).json({ ok: false, error: "connect" });
    const [inv, cus] = await Promise.all([
      qbQuery(s, "select * from Invoice where Balance > '0' ORDERBY DueDate MAXRESULTS 300"),
      qbQuery(s, "select * from Customer MAXRESULTS 1000"),
    ]);
    const customers = {};
    ((cus.QueryResponse && cus.QueryResponse.Customer) || []).forEach((c) => { customers[c.Id] = c; });
    const list = (inv.QueryResponse && inv.QueryResponse.Invoice) || [];
    const links = await mapLimit(list, 8, async (v) => {
      try {
        const one = await qbGet(s, `/invoice/${v.Id}?minorversion=75&include=invoiceLink`);
        return (one.Invoice && one.Invoice.InvoiceLink) || "";
      } catch { return ""; }
    });
    const today = new Date().toISOString().slice(0, 10);
    const invoices = list.map((v, i) => {
      const c = customers[v.CustomerRef && v.CustomerRef.value] || {};
      return {
        id: v.Id,
        num: v.DocNumber || v.Id,
        customer: (v.CustomerRef && v.CustomerRef.name) || c.DisplayName || "",
        first: firstName(c) || String((v.CustomerRef && v.CustomerRef.name) || "").split(/\s+/)[0],
        phone: phoneOf(c),
        balance: Number(v.Balance || 0),
        due: v.DueDate || "",
        overdue: !!(v.DueDate && v.DueDate < today),
        link: links[i],
      };
    });
    return res.status(200).json({ ok: true, invoices, syncedAt: new Date().toISOString() });
  } catch (e) {
    if (e instanceof AuthError) {
      // Token expired or access revoked: clear it so the page asks to sign in with QuickBooks again.
      res.setHeader("Set-Cookie", cookie("rc_qb", "", 0));
      return res.status(409).json({ ok: false, error: "reconnect" });
    }
    return res.status(502).json({ ok: false, error: String(e.message || e) });
  }
}
