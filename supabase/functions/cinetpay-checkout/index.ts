import { createClient } from "npm:@supabase/supabase-js@2";
import { PLAN_PRICES, corsHeaders, json } from "../_shared/plans.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Non authentifié" }, 401);

    const { plan, months = 1, returnUrl } = await req.json();
    const m = Number(months);
    if (!PLAN_PRICES[plan] || ![1, 3, 12].includes(m)) return json({ error: "Forfait invalide" }, 400);
    if (typeof returnUrl !== "string" || !/^https?:\/\//.test(returnUrl)) return json({ error: "URL invalide" }, 400);

    const apikey = Deno.env.get("CINETPAY_API_KEY");
    const siteId = Deno.env.get("CINETPAY_SITE_ID");
    if (!apikey || !siteId) return json({ error: "Paiement pas encore configuré" }, 503);

    const amount = PLAN_PRICES[plan] * m;
    const transactionId = `VTC${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error: insErr } = await admin.from("subscription_payments").insert({
      user_id: user.id, transaction_id: transactionId, plan, months: m, amount,
    });
    if (insErr) throw insErr;

    const res = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey, site_id: siteId, transaction_id: transactionId, amount, currency: "XOF",
        description: `VTC Manager forfait ${plan} ${m} mois`,
        notify_url: `${url}/functions/v1/cinetpay-webhook`,
        return_url: returnUrl, channels: "ALL", lang: "fr",
        customer_email: user.email,
      }),
    });
    const data = await res.json();
    if (data.code !== "201" || !data.data?.payment_url) {
      console.error("CinetPay error", data);
      return json({ error: data.description || data.message || "Erreur CinetPay" }, 502);
    }
    return json({ payment_url: data.data.payment_url, transaction_id: transactionId });
  } catch (e) {
    console.error(e);
    return json({ error: "Erreur serveur" }, 500);
  }
});
