"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../assets/shc.js");

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

function catalog(over) {
  return S.CATALOG.map((c) => {
    const raw = Object.assign({}, c, { bagKg: String(c.bagKg), price: "" }, (over || {})[c.id] || {});
    const v = S.validateProduct(raw, false);
    assert.deepEqual(v.errors, []);
    return v.product;
  });
}
function only(ids, over) {
  return catalog(over).map((p) => Object.assign(p, { on: ids.includes(p.id) }));
}
const REQ = { N: 120, P: 60, K: 40 }; // worked example on the page and README

test("parseNum accepts plain decimals only", () => {
  assert.equal(S.parseNum("120"), 120);
  assert.equal(S.parseNum(" 1,200.5 "), 1200.5);
  assert.equal(S.parseNum(""), null);
  assert.ok(Number.isNaN(S.parseNum("-5")));
  assert.ok(Number.isNaN(S.parseNum("1e3")));
  assert.ok(Number.isNaN(S.parseNum("abc")));
});

test("parsePaise converts rupee text to integer paise without floats", () => {
  assert.equal(S.parsePaise("1350"), 135000);
  assert.equal(S.parsePaise("₹ 1,350.5"), 135050);
  assert.equal(S.parsePaise("266.05"), 26605);
  assert.equal(S.parsePaise(""), null);
  assert.ok(Number.isNaN(S.parsePaise("12.345")));
  assert.ok(Number.isNaN(S.parsePaise("-1")));
});

test("validateInput converts per-acre card doses and plot units to hectares", () => {
  const v = S.validateInput({ N: "48", P: "24", K: "16", basis: "acre", area: "2", areaUnit: "acre" });
  assert.deepEqual(v.errors, []);
  near(v.req.N, 48 / S.HA_PER_ACRE);
  near(v.areaHa, 2 * S.HA_PER_ACRE, 1e-9);
  const g = S.validateInput({ N: "100", P: "", K: "", basis: "ha", area: "40", areaUnit: "guntha" });
  near(g.areaHa, S.HA_PER_ACRE, 1e-9); // 40 guntha = 1 acre
  const c = S.validateInput({ N: "100", P: "", K: "", basis: "ha", area: "100", areaUnit: "cent" });
  near(c.areaHa, S.HA_PER_ACRE, 1e-9); // 100 cents = 1 acre
});

test("validateInput rejects empty, negative and oversized entries", () => {
  assert.ok(S.validateInput({ N: "", P: "", K: "", basis: "ha", area: "1", areaUnit: "ha" }).errors.length);
  assert.ok(S.validateInput({ N: "-1", P: "", K: "", basis: "ha", area: "1", areaUnit: "ha" }).errors.length);
  assert.ok(S.validateInput({ N: "100", P: "", K: "", basis: "ha", area: "0", areaUnit: "ha" }).errors.length);
  assert.ok(S.validateInput({ N: "100", P: "", K: "", basis: "ha", area: "1", areaUnit: "bigha" }).errors.length);
  assert.ok(S.validateInput({ N: "5000", P: "", K: "", basis: "ha", area: "1", areaUnit: "ha" }).errors.length);
});

test("validateProduct checks custom grades", () => {
  const ok = S.validateProduct({ id: "x1", name: "NPK 19-19-19", N: "19", P: "19", K: "19", bagKg: "25", price: "", on: true }, true);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.product.kind, "X");
  assert.equal(S.validateProduct({ id: "x2", name: "Zero", N: "0", P: "", K: "", bagKg: "50" }, true).errors.length, 1);
  assert.ok(S.validateProduct({ id: "x3", name: "Bad", N: "60", P: "60", K: "", bagKg: "50" }, true).errors.length);
  assert.ok(S.validateProduct({ id: "x4", name: "Bag", N: "46", P: "", K: "", bagKg: "0" }, true).errors.length);
  assert.ok(S.validateProduct({ id: "x5", name: "", N: "46", P: "", K: "", bagKg: "45" }, true).errors.length);
  assert.ok(S.validateProduct({ id: "x6", name: "P", N: "46", P: "", K: "", bagKg: "45", price: "abc" }, true).errors.length);
});

test("kindOf classifies straights and complexes", () => {
  const kinds = Object.fromEntries(catalog().map((p) => [p.id, p.kind]));
  assert.equal(kinds.urea, "N");
  assert.equal(kinds.ssp, "P");
  assert.equal(kinds.mop, "K");
  assert.equal(kinds.dap, "X");
  assert.equal(kinds.c102626, "X");
});

test("straight-only plan: SSP + MOP + urea for 120:60:40 on 1 ha", () => {
  const ps = S.plans(REQ, 1, only(["urea", "ssp", "mop"]));
  assert.equal(ps.length, 1);
  const kg = Object.fromEntries(ps[0].lines.map((l) => [l.id, l.kgPerHa]));
  near(kg.ssp, 375);         // 60 / 16 %
  near(kg.mop, 66.667);      // 40 / 60 %
  near(kg.urea, 260.87);     // 120 / 46 %
  assert.equal(ps[0].shortTotal, 0);
  assert.equal(ps[0].excessTotal, 0);
});

test("DAP plan: DAP sized by P, urea tops up the rest of N", () => {
  const ps = S.plans(REQ, 1, only(["urea", "dap", "mop"]));
  const p = ps.find((x) => x.lines.some((l) => l.id === "dap"));
  const kg = Object.fromEntries(p.lines.map((l) => [l.id, l.kgPerHa]));
  near(kg.dap, 130.435);                     // 60 / 46 %
  near(kg.urea, (120 - 130.435 * 0.18) / 0.46); // N left after DAP's 18 %
  near(kg.mop, 66.667);
  near(p.delivered.N, 120); near(p.delivered.P, 60); near(p.delivered.K, 40);
});

test("complex is capped so no nutrient overshoots; SSP tops up P", () => {
  const ps = S.plans(REQ, 1, only(["urea", "ssp", "mop", "c102626"]));
  const p = ps.find((x) => x.lines.some((l) => l.id === "c102626"));
  const kg = Object.fromEntries(p.lines.map((l) => [l.id, l.kgPerHa]));
  near(kg.c102626, 153.846); // K-limited: 40 / 26 %
  near(kg.ssp, 125);         // P left 60 - 40 = 20 -> / 16 %
  assert.equal(kg.mop, undefined); // complex already met K
  near(kg.urea, (120 - 15.3846) / 0.46);
  assert.equal(p.excessTotal, 0);
});

test("without a straight P, the richest-P product covers the gap (DAP)", () => {
  const ps = S.plans({ N: 0, P: 46, K: 0 }, 1, only(["dap", "urea"]));
  assert.equal(ps.length, 1);
  const p = ps[0];
  near(p.lines[0].kgPerHa, 100);
  near(p.excess.N, 18); // DAP's N is unavoidable; reported, not hidden
});

test("shortfall is reported when nothing in stock carries a nutrient", () => {
  const ps = S.plans(REQ, 1, only(["urea", "ssp"]));
  near(ps[0].shortfall.K, 40);
  assert.equal(ps[0].shortfall.N, 0);
});

test("bags round up per bag size, with loose kg", () => {
  const ps = S.plans(REQ, S.HA_PER_ACRE, only(["urea", "ssp", "mop"])); // 1 acre
  const l = Object.fromEntries(ps[0].lines.map((x) => [x.id, x]));
  near(l.urea.kg, 260.87 * S.HA_PER_ACRE);   // ~105.57 kg
  assert.equal(l.urea.bags, 3);              // 45 kg bags
  assert.equal(l.urea.fullBags, 2);
  near(l.urea.looseKg, l.urea.kg - 90);
  assert.equal(l.ssp.bags, 4);               // 151.8 kg in 50 kg bags
  assert.equal(l.mop.bags, 1);
  assert.equal(ps[0].totalBags, 8);
  assert.equal(S.bagsText(l.mop), "27 kg loose");
  assert.match(S.bagsText(l.urea), /^2 bags \+ 15\.6 kg loose$/);
});

test("exact multiple of the bag size is not rounded up", () => {
  const ps = S.plans({ N: 46 * 45 / 100, P: 0, K: 0 }, 1, only(["urea"])); // exactly 45 kg urea
  assert.equal(ps[0].lines[0].bags, 1);
  assert.equal(ps[0].lines[0].looseKg, 0);
});

test("cost is integer paise on whole bags; options sort cheapest first", () => {
  const prices = { urea: { price: "266.50" }, ssp: { price: "500" }, mop: { price: "1700" }, dap: { price: "1350" } };
  const ps = S.plans(REQ, 1, only(["urea", "ssp", "mop", "dap"], prices));
  assert.equal(ps.length, 2);
  for (const p of ps) {
    assert.ok(Number.isInteger(p.costPaise));
    const sum = p.lines.reduce((s, l) => s + l.bags * l.pricePaise, 0);
    assert.equal(p.costPaise, sum);
  }
  assert.ok(ps[0].costPaise <= ps[1].costPaise);
  // straights: urea 261 kg -> 6 bags, SSP 375 -> 8, MOP 66.7 -> 2
  const st = ps.find((p) => p.lines.some((l) => l.id === "ssp"));
  assert.equal(st.label, "Single super phosphate + Muriate of potash + Urea");
  assert.equal(st.costPaise, 6 * 26650 + 8 * 50000 + 2 * 170000);
});

test("a plan with an unpriced product has no total cost", () => {
  const ps = S.plans(REQ, 1, only(["urea", "ssp", "mop"], { urea: { price: "266.50" } }));
  assert.equal(ps[0].costPaise, null);
});

test("complete plans outrank plans with a shortfall", () => {
  const a = { shortTotal: 10, costPaise: 1, totalBags: 1, excessTotal: 0 };
  const b = { shortTotal: 0, costPaise: 999, totalBags: 9, excessTotal: 5 };
  assert.ok(S.comparePlans(b, a) < 0);
});

test("duplicate plans are dropped and unavailable products ignored", () => {
  const ps = S.plans({ N: 100, P: 0, K: 0 }, 1, only(["urea", "dap", "c102626"]));
  // DAP and 10-26-26 contribute nothing when P/K are 0, so all three collapse to urea only.
  assert.equal(ps.length, 1);
  assert.deepEqual(ps[0].lines.map((l) => l.id), ["urea"]);
});

test("preferred straight is honoured when in stock", () => {
  const ps = S.plans({ N: 100, P: 0, K: 0 }, 1, only(["urea", "as"]), { N: "as" });
  assert.equal(ps[0].lines[0].id, "as");
  near(ps[0].lines[0].kgPerHa, 100 / 0.206);
});

test("rupees formats integer paise exactly", () => {
  assert.equal(S.rupees(26650), "₹266.50");
  assert.equal(S.rupees(123456789), "₹12,34,567.89");
  assert.equal(S.rupees(null), "—");
});

test("slipText lists every line, totals and excess", () => {
  const prices = { urea: { price: "266.50" }, mop: { price: "1700" }, dap: { price: "1350" } };
  const p = S.plans(REQ, 1, only(["urea", "dap", "mop"], prices))[0];
  const t = S.slipText(p, { farmer: "R. Kumar", crop: "Paddy", areaText: "1 ha" });
  assert.match(t, /R\. Kumar/);
  assert.match(t, /DAP 18-46-0/);
  assert.match(t, /Total: \d+ bags, ₹/);
});
