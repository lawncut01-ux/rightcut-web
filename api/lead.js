// Sends website sign-ups to Telegram. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const d = req.body || {};
  const t = (s) => String(s ?? "").trim().slice(0, 300);
  if (!t(d.name) || !t(d.phone)) return res.status(400).json({ ok: false });
  const text = ["🌱 Nuevo lead – Right Cut", "👤 " + t(d.name), "📞 " + t(d.phone), "✉️ " + t(d.email), "📍 " + t(d.address), "🗓 " + t(d.plan), "🔑 Gate: " + (t(d.gate) || "-"), "📝 " + (t(d.notes) || "-")].join("\n");
  const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }) });
  const j = await r.json().catch(() => ({})); return res.status(r.ok ? 200 : 502).json({ ok: r.ok, error: j.description });
}
