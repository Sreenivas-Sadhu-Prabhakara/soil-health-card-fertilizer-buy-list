/* Soil Health Card -> fertilizer buy-list — pure logic, no DOM, no network.
   Works as a browser global (window.SHC) and as a CommonJS module for node --test.
   Nutrient doses and fertilizer weights are physical quantities: computed in floating
   point and rounded only for display. Money (bag prices) is held in integer paise. */
(function (root) {
  "use strict";

  var HA_PER_ACRE = 0.40468564224; // international acre = 4046.8564224 m²
  var AREA_HA = {
    ha: 1,
    acre: HA_PER_ACRE,
    guntha: HA_PER_ACRE / 40,  // 1 guntha = 1/40 acre (~101.17 m²)
    cent: HA_PER_ACRE / 100,   // 1 cent = 1/100 acre (~40.47 m²)
    m2: 0.0001
  };
  var NUTS = ["N", "P", "K"]; // P means P2O5, K means K2O — the forms the card and bag labels use
  var TOL = 0.05;             // kg/ha treated as "met"
  var MAX_DOSE = 1000, MAX_AREA_HA = 1000, MAX_CUSTOM = 10;

  // Nominal grades as printed on the bag (N - P2O5 - K2O, % by weight). Bag sizes are
  // the usual retail packs; both are editable in the UI because the bag label is what counts.
  // kind: "N" / "P" / "K" = straight fertilizer for that nutrient, "X" = complex / multi-nutrient.
  var CATALOG = [
    { id: "urea", name: "Urea", N: 46, P: 0, K: 0, bagKg: 45, on: true },
    { id: "as", name: "Ammonium sulphate", N: 20.6, P: 0, K: 0, bagKg: 50, on: false },
    { id: "can", name: "Calcium ammonium nitrate (CAN)", N: 25, P: 0, K: 0, bagKg: 50, on: false },
    { id: "ssp", name: "Single super phosphate (SSP)", N: 0, P: 16, K: 0, bagKg: 50, on: true },
    { id: "mop", name: "Muriate of potash (MOP)", N: 0, P: 0, K: 60, bagKg: 50, on: true },
    { id: "sop", name: "Sulphate of potash (SOP)", N: 0, P: 0, K: 50, bagKg: 50, on: false },
    { id: "dap", name: "DAP 18-46-0", N: 18, P: 46, K: 0, bagKg: 50, on: true },
    { id: "map", name: "MAP 11-52-0", N: 11, P: 52, K: 0, bagKg: 50, on: false },
    { id: "c102626", name: "NPK 10-26-26", N: 10, P: 26, K: 26, bagKg: 50, on: true },
    { id: "c123216", name: "NPK 12-32-16", N: 12, P: 32, K: 16, bagKg: 50, on: true },
    { id: "c143514", name: "NPK 14-35-14", N: 14, P: 35, K: 14, bagKg: 50, on: false },
    { id: "c151515", name: "NPK 15-15-15", N: 15, P: 15, K: 15, bagKg: 50, on: false },
    { id: "c171717", name: "NPK 17-17-17", N: 17, P: 17, K: 17, bagKg: 50, on: false },
    { id: "c2020013", name: "NP 20-20-0-13", N: 20, P: 20, K: 0, bagKg: 50, on: true },
    { id: "c28280", name: "NP 28-28-0", N: 28, P: 28, K: 0, bagKg: 50, on: false }
  ];
  // Preferred straight for each nutrient top-up, in order of preference.
  var STRAIGHT_ORDER = { N: ["urea", "as", "can"], P: ["ssp"], K: ["mop", "sop"] };

  // ---------- parsing ----------
  // Non-negative decimal text -> number. "" -> null. Anything else (1e3, -5, abc) -> NaN.
  function parseNum(text) {
    var t = String(text == null ? "" : text).trim().replace(/,/g, "");
    if (t === "") return null;
    if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
    return Number(t);
  }
  // Rupees text ("1350", "1,350.5", "₹ 242.00") -> integer paise. "" -> null, invalid -> NaN.
  function parsePaise(text) {
    var t = String(text == null ? "" : text).trim().replace(/[₹,\s]/g, "");
    if (t === "") return null;
    var m = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(t);
    if (!m) return NaN;
    var frac = (m[2] || "").padEnd(2, "0");
    return Number(m[1]) * 100 + Number(frac);
  }
  function kindOf(p) {
    var has = NUTS.filter(function (n) { return p[n] > 0; });
    return has.length === 1 ? has[0] : "X";
  }

  // ---------- validation ----------
  // Card recommendation + plot. Returns { errors, req: {N,P,K} in kg/ha, areaHa }.
  function validateInput(raw) {
    var errors = [], req = {};
    var basis = raw.basis === "acre" ? "acre" : "ha";
    NUTS.forEach(function (n) {
      var v = parseNum(raw[n]);
      var label = n === "N" ? "N" : n === "P" ? "P₂O₅" : "K₂O";
      if (v === null) v = 0;
      if (isNaN(v)) errors.push(label + " must be a number of kg (0 or more).");
      else if (v > MAX_DOSE) errors.push(label + " above " + MAX_DOSE + " kg per " + basis + " looks like a typo.");
      req[n] = isNaN(v) ? 0 : (basis === "acre" ? v / HA_PER_ACRE : v);
    });
    if (!errors.length && req.N === 0 && req.P === 0 && req.K === 0) errors.push("Enter at least one of N, P₂O₅ or K₂O from the card.");
    var unit = Object.prototype.hasOwnProperty.call(AREA_HA, raw.areaUnit) ? raw.areaUnit : null;
    var a = parseNum(raw.area);
    var areaHa = 0;
    if (!unit) errors.push("Pick an area unit.");
    else if (a === null || isNaN(a) || a <= 0) errors.push("Plot size must be a number greater than 0.");
    else {
      areaHa = a * AREA_HA[unit];
      if (areaHa > MAX_AREA_HA) errors.push("Plot size above " + MAX_AREA_HA + " ha looks like a typo.");
    }
    return { errors: errors, req: req, areaHa: areaHa };
  }

  // One product row from the UI (built-in or custom) -> { errors, product }.
  function validateProduct(raw, custom) {
    var errors = [];
    var name = String(raw.name || "").trim().slice(0, 40);
    var p = { id: String(raw.id || ""), name: name, on: !!raw.on, custom: !!custom };
    if (!name) errors.push("A custom fertilizer needs a name.");
    var sum = 0;
    NUTS.forEach(function (n) {
      var v = custom ? parseNum(raw[n]) : raw[n];
      if (v === null) v = 0;
      if (typeof v !== "number" || isNaN(v) || v > 100) { errors.push(name + ": " + n + " % must be 0–100."); v = 0; }
      p[n] = v; sum += v;
    });
    if (sum <= 0) errors.push(name + ": at least one of N, P₂O₅, K₂O must be above 0 %.");
    if (sum > 100) errors.push(name + ": N + P₂O₅ + K₂O cannot exceed 100 %.");
    var bag = parseNum(raw.bagKg);
    if (bag === null || isNaN(bag) || bag <= 0 || bag > 100) { errors.push(name + ": bag size must be 1–100 kg."); bag = 0; }
    p.bagKg = bag;
    var price = parsePaise(raw.price);
    if (price !== null && isNaN(price)) { errors.push(name + ": price must be rupees, e.g. 1350 or 1350.50."); price = null; }
    p.pricePaise = price;
    p.kind = kindOf(p);
    return { errors: errors, product: p };
  }

  // ---------- planning ----------
  // Amount (kg/ha) of product p that supplies as much as possible of `need` without
  // overshooting any nutrient the product contains.
  function noOvershoot(p, need) {
    var best = Infinity;
    NUTS.forEach(function (n) { if (p[n] > 0) best = Math.min(best, Math.max(0, need[n]) * 100 / p[n]); });
    return isFinite(best) ? best : 0;
  }
  // Amount (kg/ha) of p to cover the remaining need of nutrient n (other nutrients may overshoot).
  function toCover(p, n, need) { return need[n] > TOL && p[n] > 0 ? need[n] * 100 / p[n] : 0; }

  function pickStraight(avail, n, prefs) {
    var want = prefs && prefs[n];
    var pool = avail.filter(function (p) { return p.kind === n; });
    for (var i = 0; i < pool.length; i++) if (pool[i].id === want) return pool[i];
    for (var j = 0; j < STRAIGHT_ORDER[n].length; j++) {
      for (var k = 0; k < pool.length; k++) if (pool[k].id === STRAIGHT_ORDER[n][j]) return pool[k];
    }
    return pool[0] || null;
  }

  // Build one plan: optional carrier (complex/DAP) sized to never overshoot, then straights
  // top up P, K, N in that order. If no straight P is in stock, the richest-P available
  // product covers the P gap (its N/K is counted, and N/K top-ups shrink accordingly).
  function buildPlan(carrier, avail, req, prefs) {
    var need = { N: req.N, P: req.P, K: req.K };
    var amounts = []; // [{ p, kgHa }]
    function add(p, kgHa) {
      if (!p || kgHa <= 1e-9) return;
      amounts.push({ p: p, kgHa: kgHa });
      NUTS.forEach(function (n) { need[n] -= kgHa * p[n] / 100; });
    }
    if (carrier) add(carrier, noOvershoot(carrier, need));
    if (need.P > TOL) {
      var sp = pickStraight(avail, "P", prefs);
      if (!sp) {
        sp = avail.filter(function (p) { return p.P > 0; })
          .sort(function (a, b) { return b.P - a.P; })[0] || null;
      }
      if (sp) add(sp, toCover(sp, "P", need));
    }
    if (need.K > TOL) { var sk = pickStraight(avail, "K", prefs); if (sk) add(sk, toCover(sk, "K", need)); }
    if (need.N > TOL) { var sn = pickStraight(avail, "N", prefs); if (sn) add(sn, toCover(sn, "N", need)); }
    // Merge duplicates (e.g. DAP as carrier and as P top-up).
    var merged = [];
    amounts.forEach(function (a) {
      var m = merged.filter(function (x) { return x.p.id === a.p.id; })[0];
      if (m) m.kgHa += a.kgHa; else merged.push({ p: a.p, kgHa: a.kgHa });
    });
    return merged;
  }

  // Price a set of amounts for the plot. Whole bags are rounded up; loose kg shown too.
  function finish(amounts, req, areaHa, label) {
    var delivered = { N: 0, P: 0, K: 0 };
    var totalBags = 0, cost = 0, priced = true;
    var lines = amounts.map(function (a) {
      NUTS.forEach(function (n) { delivered[n] += a.kgHa * a.p[n] / 100; });
      var kg = a.kgHa * areaHa;
      var bags = Math.ceil(kg / a.p.bagKg - 1e-9);
      var fullBags = Math.floor(kg / a.p.bagKg + 1e-9);
      var looseKg = Math.max(0, kg - fullBags * a.p.bagKg);
      if (looseKg < 0.05) looseKg = 0;
      totalBags += bags;
      var lineCost = a.p.pricePaise == null ? null : bags * a.p.pricePaise;
      if (lineCost === null) priced = false; else cost += lineCost;
      return {
        id: a.p.id, name: a.p.name, grade: gradeText(a.p), kgPerHa: a.kgHa, kg: kg,
        bagKg: a.p.bagKg, bags: bags, fullBags: fullBags, looseKg: looseKg,
        pricePaise: a.p.pricePaise, costPaise: lineCost
      };
    });
    var shortfall = {}, excess = {}, shortTotal = 0, excessTotal = 0;
    NUTS.forEach(function (n) {
      var d = delivered[n] - req[n];
      shortfall[n] = d < -TOL ? -d : 0;
      excess[n] = d > TOL ? d : 0;
      shortTotal += shortfall[n]; excessTotal += excess[n];
    });
    return {
      label: label, lines: lines, delivered: delivered, req: req, areaHa: areaHa,
      shortfall: shortfall, excess: excess, shortTotal: shortTotal, excessTotal: excessTotal,
      totalBags: totalBags, costPaise: lines.length && priced ? cost : null
    };
  }

  function gradeText(p) {
    function f(x) { return String(Math.round(x * 10) / 10); }
    return f(p.N) + "-" + f(p.P) + "-" + f(p.K);
  }

  // Order plans: complete plans first; then cheapest (when both priced); then fewest
  // bags; then least excess nutrient.
  function comparePlans(a, b) {
    var sa = a.shortTotal > TOL ? 1 : 0, sb = b.shortTotal > TOL ? 1 : 0;
    if (sa !== sb) return sa - sb;
    if (sa && Math.abs(a.shortTotal - b.shortTotal) > TOL) return a.shortTotal - b.shortTotal;
    if (a.costPaise != null && b.costPaise != null && a.costPaise !== b.costPaise) return a.costPaise - b.costPaise;
    if (a.totalBags !== b.totalBags) return a.totalBags - b.totalBags;
    return a.excessTotal - b.excessTotal;
  }

  function signature(plan) {
    return plan.lines.map(function (l) { return l.id + ":" + l.kgPerHa.toFixed(2); }).sort().join("|");
  }

  // All buy-list options for the card recommendation, best first.
  // products: validated product objects (only those with on=true are used).
  // prefs: optional { N: id, P: id, K: id } preferred straights.
  function plans(req, areaHa, products, prefs) {
    var avail = products.filter(function (p) { return p.on && p.bagKg > 0; });
    var out = [], seen = {};
    function push(carrier) {
      var amounts = buildPlan(carrier, avail, req, prefs);
      // Label by what is actually bought, so a deduped plan never claims the wrong basis.
      var label = amounts.map(function (a) { return a.p.name.replace(/ \(.*\)$/, ""); }).join(" + ");
      var plan = finish(amounts, req, areaHa, label);
      var sig = signature(plan);
      if (!plan.lines.length || seen[sig]) return;
      seen[sig] = true; out.push(plan);
    }
    push(null);
    avail.filter(function (p) { return p.kind === "X"; }).forEach(push);
    out.sort(comparePlans);
    return out;
  }

  // ---------- formatting ----------
  var INR = null;
  function rupees(paise) {
    if (paise == null) return "—";
    if (!INR) INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
    // Integer paise -> exact rupees string for the formatter (no float multiply of money).
    var sign = paise < 0 ? "-" : "", a = Math.abs(paise);
    return INR.format(sign + Math.floor(a / 100) + "." + String(a % 100).padStart(2, "0"));
  }
  function kgText(x) {
    var r = Math.round(x * 10) / 10;
    return r.toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " kg";
  }
  function bagsText(line) {
    var parts = [];
    if (line.fullBags > 0) parts.push(line.fullBags + " bag" + (line.fullBags === 1 ? "" : "s"));
    if (line.looseKg > 0) parts.push(kgText(line.looseKg) + " loose");
    return parts.join(" + ");
  }

  // Plain-text buy list for printing or sending to the dealer.
  function slipText(plan, meta) {
    var L = [];
    L.push("Fertilizer buy list" + (meta && meta.farmer ? " — " + meta.farmer : ""));
    if (meta && meta.crop) L.push("Crop: " + meta.crop);
    L.push("Card recommendation (kg/ha): N " + r1(plan.req.N) + ", P2O5 " + r1(plan.req.P) + ", K2O " + r1(plan.req.K));
    L.push("Plot: " + (meta && meta.areaText ? meta.areaText + " = " : "") + r3(plan.areaHa) + " ha");
    L.push("Option: " + plan.label);
    L.push("");
    plan.lines.forEach(function (l) {
      L.push("- " + l.name + (l.name.indexOf(l.grade) < 0 ? ", " + l.grade : "") + ": " + kgText(l.kg) + " -> buy " + l.bags + " x " + l.bagKg + " kg bag" + (l.bags === 1 ? "" : "s") +
        (l.costPaise != null ? " = " + rupees(l.costPaise) : ""));
    });
    L.push("Total: " + plan.totalBags + " bags" + (plan.costPaise != null ? ", " + rupees(plan.costPaise) : ""));
    NUTS.forEach(function (n) {
      var nm = n === "N" ? "N" : n === "P" ? "P2O5" : "K2O";
      if (plan.shortfall[n] > 0) L.push("Short of " + nm + " by " + r1(plan.shortfall[n]) + " kg/ha — no straight fertilizer in stock to top it up.");
      if (plan.excess[n] > 0) L.push("Extra " + nm + " " + r1(plan.excess[n]) + " kg/ha above the card.");
    });
    L.push("");
    L.push("Worked out with the Open MSME Soil Health Card buy-list tool from nominal grades; check the bag label and your agriculture officer's advice.");
    return L.join("\n");
  }
  function r1(x) { return String(Math.round(x * 10) / 10); }
  function r3(x) { return String(Math.round(x * 1000) / 1000); }

  var api = {
    HA_PER_ACRE: HA_PER_ACRE, AREA_HA: AREA_HA, CATALOG: CATALOG, TOL: TOL, MAX_CUSTOM: MAX_CUSTOM,
    parseNum: parseNum, parsePaise: parsePaise, kindOf: kindOf,
    validateInput: validateInput, validateProduct: validateProduct,
    noOvershoot: noOvershoot, buildPlan: buildPlan, finish: finish, plans: plans, comparePlans: comparePlans,
    rupees: rupees, kgText: kgText, bagsText: bagsText, gradeText: gradeText, slipText: slipText
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SHC = api;
})(typeof window !== "undefined" ? window : this);
