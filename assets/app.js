/* DOM glue for the Soil Health Card buy-list. All maths lives in shc.js. No network. */
(function () {
  "use strict";
  var S = window.SHC;
  var KEY = "omsme-shc-stock";
  var $ = function (id) { return document.getElementById(id); };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "class") e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }

  // ---------- dealer stock (persisted in this browser only) ----------
  function defaults() {
    return {
      rows: S.CATALOG.map(function (c) { return { id: c.id, on: c.on, bagKg: String(c.bagKg), price: "" }; }),
      custom: []
    };
  }
  function load() {
    var st = defaults();
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && Array.isArray(saved.rows)) {
        st.rows.forEach(function (r) {
          var s = saved.rows.filter(function (x) { return x && x.id === r.id; })[0];
          if (s) { r.on = !!s.on; r.bagKg = String(s.bagKg || r.bagKg).slice(0, 8); r.price = String(s.price || "").slice(0, 14); }
        });
      }
      if (saved && Array.isArray(saved.custom)) {
        st.custom = saved.custom.slice(0, S.MAX_CUSTOM).filter(function (c) { return c && typeof c.id === "string"; }).map(function (c) {
          return { id: c.id, name: String(c.name || "").slice(0, 40), N: String(c.N || ""), P: String(c.P || ""), K: String(c.K || ""),
            bagKg: String(c.bagKg || "50"), price: String(c.price || ""), on: c.on !== false };
        });
      }
    } catch (e) { /* corrupt or blocked storage: fall back to defaults */ }
    return st;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(stock)); } catch (e) { /* private mode */ } }

  var stock = load();
  var basis = "ha";
  var chosen = null; // label of the option the user picked; falls back to the best one

  function catOf(id) { return S.CATALOG.filter(function (c) { return c.id === id; })[0]; }

  function inputCell(row, field, label) {
    var i = h("input", { type: "text", inputmode: "decimal", value: row[field], "aria-label": label, class: "mini" });
    i.addEventListener("input", function () { row[field] = i.value; save(); compute(); });
    return h("td", { class: "num" }, [i]);
  }

  function renderStock() {
    var tb = $("stock");
    tb.textContent = "";
    stock.rows.forEach(function (r) {
      var c = catOf(r.id);
      tb.appendChild(stockRow(r, c.name, S.gradeText(c), null));
    });
    stock.custom.forEach(function (r, idx) {
      var v = S.validateProduct(r, true).product;
      var del = h("button", { type: "button", class: "btn small danger", "aria-label": "Remove " + r.name, text: "Remove" });
      del.addEventListener("click", function () { stock.custom.splice(idx, 1); save(); renderStock(); compute(); });
      tb.appendChild(stockRow(r, r.name, S.gradeText(v), del));
    });
  }
  function stockRow(r, name, grade, extra) {
    var cb = h("input", { type: "checkbox", "aria-label": "In stock: " + name });
    cb.checked = r.on;
    cb.addEventListener("change", function () { r.on = cb.checked; save(); compute(); });
    return h("tr", {}, [
      h("td", {}, [cb]),
      h("td", {}, [name, extra ? " " : null, extra]),
      h("td", { class: "num", text: grade }),
      inputCell(r, "bagKg", "Bag kg: " + name),
      inputCell(r, "price", "Price in rupees per bag: " + name)
    ]);
  }

  $("cAdd").addEventListener("click", function () {
    var raw = { id: "custom-" + Date.now().toString(36), name: $("cName").value, N: $("cN").value, P: $("cP").value, K: $("cK").value,
      bagKg: $("cBag").value, price: "", on: true };
    var v = S.validateProduct(raw, true);
    var err = $("cErr");
    if (stock.custom.length >= S.MAX_CUSTOM) v.errors.push("Up to " + S.MAX_CUSTOM + " extra grades.");
    if (v.errors.length) { err.textContent = v.errors.join(" "); err.hidden = false; return; }
    err.hidden = true;
    raw.name = v.product.name;
    stock.custom.push(raw);
    ["cName", "cN", "cP", "cK"].forEach(function (id) { $(id).value = ""; });
    save(); renderStock(); compute();
  });

  // ---------- compute & render ----------
  var NAMES = { N: "N", P: "P₂O₅", K: "K₂O" };
  function r1(x) { return (Math.round(x * 10) / 10).toLocaleString("en-IN", { maximumFractionDigits: 1 }); }
  var current = null;

  function products(errors) {
    var out = [];
    stock.rows.forEach(function (r) {
      var v = S.validateProduct(Object.assign({}, catOf(r.id), { bagKg: r.bagKg, price: r.price, on: r.on }), false);
      if (r.on) errors.push.apply(errors, v.errors);
      out.push(v.product);
    });
    stock.custom.forEach(function (r) {
      var v = S.validateProduct(r, true);
      if (r.on) errors.push.apply(errors, v.errors);
      out.push(v.product);
    });
    return out;
  }

  function compute() {
    var v = S.validateInput({ N: $("n").value, P: $("p").value, K: $("k").value, basis: basis, area: $("area").value, areaUnit: $("unit").value });
    var errors = v.errors.slice();
    var prods = products(errors);
    var list = errors.length ? [] : S.plans(v.req, v.areaHa, prods, { N: $("prefN").value, K: $("prefK").value });
    if (!errors.length && !list.length) errors.push("Nothing in stock supplies these nutrients. Tick at least one fertilizer.");
    var eb = $("errors");
    eb.textContent = "";
    if (errors.length) {
      eb.appendChild(h("strong", { text: "Check these:" }));
      eb.appendChild(h("ul", {}, errors.map(function (e) { return h("li", { text: e }); })));
    }
    eb.hidden = !errors.length;
    $("result").hidden = !!errors.length;
    if (errors.length) { current = null; return; }

    var idx = 0;
    list.forEach(function (p, i) { if (p.label === chosen) idx = i; });
    current = list[idx];
    renderPlan(current, idx, list.length);
    renderOptions(list, idx);
  }

  function renderPlan(p, idx, n) {
    var priced = p.costPaise != null;
    $("optK").textContent = "Option " + (idx + 1) + " of " + n + (idx === 0 ? " · best match" : "") + " · " + p.label;
    $("optV").textContent = p.totalBags + " bag" + (p.totalBags === 1 ? "" : "s");
    $("optSub").textContent = priced ? S.rupees(p.costPaise) + " total at the prices entered" : "Enter ₹ per bag in the stock table to see the cost.";

    var tb = $("lines");
    tb.textContent = "";
    p.lines.forEach(function (l) {
      tb.appendChild(h("tr", {}, [
        h("td", {}, l.name.indexOf(l.grade) < 0 ? [l.name, h("br"), h("span", { class: "hint", text: l.grade })] : [l.name]),
        h("td", { class: "num" }, [S.kgText(l.kg), h("br"), h("span", { class: "hint wrap", text: "= " + S.bagsText(l) })]),
        h("td", { class: "num" }, [h("strong", { text: l.bags + " × " + l.bagKg + " kg" }), h("br"),
          h("span", { class: "hint", text: l.costPaise == null ? "no price" : S.rupees(l.costPaise) })])
      ]));
    });
    tb.appendChild(h("tr", { class: "total" }, [
      h("td", { text: "Total" }), h("td", {}),
      h("td", { class: "num" }, [p.totalBags + " bags", priced ? h("br") : null, priced ? S.rupees(p.costPaise) : null])
    ]));

    var cb = $("check");
    cb.textContent = "";
    var warn = $("warn");
    warn.textContent = "";
    ["N", "P", "K"].forEach(function (k) {
      var d = p.delivered[k] - p.req[k];
      var diff = Math.abs(d) <= S.TOL ? "met" : (d > 0 ? "+" : "−") + r1(Math.abs(d));
      cb.appendChild(h("tr", {}, [
        h("td", { text: NAMES[k] }), h("td", { class: "num", text: r1(p.req[k]) }),
        h("td", { class: "num", text: r1(p.delivered[k]) }), h("td", { class: "num" + (p.shortfall[k] ? " neg" : ""), text: diff })
      ]));
      if (p.shortfall[k]) warn.appendChild(h("li", { text: "Short of " + NAMES[k] + " by " + r1(p.shortfall[k]) + " kg/ha. Nothing in stock tops it up." }));
      if (p.excess[k]) warn.appendChild(h("li", { text: r1(p.excess[k]) + " kg/ha more " + NAMES[k] + " than the card, which this grade cannot avoid." }));
    });
  }

  function renderOptions(list, idx) {
    var ol = $("options");
    ol.textContent = "";
    list.forEach(function (p, i) {
      var meta = p.totalBags + " bags" + (p.costPaise != null ? " · " + S.rupees(p.costPaise) : "") +
        (p.shortTotal > S.TOL ? " · incomplete" : "") + (p.excessTotal > S.TOL ? " · some excess" : "");
      var b = h("button", { type: "button", class: "opt", "aria-pressed": i === idx ? "true" : "false" },
        [h("span", { class: "opt-l", text: p.label }), h("span", { class: "opt-m", text: meta })]);
      b.addEventListener("click", function () { chosen = p.label; compute(); });
      ol.appendChild(h("li", {}, [b]));
    });
  }

  function slip() {
    if (!current) return "";
    var unit = $("unit");
    return S.slipText(current, { farmer: $("farmer").value.trim(), crop: $("crop").value.trim(),
      areaText: $("area").value.trim() + " " + unit.options[unit.selectedIndex].text.replace(/ \(.*\)$/, "") });
  }

  // ---------- events ----------
  ["n", "p", "k", "area", "unit", "prefN", "prefK", "farmer", "crop"].forEach(function (id) {
    $(id).addEventListener("input", function () { if (id !== "farmer" && id !== "crop") chosen = null; compute(); });
  });
  var basisBtns = document.querySelectorAll("[data-basis]");
  Array.prototype.forEach.call(basisBtns, function (b) {
    b.addEventListener("click", function () {
      basis = b.getAttribute("data-basis");
      Array.prototype.forEach.call(basisBtns, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      chosen = null; compute();
    });
  });
  $("print").addEventListener("click", function () { window.print(); });
  $("copy").addEventListener("click", function () {
    var t = slip(), msg = $("copyMsg");
    if (!navigator.clipboard) { msg.textContent = "Copy is not available in this browser. Use Print instead."; return; }
    navigator.clipboard.writeText(t).then(function () { msg.textContent = "Buy list copied. Paste it into a message to the dealer."; },
      function () { msg.textContent = "Could not copy. Use Print instead."; });
  });
  $("reset").addEventListener("click", function () {
    ["n", "p", "k", "farmer"].forEach(function (id) { $(id).value = ""; });
    $("area").value = "1";
    chosen = null; $("copyMsg").textContent = "";
    compute();
    $("n").focus();
  });

  renderStock();
  compute();
})();
