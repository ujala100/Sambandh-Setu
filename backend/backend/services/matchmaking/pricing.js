/**
 * Monthly plans, exchange rates and private quotes for specialised matchmaking (owner directive of 30 Dec
 * 2026, sections 7, 8, 9 and 15).
 *
 * Prices are set in Swiss francs (CHF), in rappen, per month. The only approved figure is the starting
 * price of verified executive matchmaking, CHF 299 a month (catalogue.js PLAN_SEEDS). Everything else a
 * plan can include has no price until a Super admin sets one, and a plan created in the console is a
 * proposal until a Super admin approves it. Nothing here is published: a member sees prices only in their
 * own quote, after their details are verified.
 *
 * A quote is computed from the plan version, the services chosen, the number of months, the billing
 * country's tax rule and the exchange rates, and from nothing else: not from the member's credentials,
 * financial band, profession, location or anything about them. The same choices give the same price
 * for everyone (section 8). The quote names the plan version, the policy version, the rates and their
 * dates, and is valid for the policy's number of days.
 *
 * Accepting a quote records that the member accepted the exact price and terms shown. It charges nothing,
 * starts nothing and creates no obligation while payments for plans are not built (Commerce.MODULES
 * matchmaking) and the payments switch is off (section 15). Nothing is ever charged or renewed by itself.
 * A month whose rupee equivalent is above INR 4,99,999 (the ceiling for one transaction) is marked for an
 * arrangement with a relationship manager, never split into smaller payments.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const Commerce = require("../commerce");
const C = require("./catalogue");
const Policy = require("./policy");
const Decisions = require("./decisions");

const DAY = 86400000;
const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;
const MAX_MONTHLY_MINOR = 10000000; // CHF 100,000 a month: a guard against a typing error, not a price.
const MAX_MONTHS = 12;
/** The UAE dirham is pegged to the US dollar at this rate (Central Bank of the UAE); the ECB does not publish AED. */
const AED_PER_USD = 3.6725;
const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const CEILING_MINOR_INR = Policy.TRANSACTION_CEILING_INR * 100;

// ---------------- Money in words ----------------

const SYMBOL = { CHF: "CHF ", INR: "₹", USD: "US$", GBP: "£", EUR: "€", AED: "AED ", SGD: "S$" };
const group = (digits, indian) => {
    if (!indian || digits.length <= 3) return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const last = digits.slice(-3);
    return `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last}`;
};
/** "CHF 299.00", "₹36,880.40": minor units, two decimals, Indian grouping for rupees. */
const money = (minor, currency = "CHF") => {
    const n = Math.round(Number(minor) || 0);
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    return `${sign}${SYMBOL[currency] || `${currency} `}${group(String(Math.floor(abs / 100)), currency === "INR")}.${String(abs % 100).padStart(2, "0")}`;
};

// ---------------- Plans ----------------

const componentDef = (key) => C.COMPONENTS.find((c) => c.key === key);

/** A stored component with every field present (older rows may lack unit and maxQuantity). */
const normaliseComponent = (c) => ({
    key: c.key, minor: c.minor === undefined ? null : c.minor, offered: c.offered === true,
    unit: c.unit === "each" ? "each" : "month", maxQuantity: c.unit === "each" ? Number(c.maxQuantity) || 4 : 1
});

const checkComponents = (list) => {
    if (!Array.isArray(list)) throw ApiError.badRequest("components is a list", [{ field: "components" }]);
    const seen = new Set();
    return list.map((c, i) => {
        const path = `components.${i}`;
        if (!componentDef(c?.key) || seen.has(c.key)) throw ApiError.badRequest(`Each service once, one of: ${C.COMPONENT_KEYS.join(", ")}`, [{ field: `${path}.key` }]);
        seen.add(c.key);
        const minor = c.minor === null || c.minor === undefined || c.minor === "" ? null : Number(c.minor);
        if (minor !== null && (!Number.isInteger(minor) || minor < 0 || minor > MAX_MONTHLY_MINOR)) throw ApiError.badRequest("A price is a whole number of rappen from 0 to 10,000,000", [{ field: `${path}.minor` }]);
        const offered = c.offered === true;
        if (offered && minor === null) throw ApiError.badRequest("Set a price before offering a service", [{ field: `${path}.minor` }]);
        const unit = c.unit === "each" ? "each" : "month";
        const maxQuantity = unit === "each" ? Number(c.maxQuantity ?? 4) : 1;
        if (!Number.isInteger(maxQuantity) || maxQuantity < 1 || maxQuantity > 50) throw ApiError.badRequest("maxQuantity is 1 to 50", [{ field: `${path}.maxQuantity` }]);
        return { key: c.key, minor, offered, unit, maxQuantity };
    });
};

const planRow = async (key, db = getDb()) => db.prepare("SELECT * FROM matchmaking_plans WHERE key = ?").get(String(key));

const planView = (p, { staff = false } = {}) => {
    const components = parseJson(p.components, []).map(normaliseComponent).map((c) => ({ ...c, label: componentDef(c.key)?.label || c.key, text: componentDef(c.key)?.text || "" }));
    const base = {
        key: p.key, name: p.name, summary: p.summary, status: p.status, currency: "CHF", baseMinor: p.base_minor, base: p.base_minor === null ? null : money(p.base_minor),
        pricesIncludeTax: Number(p.prices_include_tax) === 1, version: Number(p.version), billing: "monthly"
    };
    if (staff) return { ...base, components, approvedBy: p.approved_by, approvedAt: p.approved_at, approvalNote: p.approval_note, updatedAt: p.updated_at };
    return { ...base, components: components.filter((c) => c.offered).map(({ key, label, text, minor, unit, maxQuantity }) => ({ key, label, text, minor, price: money(minor), unit, maxQuantity })) };
};

const listPlans = async ({ staff = false } = {}) => (await getDb().prepare("SELECT * FROM matchmaking_plans ORDER BY created_at").all()).map((p) => planView(p, { staff }));

const snapshotOf = (p) => ({ name: p.name, baseMinor: p.base_minor, components: parseJson(p.components, []).map(normaliseComponent), pricesIncludeTax: Number(p.prices_include_tax) === 1, status: p.status });

const writeVersion = async (db, key, staffId) => {
    const p = await planRow(key, db);
    await db.prepare(`INSERT INTO matchmaking_plan_versions (plan_key, version, snapshot, created_by, created_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (plan_key, version) DO UPDATE SET snapshot = excluded.snapshot`).run(p.key, Number(p.version), JSON.stringify(snapshotOf(p)), staffId || null, nowIso());
};

/**
 * Create or change a plan. `superAdmin` says whether the person is a Super admin: only a Super admin may
 * change the prices of an approved plan (and must say why), approve a plan or retire it. Any price
 * change raises the plan's version; quotes keep the version they were made from.
 */
const savePlan = async (input = {}, staffId, { creating = false, superAdmin = false } = {}) => {
    const db = getDb();
    const key = String(input.key || "");
    if (!KEY_RE.test(key)) throw ApiError.badRequest("key is 2 to 41 lower-case letters, digits or underscores", [{ field: "key" }]);
    const existing = await planRow(key, db);
    if (creating && existing) throw ApiError.conflict("A plan with this key exists");
    if (!creating && !existing) throw ApiError.notFound("Plan not found");
    const cur = existing ? { name: existing.name, summary: existing.summary, baseMinor: existing.base_minor, components: parseJson(existing.components, []).map(normaliseComponent), pricesIncludeTax: Number(existing.prices_include_tax) === 1 }
        : { name: "", summary: "", baseMinor: null, components: C.COMPONENTS.map((c) => ({ key: c.key, minor: null, offered: false, unit: "month", maxQuantity: 1 })), pricesIncludeTax: false };
    const next = { ...cur };
    if (input.name !== undefined) { const n = String(input.name || "").trim(); if (n.length < 2 || n.length > 80) throw ApiError.badRequest("name is 2 to 80 characters", [{ field: "name" }]); next.name = n; }
    if (input.summary !== undefined) { const s = String(input.summary || "").trim(); if (s.length > 400) throw ApiError.badRequest("summary is at most 400 characters", [{ field: "summary" }]); next.summary = s; }
    if (input.baseMinor !== undefined) {
        const n = input.baseMinor === null ? null : Number(input.baseMinor);
        if (n !== null && (!Number.isInteger(n) || n < 100 || n > MAX_MONTHLY_MINOR)) throw ApiError.badRequest("baseMinor is a whole number of rappen from 100 (CHF 1) to 10,000,000", [{ field: "baseMinor" }]);
        next.baseMinor = n;
    }
    if (input.components !== undefined) next.components = checkComponents(input.components);
    if (input.pricesIncludeTax !== undefined) { if (typeof input.pricesIncludeTax !== "boolean") throw ApiError.badRequest("pricesIncludeTax is true or false", [{ field: "pricesIncludeTax" }]); next.pricesIncludeTax = input.pricesIncludeTax; }
    if (!next.name) throw ApiError.badRequest("name is required", [{ field: "name" }]);
    const commercial = creating || next.baseMinor !== cur.baseMinor || JSON.stringify(next.components) !== JSON.stringify(cur.components) || next.pricesIncludeTax !== cur.pricesIncludeTax;
    const now = nowIso();
    if (creating) {
        await db.prepare(`INSERT INTO matchmaking_plans (key, name, summary, status, base_minor, components, prices_include_tax, version, created_by, created_at, updated_at)
            VALUES (?, ?, ?, 'proposal', ?, ?, ?, 1, ?, ?, ?)`).run(key, next.name, next.summary, next.baseMinor, JSON.stringify(next.components), next.pricesIncludeTax ? 1 : 0, staffId || null, now, now);
    } else {
        let approval = {};
        if (commercial && existing.status === "approved") {
            if (!superAdmin) throw ApiError.forbidden("Only a Super admin can change the prices of an approved plan");
            const note = String(input.approvalNote || "").trim();
            if (note.length < 5 || note.length > 300) throw ApiError.badRequest("Say why the approved prices change (5 to 300 characters)", [{ field: "approvalNote" }]);
            approval = { approved_by: staffId || null, approved_at: now, approval_note: note };
        }
        if (existing.status === "retired" && commercial) throw ApiError.conflict("A retired plan cannot change");
        const sets = ["name = ?", "summary = ?", "base_minor = ?", "components = ?", "prices_include_tax = ?", "updated_at = ?"];
        const args = [next.name, next.summary, next.baseMinor, JSON.stringify(next.components), next.pricesIncludeTax ? 1 : 0, now];
        if (commercial) sets.push("version = version + 1");
        for (const [k, v] of Object.entries(approval)) { sets.push(`${k} = ?`); args.push(v); }
        await db.prepare(`UPDATE matchmaking_plans SET ${sets.join(", ")} WHERE key = ?`).run(...args, key);
    }
    if (commercial) await writeVersion(db, key, staffId);
    await Policy.bump(staffId, `plan ${key} ${creating ? "created" : commercial ? "prices changed" : "changed"}`, db);
    return planView(await planRow(key, db), { staff: true });
};

/** Super admin: approve the plan's current version (its prices) or retire the plan (no new quotes). */
const setPlanStatus = async (key, status, note, staffId) => {
    if (!["approved", "retired", "proposal"].includes(status)) throw ApiError.badRequest("status is approved, retired or proposal", [{ field: "status" }]);
    const db = getDb();
    const p = await planRow(key, db);
    if (!p) throw ApiError.notFound("Plan not found");
    const text = String(note || "").trim();
    if (text.length < 5 || text.length > 300) throw ApiError.badRequest("Record the reason (5 to 300 characters)", [{ field: "note" }]);
    if (status === "approved" && (p.base_minor === null || p.base_minor === undefined)) throw ApiError.badRequest("Set the monthly price before approving the plan", [{ field: "baseMinor" }]);
    if (status === "proposal") {
        const open = await db.prepare("SELECT key FROM matchmaking_communities WHERE plan_key = ? AND status = 'open'").all(p.key);
        if (open.length) throw new ApiError(409, "PLAN_IN_USE", `Open communities use this plan: ${open.map((r) => r.key).join(", ")}. Pause them first.`);
    }
    const now = nowIso();
    await db.prepare("UPDATE matchmaking_plans SET status = ?, approved_by = ?, approved_at = ?, approval_note = ?, updated_at = ? WHERE key = ?")
        .run(status, status === "approved" ? staffId || null : p.approved_by, status === "approved" ? now : p.approved_at, text, now, p.key);
    await writeVersion(db, p.key, staffId);
    await Policy.bump(staffId, `plan ${p.key} ${status}`, db);
    return planView(await planRow(p.key, db), { staff: true });
};

const planVersions = async (key) => (await getDb().prepare("SELECT * FROM matchmaking_plan_versions WHERE plan_key = ? ORDER BY version DESC LIMIT 50").all(String(key)))
    .map((v) => ({ version: Number(v.version), snapshot: parseJson(v.snapshot, {}), createdBy: v.created_by, createdAt: v.created_at }));

// ---------------- Exchange rates ----------------

const rates = async (db = getDb()) => {
    const out = { CHF: { perChf: 1, source: "base", asOf: null } };
    for (const r of await db.prepare("SELECT * FROM matchmaking_fx").all()) out[r.currency] = { perChf: Number(r.per_chf), source: r.source, asOf: r.as_of, setBy: r.set_by, updatedAt: r.updated_at };
    return out;
};

const writeRate = async (db, currency, perChf, source, asOf, staffId) => {
    await db.prepare(`INSERT INTO matchmaking_fx (currency, per_chf, source, as_of, set_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (currency) DO UPDATE SET per_chf = excluded.per_chf, source = excluded.source, as_of = excluded.as_of, set_by = excluded.set_by, updated_at = excluded.updated_at`)
        .run(currency, String(Math.round(perChf * 1e6) / 1e6), source, asOf, staffId || null, nowIso());
};

/** A rate typed in the console: how many units of `currency` one Swiss franc buys, on the date given. */
const setRate = async (currency, perChf, asOf, staffId) => {
    if (!C.CURRENCIES.includes(currency) || currency === "CHF") throw ApiError.badRequest(`currency is one of: ${C.CURRENCIES.filter((c) => c !== "CHF").join(", ")}`, [{ field: "currency" }]);
    const n = Number(perChf);
    if (!Number.isFinite(n) || n <= 0 || n > 100000) throw ApiError.badRequest("perChf is a positive number", [{ field: "perChf" }]);
    const day = String(asOf || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Date.parse(`${day}T00:00:00Z`) > Date.now() + DAY) throw ApiError.badRequest("asOf is the date of the rate (YYYY-MM-DD), not in the future", [{ field: "asOf" }]);
    const db = getDb();
    await writeRate(db, currency, n, "manual", day, staffId);
    await Policy.bump(staffId, `rate ${currency}`, db);
    return rates(db);
};

/** The ECB's daily reference rates (per euro), turned into rates per Swiss franc. `fetcher` is for tests. */
let fetcher = (url) => fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000) });
const setFetcher = (fn) => { fetcher = fn || ((url) => fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000) })); };

const parseEcb = (xml) => {
    const day = (/time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml) || [])[1];
    const perEur = { EUR: 1 };
    for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]/g)) perEur[m[1]] = Number(m[2]);
    if (!day || !perEur.CHF || !perEur.USD) throw new Error("The ECB file did not have the expected rates");
    const out = {};
    for (const cur of ["INR", "USD", "GBP", "EUR", "SGD"]) if (perEur[cur]) out[cur] = perEur[cur] / perEur.CHF;
    out.AED = out.USD * AED_PER_USD;
    return { day, perChf: out };
};

/**
 * Fetches the ECB reference rates (asked for by staff, or by the daily check when the stored rates came
 * from the ECB and are older than three days). Rates typed by hand are kept unless `overwriteManual`.
 */
const refreshRates = async (staffId, { overwriteManual = false } = {}) => {
    const res = await fetcher(ECB_URL);
    if (!res || !res.ok) throw new ApiError(502, "RATES_UNAVAILABLE", "The ECB reference rates could not be fetched. Nothing was changed.");
    const { day, perChf } = parseEcb(await res.text());
    const db = getDb();
    const current = await rates(db);
    const changed = [];
    for (const [cur, n] of Object.entries(perChf)) {
        if (!overwriteManual && current[cur]?.source === "manual") continue;
        await writeRate(db, cur, n, cur === "AED" ? "ecb_usd_peg" : "ecb", day, staffId || "system");
        changed.push(cur);
    }
    if (changed.length) await Policy.bump(staffId || "system", `rates from the ECB (${day})`, db);
    return { asOf: day, changed, rates: await rates(db) };
};

// ---------------- Quotes ----------------

const lineLabel = (key) => (key === "base" ? "Matchmaking" : componentDef(key)?.label || key);

/**
 * The price of one configuration. Pure: the same inputs always give the same quote, and nothing about
 * the person is an input. Returns { lines, subtotal, tax, taxMinor, total, final, display, inrMinor }.
 */
const compute = ({ plan, options = [], months = 1, country, taxes = [], fx = {} }) => {
    const comps = new Map((plan.components || []).filter((c) => c.offered).map((c) => [c.key, c]));
    const lines = [{ key: "base", label: plan.name, quantity: 1, unitMinor: plan.baseMinor, monthlyMinor: plan.baseMinor }];
    for (const o of options) {
        const c = comps.get(o.key);
        const quantity = c.unit === "each" ? o.quantity : 1;
        lines.push({ key: c.key, label: lineLabel(c.key), quantity, unitMinor: c.minor, monthlyMinor: c.minor * quantity, unit: c.unit });
    }
    const subtotal = lines.reduce((s, l) => s + l.monthlyMinor, 0);
    const rule = taxes.find((t) => t.country === country) || null;
    let tax;
    let taxMinor = 0;
    let final;
    if (plan.pricesIncludeTax) {
        const included = rule ? Math.round((subtotal * rule.ratePercent) / (100 + rule.ratePercent)) : null;
        tax = { included: true, label: rule?.label || "Tax", ratePercent: rule?.ratePercent ?? null, includedMinor: included };
        final = true;
    } else if (rule) {
        taxMinor = Math.round((subtotal * rule.ratePercent) / 100);
        tax = { included: false, label: rule.label, ratePercent: rule.ratePercent, minor: taxMinor };
        final = true;
    } else {
        tax = { included: false, label: "", ratePercent: null, minor: null, missing: true };
        final = false;
    }
    const total = subtotal + taxMinor;
    const display = {};
    for (const cur of C.CURRENCIES) {
        if (cur === "CHF" || !fx[cur]) continue;
        display[cur] = { monthlyMinor: Math.round(total * fx[cur].perChf), perChf: fx[cur].perChf, asOf: fx[cur].asOf, source: fx[cur].source };
    }
    return { lines, subtotal, tax, taxMinor, total, termTotal: total * months, months, final, display, inrMinor: display.INR ? display.INR.monthlyMinor : null };
};

/** Why activation would wait, at the time of acceptance. Payments for plans are not built, so it always waits. */
const activationFor = (q) => {
    if (q.inr_minor === null || q.inr_minor === undefined) return "pending_arrangement_no_rate";
    if (Number(q.inr_minor) > CEILING_MINOR_INR) return "pending_arrangement_ceiling";
    if (!Commerce.isBuilt("matchmaking")) return "pending_payments_not_open";
    return "pending_payment";
};
const ACTIVATION_TEXT = {
    pending_payments_not_open: "Payments for this are not open yet. Nothing is charged and nothing has started. When they open, you will be asked to confirm before anything is charged.",
    pending_payment: "Nothing is charged until you confirm the payment.",
    pending_arrangement_ceiling: "One month is above the limit for a single payment in the app (₹4,99,999). A relationship manager will arrange it with you; it is never split into smaller payments. Nothing is charged now.",
    pending_arrangement_no_rate: "The rupee amount could not be set yet, so a relationship manager will confirm how it is paid. Nothing is charged now."
};

const TERMS = [
    "Billing: monthly, at the price shown, for the number of months shown.",
    "Nothing renews or is charged by itself: each month starts only when you confirm it.",
    "You can stop at any time; a month already started stays active until its end.",
    "Your membership never guarantees anyone's interest. Introductions open only when both people agree.",
    "Prices are set in Swiss francs (CHF). Other currencies are shown for information, at the rate and date stated."
];

const quoteRow = async (id, db = getDb()) => db.prepare("SELECT * FROM matchmaking_quotes WHERE id = ?").get(String(id));

const effectiveStatus = (q, now = Date.now()) => (q.status === "issued" && Date.parse(q.valid_until) <= now ? "expired" : q.status);

const quoteView = (q, { staff = false } = {}) => {
    const lines = parseJson(q.lines, []);
    const tax = parseJson(q.tax, {});
    const display = parseJson(q.display, {});
    const months = parseJson(q.options, {}).months || 1;
    const status = effectiveStatus(q);
    const base = {
        id: q.id, planKey: q.plan_key, planVersion: Number(q.plan_version), communityKey: q.community_key, status, final: Number(q.final) === 1,
        billingCountry: q.billing_country, currency: "CHF", months, billing: "monthly",
        lines: lines.map((l) => ({ label: l.label, quantity: l.quantity, unit: l.unit || "month", monthlyMinor: l.monthlyMinor, monthly: money(l.monthlyMinor) })),
        subtotalMinor: q.subtotal_minor, subtotal: money(q.subtotal_minor),
        tax: tax.missing ? { missing: true, text: "The tax for your billing country is not set yet, so this quote is not final and cannot be accepted. We will tell you when it is." }
            : tax.included ? { included: true, label: tax.label, ratePercent: tax.ratePercent, text: tax.includedMinor !== null && tax.includedMinor !== undefined ? `Includes ${tax.label} of ${money(tax.includedMinor)}` : "Prices include tax" }
                : { included: false, label: tax.label, ratePercent: tax.ratePercent, minor: tax.minor, amount: money(tax.minor) },
        totalMinor: q.total_minor, total: money(q.total_minor), termTotal: money(q.total_minor * months),
        display: Object.fromEntries(Object.entries(display).map(([cur, d]) => [cur, { monthly: money(d.monthlyMinor, cur), perChf: d.perChf, asOf: d.asOf, source: d.source }])),
        validUntil: q.valid_until, acceptedAt: q.accepted_at, declinedAt: q.declined_at, withdrawnAt: q.withdrawn_at,
        activation: q.activation ? { status: q.activation, text: ACTIVATION_TEXT[q.activation] || "" } : null,
        terms: TERMS, termsVersion: q.terms_version, explanation: q.explanation, policyVersion: Number(q.policy_version), createdAt: q.created_at
    };
    return staff ? { ...base, userId: q.user_id, options: parseJson(q.options, {}), inrMinor: q.inr_minor, withdrawnBy: q.withdrawn_by, createdBy: q.created_by } : base;
};

const explain = (plan, version, r, country) => {
    const parts = [`${money(plan.baseMinor)} a month for ${plan.name} (plan version ${version}).`];
    const extras = r.lines.filter((l) => l.key !== "base");
    parts.push(extras.length ? `Services chosen: ${extras.map((l) => `${l.label}${l.unit === "each" ? ` × ${l.quantity}` : ""} ${money(l.monthlyMinor)}`).join("; ")}.` : "No extra services chosen.");
    if (r.tax.missing) parts.push(`No tax rule is set for ${C.COUNTRIES.find(([k]) => k === country)?.[1] || country} yet, so the quote is not final.`);
    else if (r.tax.included) parts.push("Prices include tax.");
    else parts.push(`${r.tax.label} at ${r.tax.ratePercent}% for ${C.COUNTRIES.find(([k]) => k === country)?.[1] || country}: ${money(r.taxMinor)}.`);
    parts.push(`Total ${money(r.total)} a month, for ${r.months} month${r.months === 1 ? "" : "s"}. The same choices give the same price for every member.`);
    return parts.join(" ");
};

/**
 * Checks the services a member chose against the plan: offered services only, each once, quantities
 * within the plan's limit. Returns [{ key, quantity }].
 */
const checkOptions = (plan, list) => {
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > C.COMPONENT_KEYS.length) throw ApiError.badRequest("services is a list", [{ field: "services" }]);
    const offered = new Map((plan.components || []).filter((c) => c.offered).map((c) => [c.key, c]));
    const seen = new Set();
    return list.map((o, i) => {
        const key = typeof o === "string" ? o : o?.key;
        const c = offered.get(key);
        if (!c || seen.has(key)) throw ApiError.badRequest("Choose services this plan offers, each once", [{ field: `services.${i}` }]);
        seen.add(key);
        const quantity = c.unit === "each" ? Number(typeof o === "object" ? o.quantity ?? 1 : 1) : 1;
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > c.maxQuantity) throw ApiError.badRequest(`Quantity is 1 to ${c.maxQuantity}`, [{ field: `services.${i}.quantity` }]);
        return { key, quantity };
    });
};

/**
 * A member asks for their exact monthly price for a community's plan. `eligible` is checked by the
 * caller (communities.js: verified for the community, which is open). Earlier quotes for the same plan
 * that are still open are replaced.
 */
const issueQuote = async (user, community, body = {}) => {
    const db = getDb();
    if (!community.planKey) throw ApiError.badRequest("This community is part of the ordinary membership; there is nothing to quote");
    const p = await planRow(community.planKey, db);
    if (!p || p.status !== "approved" || p.base_minor === null) throw new ApiError(409, "PLAN_NOT_AVAILABLE", "Membership options for this community are not available at the moment.");
    const plan = { ...snapshotOf(p), key: p.key, name: p.name };
    const options = checkOptions(plan, body.services);
    const months = body.months === undefined ? 1 : Number(body.months);
    if (!Number.isInteger(months) || months < 1 || months > MAX_MONTHS) throw ApiError.badRequest(`months is 1 to ${MAX_MONTHS}`, [{ field: "months" }]);
    const country = String(body.billingCountry || "").toUpperCase();
    if (!C.COUNTRY_KEYS.includes(country)) throw ApiError.badRequest("Choose your billing country", [{ field: "billingCountry" }]);
    const policy = await Policy.load(db);
    const fx = await rates(db);
    const r = compute({ plan, options, months, country, taxes: policy.taxes, fx });
    const id = generateId();
    const now = nowIso();
    const validUntil = new Date(Date.now() + policy.quoteValidityDays * DAY).toISOString();
    const explanation = explain(plan, Number(p.version), r, country);
    await db.transaction(async (tx) => {
        await tx.prepare("UPDATE matchmaking_quotes SET status = 'replaced', updated_at = ? WHERE user_id = ? AND plan_key = ? AND status = 'issued'").run(now, user.id, p.key);
        await tx.prepare(`INSERT INTO matchmaking_quotes (id, user_id, plan_key, plan_version, community_key, options, billing_country, lines, subtotal_minor, tax_minor, tax, total_minor, currency,
            display, inr_minor, final, status, activation, terms_version, valid_until, policy_version, explanation, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CHF', ?, ?, ?, 'issued', '', ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, user.id, p.key, Number(p.version), community.key, JSON.stringify({ services: options, months }), country, JSON.stringify(r.lines), r.subtotal, r.taxMinor,
                JSON.stringify(r.tax), r.total, JSON.stringify(r.display), r.inrMinor, r.final ? 1 : 0, policy.termsVersion, validUntil, policy.version, explanation, user.id, now, now);
        await Decisions.record({ userId: user.id, kind: "quote", refId: id, outcome: "issued", explanation: `Membership options for ${community.name}: ${explanation}`, evidence: { plan: p.key, planVersion: Number(p.version), country }, decidedBy: "system", policyVersion: policy.version }, tx);
    });
    return quoteView(await quoteRow(id, db));
};

/**
 * The member accepts the exact price and terms shown (termsVersion must be the version they saw).
 * `stillEligible` re-checks their verification. Records the acceptance and why activation waits;
 * charges nothing and starts nothing.
 */
const acceptQuote = async (user, quoteId, body = {}, { stillEligible } = {}) => {
    const db = getDb();
    const q = await quoteRow(quoteId, db);
    if (!q || q.user_id !== user.id) throw ApiError.notFound("Quote not found");
    const status = effectiveStatus(q);
    if (status !== "issued") throw ApiError.conflict(status === "expired" ? "This quote has expired. Ask for your options again to see the current price." : "This quote cannot be accepted");
    if (Number(q.final) !== 1) throw new ApiError(409, "QUOTE_NOT_FINAL", "This quote is not final yet, because the tax for your billing country is not set. Nothing can be accepted until the exact price is known.");
    if (body.acceptTerms !== true || body.termsVersion !== q.terms_version) throw new ApiError(400, "TERMS_REQUIRED", "Please read and accept the terms shown with this quote.", [{ field: "acceptTerms" }]);
    if (body.totalMinor !== undefined && Number(body.totalMinor) !== Number(q.total_minor)) throw new ApiError(409, "PRICE_CHANGED", "The price shown to you is not the price of this quote. Please look at it again.");
    if (stillEligible && !(await stillEligible(q))) throw new ApiError(409, "NOT_ELIGIBLE_YET", "Your verification for this community is no longer valid, so this quote cannot be accepted. Your ordinary membership is unchanged.");
    const activation = activationFor(q);
    const now = nowIso();
    const res = await db.prepare("UPDATE matchmaking_quotes SET status = 'accepted', accepted_at = ?, activation = ?, updated_at = ? WHERE id = ? AND status = 'issued'").run(now, activation, now, q.id);
    if (!res || Number(res.changes) !== 1) throw ApiError.conflict("This quote cannot be accepted");
    await Decisions.record({ userId: user.id, kind: "quote", refId: q.id, outcome: "accepted", explanation: `You accepted ${money(q.total_minor)} a month (terms ${q.terms_version}). ${ACTIVATION_TEXT[activation]}`, evidence: { activation, totalMinor: Number(q.total_minor), planVersion: Number(q.plan_version) }, decidedBy: user.id });
    return quoteView(await quoteRow(q.id, db));
};

const declineQuote = async (user, quoteId) => {
    const db = getDb();
    const q = await quoteRow(quoteId, db);
    if (!q || q.user_id !== user.id) throw ApiError.notFound("Quote not found");
    if (!["issued", "accepted"].includes(q.status)) throw ApiError.conflict("This quote is already closed");
    const now = nowIso();
    await db.prepare("UPDATE matchmaking_quotes SET status = 'declined', declined_at = ?, updated_at = ? WHERE id = ?").run(now, now, q.id);
    await Decisions.record({ userId: user.id, kind: "quote", refId: q.id, outcome: "declined", explanation: "You declined the membership options. Nothing changes in your ordinary membership.", evidence: {}, decidedBy: user.id });
    return quoteView(await quoteRow(q.id, db));
};

/** Staff withdraw a quote (for example one issued in error), with the reason the member reads. */
const withdrawQuote = async (quoteId, reason, staffId) => {
    const text = String(reason || "").trim();
    if (text.length < 5 || text.length > 300) throw ApiError.badRequest("Tell the member why (5 to 300 characters)", [{ field: "reason" }]);
    const db = getDb();
    const q = await quoteRow(quoteId, db);
    if (!q) throw ApiError.notFound("Quote not found");
    if (!["issued", "accepted"].includes(q.status)) throw ApiError.conflict("This quote is already closed");
    const now = nowIso();
    await db.prepare("UPDATE matchmaking_quotes SET status = 'withdrawn', withdrawn_at = ?, withdrawn_by = ?, updated_at = ? WHERE id = ?").run(now, staffId || null, now, q.id);
    await Decisions.record({ userId: q.user_id, kind: "quote", refId: q.id, outcome: "withdrawn", explanation: `This quote was withdrawn: ${text} Nothing was charged.`, evidence: {}, decidedBy: staffId });
    return quoteView(await quoteRow(q.id, db), { staff: true });
};

const quotesFor = async (userId) => (await getDb().prepare("SELECT * FROM matchmaking_quotes WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(String(userId))).map((q) => quoteView(q));
const staffQuotes = async ({ status } = {}) => {
    const allowed = ["issued", "accepted", "declined", "withdrawn", "replaced", "expired"];
    const named = "SELECT q.*, u.display_name AS member_name FROM matchmaking_quotes q JOIN users u ON u.id = q.user_id";
    const rows = allowed.includes(status) && status !== "expired"
        ? await getDb().prepare(`${named} WHERE q.status = ? ORDER BY q.created_at DESC LIMIT 200`).all(status)
        : await getDb().prepare(`${named} ORDER BY q.created_at DESC LIMIT 200`).all();
    return rows.map((q) => ({ ...quoteView(q, { staff: true }), name: q.member_name || "" })).filter((q) => status !== "expired" || q.status === "expired");
};

/** Marks issued quotes past their date as expired (the daily check). */
const expireQuotes = async ({ now = new Date() } = {}) => {
    const res = await getDb().prepare("UPDATE matchmaking_quotes SET status = 'expired', updated_at = ? WHERE status = 'issued' AND valid_until <= ?").run(nowIso(), now.toISOString());
    return Number(res?.changes || 0);
};

/**
 * Revenue and pipeline for the console. Payments for plans are not built, so nothing has been collected:
 * the figures are quotes and accepted intents, which are not money, and complimentary access.
 */
const report = async () => {
    const db = getDb();
    const byStatus = await db.prepare("SELECT status, COUNT(*) AS n, COALESCE(SUM(total_minor), 0) AS monthly FROM matchmaking_quotes GROUP BY status").all();
    const complimentary = await db.prepare("SELECT COUNT(*) AS n FROM matchmaking_entitlements WHERE source = 'complimentary' AND revoked_at IS NULL AND (ends_at IS NULL OR ends_at > ?)").get(nowIso());
    const paid = await db.prepare("SELECT COUNT(*) AS n FROM matchmaking_entitlements WHERE source = 'paid' AND revoked_at IS NULL").get();
    return {
        collectedMinor: 0,
        collectedText: "Nothing has been collected: payments for plans are not built, and accepting a quote charges nothing.",
        paymentsBuilt: Commerce.isBuilt("matchmaking"),
        quotes: byStatus.map((r) => ({ status: r.status, count: Number(r.n), monthlyMinor: Number(r.monthly), monthly: money(r.monthly) })),
        complimentaryActive: Number(complimentary?.n || 0),
        paidActive: Number(paid?.n || 0)
    };
};

module.exports = {
    money, listPlans, planView, savePlan, setPlanStatus, planVersions, planRow, snapshotOf, rates, setRate, refreshRates, parseEcb, setFetcher,
    compute, checkOptions, issueQuote, acceptQuote, declineQuote, withdrawQuote, quotesFor, staffQuotes, expireQuotes, quoteView, activationFor,
    report, TERMS, ACTIVATION_TEXT, AED_PER_USD, CEILING_MINOR_INR, effectiveStatus
};
