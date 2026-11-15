#!/usr/bin/env node
/**
 * Stripe stand-in for local end-to-end tests. NOT Stripe, NOT for production.
 *
 * It answers the small part of the Stripe API that Pretty Please uses, keeps
 * everything in memory, serves fake hosted pages for Checkout and Connect
 * onboarding, and sends signed webhooks exactly the way Stripe does, so the
 * app's real Stripe SDK and webhook verification run unchanged.
 *
 *   STRIPE_STAND_IN_PORT=12111 \
 *   WEBHOOK_URL=http://localhost:3100/api/stripe/webhook WEBHOOK_SECRET=whsec_local \
 *   CONNECT_WEBHOOK_SECRET=whsec_local_connect node tools/stripe-stand-in/server.mjs
 *
 * Point the app at it with STRIPE_API_BASE=http://127.0.0.1:12111.
 * Test controls (no Stripe equivalent) live under /_test/.
 */
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.STRIPE_STAND_IN_PORT ?? 12111);
const BASE = process.env.STRIPE_STAND_IN_URL ?? `http://127.0.0.1:${PORT}`;
const WEBHOOK_URL = process.env.WEBHOOK_URL ?? "http://localhost:3100/api/stripe/webhook";
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "whsec_local";
const CONNECT_WEBHOOK_SECRET = process.env.CONNECT_WEBHOOK_SECRET ?? WEBHOOK_SECRET;
const API_VERSION = "2025-10-29.clover";

const db = {
  accounts: new Map(),
  sessions: new Map(),
  paymentIntents: new Map(),
  charges: new Map(),
  refunds: new Map(),
  customers: new Map(),
  paymentMethods: new Map(),
  setupIntents: new Map(),
  subscriptions: new Map(),
  invoices: new Map(),
  products: new Map(),
  payouts: new Map(),
  events: [],
};

const now = () => Math.floor(Date.now() / 1000);
const id = (prefix) => `${prefix}_${crypto.randomBytes(12).toString("hex")}`;
const MONTH = 30 * 86400;

// ---- form decoding (Stripe SDK sends application/x-www-form-urlencoded with a[b][0]=c keys)
function setDeep(obj, path, value) {
  let cur = obj;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i];
    const nextIsIndex = /^\d+$/.test(path[i + 1]);
    if (cur[k] === undefined) cur[k] = nextIsIndex ? [] : {};
    cur = cur[k];
  }
  cur[path[path.length - 1]] = value;
}
function decodeForm(body) {
  const out = {};
  for (const [k, v] of new URLSearchParams(body)) {
    const path = k.replace(/\]/g, "").split("[");
    setDeep(out, path, v);
  }
  return out;
}
const num = (v) => (v === undefined || v === "" ? undefined : Number(v));
const bool = (v) => v === true || v === "true";

// ---- webhooks
function sign(payload, secret) {
  const t = now();
  const sig = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return `t=${t},v1=${sig}`;
}
async function emit(type, object, account) {
  const event = {
    id: id("evt"),
    object: "event",
    api_version: API_VERSION,
    created: now(),
    type,
    livemode: false,
    pending_webhooks: 1,
    data: { object: structuredClone(object) },
    ...(account ? { account } : {}),
  };
  db.events.push(event);
  const payload = JSON.stringify(event);
  const secret = account ? CONNECT_WEBHOOK_SECRET : WEBHOOK_SECRET;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": sign(payload, secret) },
        body: payload,
      });
      event.delivered = res.status;
      if (res.ok) return event;
    } catch (e) {
      event.delivered = String(e);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return event;
}

// ---- objects
function accountObject(a) {
  return a;
}
function newAccount(params) {
  const a = {
    id: id("acct"),
    object: "account",
    type: params.type ?? "express",
    country: params.country ?? "US",
    email: params.email ?? null,
    charges_enabled: false,
    payouts_enabled: false,
    details_submitted: false,
    business_profile: params.business_profile ?? {},
    capabilities: { card_payments: "inactive", transfers: "inactive" },
    requirements: {
      currently_due: ["external_account", "individual.dob.day", "tos_acceptance.date"],
      eventually_due: [],
      past_due: [],
      disabled_reason: "requirements.past_due",
    },
    metadata: params.metadata ?? {},
    created: now(),
  };
  db.accounts.set(a.id, a);
  return a;
}
function sessionObject(s) {
  const { _internal, ...rest } = s;
  return rest;
}
function subscriptionObject(sub) {
  return sub;
}
function makeInvoice(sub, amount, status, reason) {
  const inv = {
    id: id("in"),
    object: "invoice",
    customer: sub.customer,
    status,
    amount_due: amount,
    amount_paid: status === "paid" ? amount : 0,
    amount_remaining: status === "paid" ? 0 : amount,
    currency: "usd",
    billing_reason: reason,
    hosted_invoice_url: `${BASE}/invoice/${"x"}`,
    invoice_pdf: null,
    number: `PP-${String(db.invoices.size + 1).padStart(4, "0")}`,
    period_start: sub.items.data[0].current_period_start,
    period_end: sub.items.data[0].current_period_end,
    created: now(),
    attempt_count: status === "paid" ? 1 : 1,
    parent: { type: "subscription_details", subscription_details: { subscription: sub.id, metadata: sub.metadata } },
    lines: { object: "list", data: [{ amount, description: "Pretty Please Pro", period: { start: sub.items.data[0].current_period_start, end: sub.items.data[0].current_period_end } }] },
  };
  inv.hosted_invoice_url = `${BASE}/invoice/${inv.id}`;
  db.invoices.set(inv.id, inv);
  sub.latest_invoice = inv.id;
  return inv;
}
function setPeriod(sub, start, end) {
  sub.items.data[0].current_period_start = start;
  sub.items.data[0].current_period_end = end;
}

// ---- API routes
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern: new RegExp(`^${pattern}$`), handler });
const err = (status, message, type = "invalid_request_error", code) => ({ status, body: { error: { type, message, ...(code ? { code } : {}) } } });
const notFound = (what, key) => err(404, `No such ${what}: '${key}'`, "invalid_request_error", "resource_missing");

route("POST", "/v1/accounts", (p) => accountObject(newAccount(p)));
route("GET", "/v1/accounts/(acct_\\w+)", (_p, [acct]) => db.accounts.get(acct) ?? notFound("account", acct));
route("POST", "/v1/account_links", (p) => {
  if (!db.accounts.has(p.account)) return notFound("account", p.account);
  const q = new URLSearchParams({ return_url: p.return_url, refresh_url: p.refresh_url });
  return { object: "account_link", created: now(), expires_at: now() + 300, url: `${BASE}/connect/onboard/${p.account}?${q}` };
});
route("POST", "/v1/accounts/(acct_\\w+)/login_links", (_p, [acct]) => {
  if (!db.accounts.has(acct)) return notFound("account", acct);
  return { object: "login_link", created: now(), url: `${BASE}/connect/dashboard/${acct}` };
});

route("POST", "/v1/products", (p) => {
  const prod = { id: id("prod"), object: "product", name: p.name, active: true, metadata: p.metadata ?? {}, created: now() };
  db.products.set(prod.id, prod);
  return prod;
});
route("GET", "/v1/products/(prod_\\w+)", (_p, [pid]) => db.products.get(pid) ?? notFound("product", pid));

route("POST", "/v1/customers", (p) => {
  const c = { id: id("cus"), object: "customer", email: p.email ?? null, name: p.name ?? null, metadata: p.metadata ?? {}, invoice_settings: { default_payment_method: null }, created: now() };
  db.customers.set(c.id, c);
  return c;
});
route("GET", "/v1/customers/(cus_\\w+)", (_p, [cid]) => db.customers.get(cid) ?? notFound("customer", cid));
route("POST", "/v1/customers/(cus_\\w+)", (p, [cid]) => {
  const c = db.customers.get(cid);
  if (!c) return notFound("customer", cid);
  if (p.invoice_settings?.default_payment_method) c.invoice_settings.default_payment_method = p.invoice_settings.default_payment_method;
  if (p.email) c.email = p.email;
  return c;
});
route("GET", "/v1/payment_methods/(pm_\\w+)", (_p, [pm]) => db.paymentMethods.get(pm) ?? notFound("payment_method", pm));

route("POST", "/v1/checkout/sessions", (p) => {
  const mode = p.mode ?? "payment";
  const lineItems = p.line_items ?? [];
  let amount = 0;
  for (const li of lineItems) amount += num(li.price_data?.unit_amount ?? 0) * num(li.quantity ?? 1);
  if (mode === "payment") {
    const pid = p.payment_intent_data ?? {};
    if (pid.transfer_data?.destination && !db.accounts.get(pid.transfer_data.destination)?.charges_enabled) {
      return err(400, "The destination account can't receive charges yet.", "invalid_request_error", "account_invalid");
    }
    if (num(pid.application_fee_amount) > amount) return err(400, "application_fee_amount must be less than the amount.");
  }
  if (mode === "subscription") {
    const te = num(p.subscription_data?.trial_end);
    if (te && te < now() + 2 * 86400 - 60) return err(400, "subscription_data[trial_end] must be at least 48 hours in the future.");
  }
  const expiresAt = num(p.expires_at) ?? now() + 86400;
  if (expiresAt < now() + 1800 - 5 || expiresAt > now() + 86400 + 5) return err(400, "expires_at must be between 30 minutes and 24 hours from now.");
  const s = {
    id: id("cs_test"),
    object: "checkout.session",
    mode,
    status: "open",
    payment_status: mode === "setup" ? "no_payment_required" : "unpaid",
    amount_total: mode === "setup" ? null : amount,
    currency: "usd",
    customer: p.customer ?? null,
    customer_email: p.customer_email ?? null,
    client_reference_id: p.client_reference_id ?? null,
    metadata: p.metadata ?? {},
    success_url: p.success_url,
    cancel_url: p.cancel_url,
    expires_at: expiresAt,
    payment_intent: null,
    subscription: null,
    setup_intent: null,
    url: null,
    created: now(),
    _internal: {
      lineItems,
      paymentIntentData: p.payment_intent_data ?? {},
      subscriptionData: p.subscription_data ?? {},
      setupIntentData: p.setup_intent_data ?? {},
    },
  };
  s.url = `${BASE}/pay/${s.id}`;
  db.sessions.set(s.id, s);
  return sessionObject(s);
});
route("GET", "/v1/checkout/sessions/(cs_test_\\w+)", (_p, [sid]) => {
  const s = db.sessions.get(sid);
  if (!s) return notFound("checkout.session", sid);
  if (s.status === "open" && s.expires_at <= now()) s.status = "expired";
  return sessionObject(s);
});
route("POST", "/v1/checkout/sessions/(cs_test_\\w+)/expire", async (_p, [sid]) => {
  const s = db.sessions.get(sid);
  if (!s) return notFound("checkout.session", sid);
  if (s.status !== "open") return err(400, `Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of "${s.status}".`);
  s.status = "expired";
  s.url = null;
  await emit("checkout.session.expired", sessionObject(s));
  return sessionObject(s);
});

route("GET", "/v1/payment_intents/(pi_\\w+)", (p, [pi]) => {
  const intent = db.paymentIntents.get(pi);
  if (!intent) return notFound("payment_intent", pi);
  const out = structuredClone(intent);
  const expand = [].concat(p.expand ?? []);
  if (expand.includes("latest_charge") && out.latest_charge) out.latest_charge = db.charges.get(out.latest_charge);
  return out;
});
route("GET", "/v1/setup_intents/(seti_\\w+)", (_p, [si]) => db.setupIntents.get(si) ?? notFound("setup_intent", si));

route("POST", "/v1/refunds", async (p) => {
  const intent = db.paymentIntents.get(p.payment_intent);
  if (!intent) return notFound("payment_intent", p.payment_intent);
  const charge = db.charges.get(intent.latest_charge);
  const remaining = charge.amount - charge.amount_refunded;
  const amount = num(p.amount) ?? remaining;
  if (amount <= 0 || amount > remaining) {
    return err(400, `Refund amount ($${(amount / 100).toFixed(2)}) is greater than unrefunded amount on charge ($${(remaining / 100).toFixed(2)})`, "invalid_request_error", "charge_already_refunded");
  }
  const r = {
    id: id("re"),
    object: "refund",
    amount,
    currency: "usd",
    charge: charge.id,
    payment_intent: intent.id,
    status: "succeeded",
    reason: p.reason ?? null,
    metadata: p.metadata ?? {},
    created: now(),
  };
  db.refunds.set(r.id, r);
  charge.amount_refunded += amount;
  charge.refunded = charge.amount_refunded === charge.amount;
  if (bool(p.refund_application_fee) && charge.application_fee_amount) {
    charge.application_fee_refunded = (charge.application_fee_refunded ?? 0) + Math.round((charge.application_fee_amount * amount) / charge.amount);
  }
  charge.refunds = { object: "list", data: [...(charge.refunds?.data ?? []), r] };
  await emit("refund.created", r);
  await emit("charge.refunded", charge);
  return r;
});
route("GET", "/v1/refunds/(re_\\w+)", (_p, [rid]) => db.refunds.get(rid) ?? notFound("refund", rid));

route("GET", "/v1/subscriptions/(sub_\\w+)", (_p, [sid]) => db.subscriptions.get(sid) ?? notFound("subscription", sid));
route("POST", "/v1/subscriptions/(sub_\\w+)", async (p, [sid]) => {
  const sub = db.subscriptions.get(sid);
  if (!sub) return notFound("subscription", sid);
  if (sub.status === "canceled") return err(400, "A canceled subscription can only update its cancellation_details and metadata.");
  if (p.cancel_at_period_end !== undefined) {
    sub.cancel_at_period_end = bool(p.cancel_at_period_end);
    sub.cancel_at = sub.cancel_at_period_end ? sub.items.data[0].current_period_end : null;
    sub.canceled_at = sub.cancel_at_period_end ? now() : null;
  }
  if (p.trial_end !== undefined && sub.status === "trialing") {
    const te = p.trial_end === "now" ? now() : num(p.trial_end);
    sub.trial_end = te;
    setPeriod(sub, sub.items.data[0].current_period_start, te);
  }
  if (p.default_payment_method) sub.default_payment_method = p.default_payment_method;
  if (p.metadata) sub.metadata = { ...sub.metadata, ...p.metadata };
  await emit("customer.subscription.updated", subscriptionObject(sub));
  return subscriptionObject(sub);
});
route("DELETE", "/v1/subscriptions/(sub_\\w+)", async (_p, [sid]) => {
  const sub = db.subscriptions.get(sid);
  if (!sub) return notFound("subscription", sid);
  sub.status = "canceled";
  sub.ended_at = now();
  sub.canceled_at = now();
  await emit("customer.subscription.deleted", subscriptionObject(sub));
  return subscriptionObject(sub);
});
route("GET", "/v1/invoices", (p) => {
  const data = [...db.invoices.values()].filter((i) => !p.customer || i.customer === p.customer).sort((a, b) => b.created - a.created);
  return { object: "list", data: data.slice(0, num(p.limit) ?? 10), has_more: false, url: "/v1/invoices" };
});
route("GET", "/v1/payouts", (p, _m, account) => {
  const data = [...db.payouts.values()].filter((x) => x._account === account).map(({ _account, ...x }) => x);
  return { object: "list", data: data.slice(0, num(p.limit) ?? 10), has_more: false, url: "/v1/payouts" };
});

// ---- Checkout completion (what a customer does on the hosted page)
async function completeSession(s, outcome) {
  if (s.status !== "open") return { error: `This checkout is ${s.status}.` };
  if (s.expires_at <= now()) {
    s.status = "expired";
    await emit("checkout.session.expired", sessionObject(s));
    return { error: "This checkout expired." };
  }
  const pm = { id: id("pm"), object: "payment_method", type: "card", card: { brand: "visa", last4: outcome === "decline" ? "0002" : "4242", exp_month: 12, exp_year: 2030 }, customer: s.customer };
  db.paymentMethods.set(pm.id, pm);

  if (s.mode === "payment") {
    if (outcome === "decline") {
      const pi = { id: id("pi"), object: "payment_intent", amount: s.amount_total, status: "requires_payment_method", metadata: s._internal.paymentIntentData.metadata ?? {}, last_payment_error: { message: "Your card was declined." } };
      db.paymentIntents.set(pi.id, pi);
      await emit("payment_intent.payment_failed", pi);
      return { error: "Your card was declined. Try another card." };
    }
    const pid = s._internal.paymentIntentData;
    const ch = {
      id: id("ch"),
      object: "charge",
      amount: s.amount_total,
      amount_captured: s.amount_total,
      amount_refunded: 0,
      application_fee_amount: num(pid.application_fee_amount) ?? null,
      currency: "usd",
      paid: true,
      refunded: false,
      status: "succeeded",
      transfer_data: pid.transfer_data ?? null,
      on_behalf_of: pid.on_behalf_of ?? null,
      payment_method_details: { type: "card", card: pm.card },
      created: now(),
    };
    const pi = {
      id: id("pi"),
      object: "payment_intent",
      amount: s.amount_total,
      amount_received: s.amount_total,
      currency: "usd",
      status: "succeeded",
      latest_charge: ch.id,
      application_fee_amount: ch.application_fee_amount,
      transfer_data: ch.transfer_data,
      metadata: pid.metadata ?? {},
      created: now(),
    };
    ch.payment_intent = pi.id;
    db.charges.set(ch.id, ch);
    db.paymentIntents.set(pi.id, pi);
    s.payment_intent = pi.id;
    s.status = "complete";
    s.payment_status = "paid";
    s.url = null;
    await emit("payment_intent.succeeded", pi);
    await emit("checkout.session.completed", sessionObject(s));
    return {};
  }

  if (s.mode === "setup") {
    const seti = { id: id("seti"), object: "setup_intent", status: "succeeded", customer: s.customer, payment_method: pm.id, metadata: s._internal.setupIntentData.metadata ?? {} };
    pm.customer = s.customer;
    db.setupIntents.set(seti.id, seti);
    s.setup_intent = seti.id;
    s.status = "complete";
    s.url = null;
    await emit("checkout.session.completed", sessionObject(s));
    return {};
  }

  // subscription
  if (outcome === "decline") return { error: "Your card was declined. Try another card." };
  let cus = s.customer ? db.customers.get(s.customer) : null;
  if (!cus) {
    cus = { id: id("cus"), object: "customer", email: s.customer_email, name: null, metadata: {}, invoice_settings: { default_payment_method: null }, created: now() };
    db.customers.set(cus.id, cus);
    s.customer = cus.id;
  }
  pm.customer = cus.id;
  cus.invoice_settings.default_payment_method = pm.id;
  const li = s._internal.lineItems[0];
  const amount = num(li.price_data.unit_amount);
  const trialEnd = num(s._internal.subscriptionData.trial_end);
  const start = now();
  const sub = {
    id: id("sub"),
    object: "subscription",
    customer: cus.id,
    status: trialEnd ? "trialing" : "active",
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    ended_at: null,
    trial_start: trialEnd ? start : null,
    trial_end: trialEnd ?? null,
    default_payment_method: pm.id,
    metadata: s._internal.subscriptionData.metadata ?? {},
    items: { object: "list", data: [{ id: id("si"), price: { id: id("price"), unit_amount: amount, currency: "usd", recurring: { interval: "month" }, product: li.price_data.product }, current_period_start: start, current_period_end: trialEnd ?? start + MONTH }] },
    latest_invoice: null,
    created: start,
  };
  db.subscriptions.set(sub.id, sub);
  const inv = makeInvoice(sub, trialEnd ? 0 : amount, "paid", "subscription_create");
  s.subscription = sub.id;
  s.status = "complete";
  s.payment_status = trialEnd ? "no_payment_required" : "paid";
  s.url = null;
  await emit("checkout.session.completed", sessionObject(s));
  await emit("customer.subscription.created", subscriptionObject(sub));
  await emit("invoice.paid", inv);
  return {};
}

// ---- hosted pages
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px system-ui,sans-serif;margin:0;background:#f6f8fa;color:#1a1f36}main{max-width:420px;margin:32px auto;background:#fff;padding:24px;border-radius:8px;box-shadow:0 1px 3px #0002}
h1{font-size:20px}.note{font-size:13px;color:#697386;background:#fff8e1;padding:8px;border-radius:6px}label{display:block;margin-top:12px;font-size:14px}input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #c1c9d2;border-radius:6px;font:inherit}
button{margin-top:16px;width:100%;padding:12px;border:0;border-radius:6px;background:#635bff;color:#fff;font:600 16px system-ui}button.alt{background:#fff;color:#c0123c;border:1px solid #c0123c}.err{color:#c0123c}a{color:#635bff}</style></head><body><main>${body}</main></body></html>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const money = (c) => `$${(c / 100).toFixed(2)}`;

function checkoutPage(s, error) {
  const li = s._internal.lineItems[0];
  const name = li?.price_data?.product_data?.name ?? "Pretty Please";
  const trialEnd = num(s._internal.subscriptionData.trial_end);
  const heading =
    s.mode === "setup" ? "Save a card" : s.mode === "subscription" ? `Subscribe to ${esc(name)}` : `Pay ${money(s.amount_total)}`;
  const detail =
    s.mode === "subscription"
      ? `${money(num(li.price_data.unit_amount))} per month${trialEnd ? `, first charge ${new Date(trialEnd * 1000).toDateString()}` : ""}`
      : s.mode === "payment"
        ? esc(name)
        : "For future subscription payments";
  const action = s.mode === "setup" ? "Save card" : s.mode === "subscription" ? (trialEnd ? "Start subscription" : "Subscribe") : "Pay";
  return page(
    "Checkout (local Stripe stand-in)",
    `<p class="note">Local Stripe stand-in for testing. No real card is charged.</p><h1>${heading}</h1><p>${detail}</p>
     ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
     <form method="post"><label>Card number<input name="card" value="4242 4242 4242 4242" autocomplete="off"></label>
     <button name="outcome" value="ok">${action}</button><button class="alt" name="outcome" value="decline">Use a card that declines</button></form>
     <p><a href="${esc(s.cancel_url)}">Back to Pretty Please</a></p>`,
  );
}

async function hosted(req, res, url, body) {
  let m;
  if ((m = url.pathname.match(/^\/pay\/(cs_test_\w+)$/))) {
    const s = db.sessions.get(m[1]);
    if (!s) return send(res, 404, page("Not found", "<h1>Checkout not found</h1>"), "text/html");
    if (req.method === "GET") {
      if (s.status !== "open") return send(res, 200, page("Checkout", `<h1>This checkout is ${esc(s.status)}</h1><p><a href="${esc(s.cancel_url)}">Back to Pretty Please</a></p>`), "text/html");
      return send(res, 200, checkoutPage(s), "text/html");
    }
    const form = decodeForm(body);
    const r = await completeSession(s, form.outcome === "decline" ? "decline" : "ok");
    if (r.error) return send(res, 200, checkoutPage(s, r.error), "text/html");
    const dest = s.success_url.replace("{CHECKOUT_SESSION_ID}", s.id);
    res.writeHead(303, { location: dest });
    return res.end();
  }
  if ((m = url.pathname.match(/^\/connect\/onboard\/(acct_\w+)$/))) {
    const a = db.accounts.get(m[1]);
    if (!a) return send(res, 404, page("Not found", "<h1>Account not found</h1>"), "text/html");
    const ret = url.searchParams.get("return_url");
    if (req.method === "GET") {
      return send(
        res,
        200,
        page(
          "Stripe Express onboarding (local stand-in)",
          `<p class="note">Local Stripe stand-in for testing. No real details are collected.</p><h1>Set up payouts</h1>
           <p>Stripe would ask for your legal name, date of birth, and the bank account for payouts here.</p>
           <form method="post"><label>Bank account (test)<input name="bank" value="000123456789"></label>
           <button name="finish" value="all">Finish setup</button><button class="alt" name="finish" value="later">Save and finish later</button></form>`,
        ),
        "text/html",
      );
    }
    const form = decodeForm(body);
    a.details_submitted = true;
    if (form.finish === "all") {
      a.charges_enabled = true;
      a.payouts_enabled = true;
      a.capabilities = { card_payments: "active", transfers: "active" };
      a.requirements = { currently_due: [], eventually_due: [], past_due: [], disabled_reason: null };
    } else {
      a.requirements = { currently_due: ["external_account"], eventually_due: [], past_due: [], disabled_reason: "requirements.past_due" };
    }
    await emit("account.updated", a, a.id);
    res.writeHead(303, { location: ret });
    return res.end();
  }
  if ((m = url.pathname.match(/^\/connect\/dashboard\/(acct_\w+)$/))) {
    return send(res, 200, page("Stripe Express dashboard (local stand-in)", `<h1>Stripe Express dashboard</h1><p>Payouts and balances for ${esc(m[1])} would show here.</p>`), "text/html");
  }
  if ((m = url.pathname.match(/^\/invoice\/(in_\w+)$/))) {
    const inv = db.invoices.get(m[1]);
    if (!inv) return send(res, 404, page("Not found", "<h1>Invoice not found</h1>"), "text/html");
    return send(res, 200, page(`Invoice ${inv.number}`, `<h1>Invoice ${esc(inv.number)}</h1><p>${money(inv.amount_paid)} paid · ${esc(inv.status)}</p>`), "text/html");
  }
  return null;
}

// ---- test controls
async function testControl(req, res, url, body) {
  const p = body ? JSON.parse(body) : {};
  let m;
  if (url.pathname === "/_test/state") return send(res, 200, {
    accounts: [...db.accounts.values()],
    sessions: [...db.sessions.values()].map(sessionObject),
    refunds: [...db.refunds.values()],
    subscriptions: [...db.subscriptions.values()],
    invoices: [...db.invoices.values()],
    events: db.events.map((e) => ({ id: e.id, type: e.type, account: e.account, delivered: e.delivered })),
  });
  if ((m = url.pathname.match(/^\/_test\/accounts\/(acct_\w+)\/(enable|disable)$/))) {
    const a = db.accounts.get(m[1]);
    const on = m[2] === "enable";
    Object.assign(a, { details_submitted: true, charges_enabled: on, payouts_enabled: on });
    a.requirements = on ? { currently_due: [], eventually_due: [], past_due: [], disabled_reason: null } : { currently_due: ["individual.verification.document"], eventually_due: [], past_due: ["individual.verification.document"], disabled_reason: "requirements.past_due" };
    await emit("account.updated", a, a.id);
    return send(res, 200, a);
  }
  if ((m = url.pathname.match(/^\/_test\/accounts\/(acct_\w+)\/payout$/))) {
    const po = { id: id("po"), object: "payout", amount: p.amount ?? 1000, currency: "usd", status: p.status ?? "paid", arrival_date: now() + 86400, created: now(), _account: m[1] };
    db.payouts.set(po.id, po);
    const { _account, ...out } = po;
    await emit(po.status === "paid" ? "payout.paid" : "payout.created", out, m[1]);
    return send(res, 200, out);
  }
  if ((m = url.pathname.match(/^\/_test\/subscriptions\/(sub_\w+)\/(renew|fail|recover|end)$/))) {
    const sub = db.subscriptions.get(m[1]);
    if (!sub) return send(res, 404, { error: "no subscription" });
    const amount = sub.items.data[0].price.unit_amount;
    const end = sub.items.data[0].current_period_end;
    if (m[2] === "renew") {
      setPeriod(sub, end, end + MONTH);
      sub.status = "active";
      sub.trial_end = sub.trial_end && sub.trial_end > now() ? sub.trial_end : sub.trial_end;
      const inv = makeInvoice(sub, amount, "paid", "subscription_cycle");
      await emit("invoice.paid", inv);
      await emit("customer.subscription.updated", sub);
    } else if (m[2] === "fail") {
      sub.status = "past_due";
      const inv = makeInvoice(sub, amount, "open", "subscription_cycle");
      await emit("invoice.payment_failed", inv);
      await emit("customer.subscription.updated", sub);
    } else if (m[2] === "recover") {
      const open = [...db.invoices.values()].find((i) => i.parent.subscription_details.subscription === sub.id && i.status === "open");
      if (open) Object.assign(open, { status: "paid", amount_paid: open.amount_due, amount_remaining: 0 });
      sub.status = "active";
      setPeriod(sub, now(), now() + MONTH);
      if (open) await emit("invoice.paid", open);
      await emit("customer.subscription.updated", sub);
    } else {
      sub.status = "canceled";
      sub.ended_at = now();
      await emit("customer.subscription.deleted", sub);
    }
    return send(res, 200, sub);
  }
  if ((m = url.pathname.match(/^\/_test\/sessions\/(cs_test_\w+)\/(pay|decline)$/))) {
    const s = db.sessions.get(m[1]);
    const r = await completeSession(s, m[2] === "pay" ? "ok" : "decline");
    return send(res, r.error ? 400 : 200, r.error ? r : sessionObject(s));
  }
  return send(res, 404, { error: "unknown test control" });
}

function send(res, status, body, type = "application/json") {
  const text = type === "application/json" ? JSON.stringify(body) : body;
  res.writeHead(status, { "content-type": type, "request-id": id("req") });
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  let body = "";
  for await (const chunk of req) body += chunk;
  try {
    if (url.pathname.startsWith("/_test/")) return await testControl(req, res, url, body);
    const h = await hosted(req, res, url, body);
    if (h !== null) return;
    if (!url.pathname.startsWith("/v1/")) return send(res, 404, { error: { message: "Not found" } });
    const auth = req.headers.authorization ?? "";
    if (!/^Bearer sk_test_\w+/.test(auth)) return send(res, 401, { error: { type: "invalid_request_error", message: "Invalid API Key provided" } });
    const account = req.headers["stripe-account"];
    const params = req.method === "GET" || req.method === "DELETE" ? decodeForm(url.search.slice(1)) : decodeForm(body);
    for (const r of routes) {
      const m = r.method === req.method && url.pathname.match(r.pattern);
      if (m) {
        const out = await r.handler(params, m.slice(1), account);
        if (out && out.status && out.body) return send(res, out.status, out.body);
        return send(res, 200, out);
      }
    }
    return send(res, 404, { error: { type: "invalid_request_error", message: `Unrecognized request URL (${req.method}: ${url.pathname}).` } });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: { type: "api_error", message: String(e?.message ?? e) } });
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`Stripe stand-in on ${BASE} → webhooks to ${WEBHOOK_URL}`));
