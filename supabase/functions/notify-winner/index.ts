// notify-winner — server-side winner notification
// Called by the seller right after close_auction(). Verifies everything with the
// service role, so the client cannot fake a winner, an amount or a recipient.
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") || "";
const MAIL_FROM = Deno.env.get("MAIL_FROM") || "Antika <onboarding@resend.dev>";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const svc = (path: string, init: RequestInit = {}) =>
  fetch(`${SB_URL}${path}`, {
    ...init,
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "auth_required" }, 401);

  // 1) who is calling?
  const uRes = await fetch(`${SB_URL}/auth/v1/user`, {
    headers: { apikey: ANON, Authorization: auth },
  });
  if (!uRes.ok) return json({ error: "auth_required" }, 401);
  const user = await uRes.json();

  let auctionId = "";
  try {
    auctionId = (await req.json()).auction_id || "";
  } catch (_) {
    return json({ error: "bad_request" }, 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(auctionId)) return json({ error: "bad_auction_id" }, 400);

  // 2) the auction must be closed by its own seller, with a winner, once
  const aRes = await svc(`/rest/v1/auctions?id=eq.${auctionId}&select=*`);
  const rows = await aRes.json();
  const a = rows && rows[0];
  if (!a) return json({ error: "not_found" }, 404);
  if (a.seller_id !== user.id) return json({ error: "not_owner" }, 403);
  if (a.status !== "accepted") return json({ error: "not_accepted" }, 409);
  if (!a.winner_id) return json({ error: "no_winner" }, 409);
  if (a.winner_notified_at) return json({ sent: false, reason: "already_notified" });

  // 3) winner email comes from the profiles table, server side only
  const pRes = await svc(`/rest/v1/profiles?id=eq.${a.winner_id}&select=email,full_name`);
  const prof = (await pRes.json())[0];
  if (!prof || !prof.email) return json({ sent: false, reason: "no_email" });

  const masked = prof.email.replace(/^(.).*@/, "$1***@");
  const money = `${Number(a.highest_bid).toLocaleString("en-US")} ${a.currency === "USD" ? "USD" : "EGP"}`;
  const subject = `مبروك! كسبت مزاد «${a.title}»`;
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#14100c">
    <h2 style="color:#7c2b2b">مبروك ${prof.full_name || ""}</h2>
    <p>كسبت مزاد <b>«${a.title}»</b> بسعر <b>${money}</b>.</p>
    <p>كمّل إجراءات الدفع والتسليم من حسابك على أنتيكا، وتواصل مع البائع لتحديد الاستلام.</p>
    <p style="color:#8a7d6b;font-size:13px">أنتيكا — مزاد التحف والانتيكات</p>
  </div>`;

  let sent = false, reason = "";
  if (!RESEND_KEY) {
    reason = "email_not_configured";
  } else {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: MAIL_FROM, to: [prof.email], subject, html }),
    });
    sent = r.ok;
    if (!r.ok) reason = `resend_${r.status}`;
  }

  // 4) only stamp the auction when the mail really went out, so enabling email
  //    later can still notify this winner once (and a retry cannot spam them)
  if (sent) {
    await svc(`/rest/v1/auctions?id=eq.${auctionId}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ winner_notified_at: new Date().toISOString() }),
    });
  }

  return json({ sent, reason, to: masked });
});
