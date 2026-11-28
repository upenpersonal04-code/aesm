/* Prakhar Stage 2 + 3 add-ons. Loaded after the main script in index.html.
   Adds: History, Map, Planner (sizing + savings), Demo, Profile pages; PDF report + share link;
   alert notifications; TensorFlow.js forecast; hardware sensors card; Hindi/English toggle. */
(() => {
"use strict";
let LANG = "en"; try { LANG = localStorage.getItem("pk-lang") || "en"; } catch (e) {}
const t = k => PKI18N.t(k, LANG);
const LS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, SV = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const sum = (o, k) => Object.values(o).reduce((a, d) => a + d[k], 0), nd = o => Math.max(1, Object.keys(o).length);

/* ---------- navigation and icons ---------- */
Object.assign(ICN, {
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  map: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  planner: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', demo: '<path d="M7 4l13 8-13 8z"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>' });
const EN = {}; // original English labels
[["history", "History"], ["map", "Map"], ["planner", "Planner"], ["demo", "Demo"], ["profile", "Profile"]].forEach(n => NAV.splice(NAV.findIndex(x => x[0] == "settings"), 0, n));
NAV.forEach(n => EN[n[0]] = n[1]);
const relabel = () => NAV.forEach(n => n[1] = t(EN[n[0]]));

/* ---------- small chart + report helpers ---------- */
const svg = (arrs, cols, h = 120) => { const all = arrs.flat(); if (all.length < 2) return '<p class="mut">No data yet.</p>';
  const mn = Math.min(...all, 0), mx = Math.max(...all, 1), w = 600;
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h}px">` + arrs.map((a, j) => `<polyline fill="none" stroke="${cols[j]}" stroke-width="2" points="${a.map((v, i) => (i / Math.max(a.length - 1, 1) * w).toFixed(1) + "," + (h - 4 - (v - mn) / (mx - mn || 1) * (h - 8)).toFixed(1)).join(" ")}"/>`).join("") + "</svg>"; };
const repData = s => { const i = Math.max(...Object.keys(s.days).map(Number)), d = s.days[i];
  return { title: "Prakhar daily report: " + s.p.name + " · " + dstr(i) + " (simulation)",
    lines: [`Generated ${d.gen.toFixed(0)} kWh · Used ${d.used.toFixed(0)} kWh · Stored ${d.stored.toFixed(0)} kWh · Wasted ${d.wasted.toFixed(0)} kWh`, `Battery ${d.soc.toFixed(0)}%, health ${d.soh.toFixed(2)}%. Alerts today: ${s.alerts.filter(a => Math.floor(a.t / 1440) == i).length}.`, "All plant data is simulated."],
    series: s.hist.slice(-96).map(x => +x.soc.toFixed(1)) }; };
const repHtml = r => `<img src="assets/prakhar-logo.png" alt="Prakhar" style="height:56px"><h1>${esc(r.title)}</h1>${r.lines.map(l => `<p>${esc(l)}</p>`).join("")}<h3>Battery charge (%), recent readings</h3>${svg([r.series], ["#2557c5"])}`;

/* ---------- History page, report, share link, hardware ---------- */
const day = n => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
pages.history = { b: () => `<div class="card"><h3>${t("History")}</h3><div class="row"><select id="hp">${PL.map((p, i) => `<option value="${i}" ${PL[i] == cur.p ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select><label>From <input type="date" id="hf" value="${day(7)}"></label><label>To <input type="date" id="ht" value="${day(0)}"></label><button class="p" onclick="PK.hist()">${t("Show")}</button></div><p class="mut">Readings are saved on the server every 20 seconds while an Operator or Admin is signed in.</p><div id="hc"></div><div class="sc" id="hr"></div></div>
<div class="card"><h3>Report</h3><div class="row"><button onclick="PK.print()">${t("Print / save as PDF")}</button><button class="p" onclick="PK.share()">${t("Create share link")}</button></div><div id="sl" class="mut" style="margin-top:8px"></div></div>
<div class="card"><h3>Hardware sensors (ESP32)</h3><p class="mut">A device posts readings to <code>/api/ingest</code> with an <code>X-Device-Key</code> header. Readings are checked for range before they are stored.</p>${isAdm() ? `<div class="row"><button onclick="PK.key()">Generate device key</button></div><pre id="dk" class="mut" style="white-space:pre-wrap"></pre>` : ""}<div class="sc" id="dv"></div></div>`,
  u: () => { const e = $("#dv"); if (e && !e.dataset.d) { e.dataset.d = 1; PK.dev(); } } };

/* ---------- Plants map ---------- */
const GEO = [[28.2478, 77.07], [28.42, 77.03], [28.10, 77.0]], XY = g => [(g[1] - 76.9) / .3 * 400, (1 - (g[0] - 28.0) / .5) * 300];
const pins = () => PL.map((p, i) => { const s = getS(i), st = stat(s), [x, y] = XY(GEO[i]), c = { o: "var(--ok)", w: "var(--wr)", f: "var(--er)" }[st[1]];
  return `<g style="cursor:pointer" onclick="selP(${i});location.hash='dashboard'"><circle cx="${x}" cy="${y}" r="11" fill="${c}" stroke="#fff" stroke-width="2"/><text x="${x + 16}" y="${y - 2}" style="font-weight:600">${esc(p.name)}</text><text x="${x + 16}" y="${y + 14}" style="font-size:12px">${st[0]} · battery ${s.soc.toFixed(0)}%</text></g>`; }).join("");
pages.map = { b: () => `<div class="card"><h3>${t("Plants map")}</h3><svg viewBox="0 0 400 300" style="width:100%;max-height:70vh;background:var(--bg);border-radius:12px"><path d="M0 230 Q120 200 220 235 T400 215" fill="none" stroke="var(--bd)" stroke-width="3"/><g id="pins"></g></svg><p class="mut">Approximate positions. Tap a pin to open that plant on the dashboard.</p></div>`, u: () => { const e = $("#pins"); if (e) e.innerHTML = pins(); } };

/* ---------- Planner: sizing advisor + savings ---------- */
const sim = (S, B) => { const s = mk({ ...cur.p, S, B }), n = nd(s.days);
  return { wasted: sum(s.days, "wasted") / n, unmet: sum(s.days, "unmet") / n, out: sum(s.days, "out") / n, bO: sum(s.days, "bO") / n, dz: sum(s.days, "dz") / n }; };
pages.planner = { b: s => `<div class="g2"><div class="card"><h3>${t("Sizing advisor")}</h3><p class="mut">Re-runs 3 simulated days with the sizes you pick.</p>
<label>Solar: <b id="vS">${s.p.S}</b> kW <input type="range" id="pS" min="10" max="120" value="${s.p.S}" oninput="PK.plan()" style="width:100%"></label>
<label>Battery: <b id="vB">${s.p.B}</b> kWh <input type="range" id="pB" min="20" max="400" step="10" value="${s.p.B}" oninput="PK.plan()" style="width:100%"></label><div class="sc" id="po"></div></div>
<div class="card"><h3>${t("Savings vs diesel")}</h3><p class="mut">Assumptions (change them): a diesel generator burns the litres per hour below, at the price per litre below, and 12 kg CO₂ per generator hour (same figure as the Impact page).</p>
<div class="row"><label>Litres per hour <input type="number" id="sL" value="4.5" step="0.5" style="width:80px" oninput="PK.save()"></label><label>₹ per litre <input type="number" id="sP" value="95" style="width:80px" oninput="PK.save()"></label><label>Count only <input type="number" id="sF" value="50" min="10" max="100" style="width:70px" oninput="PK.save()">% of simulated savings</label></div><div id="so"></div></div></div>`,
  u: () => { const o = $("#po"); if (o && !o.dataset.d) { o.dataset.d = 1; PK.plan(); PK.save(); } } };

/* ---------- Profile: password, devices, notifications, language ---------- */
const NS = () => LS("pk-notif", { on: false, rule: "critical", ch: "SMS", phone: "" });
pages.profile = { b: () => { const n = NS(); return `<div class="g2"><div class="card"><h3>${t("Profile")}</h3><p><b>${esc(ME.u)}</b> · ${ME.r}</p>
<h3>${t("Change password")}</h3><div class="row" style="flex-direction:column;align-items:stretch"><input type="password" id="op" placeholder="Current password" autocomplete="current-password"><input type="password" id="np" placeholder="New password (8+ characters)" autocomplete="new-password"><button class="p" onclick="PK.pw()">${t("Change password")}</button></div>
<div class="row" style="margin-top:10px"><button onclick="PK.outAll()">${t("Sign out everywhere")}</button></div><p class="mut">Changing the password also signs out your other devices.</p></div>
<div class="card"><h3>Alert notifications</h3><div class="row" style="flex-direction:column;align-items:stretch"><label><input type="checkbox" id="nOn" ${n.on ? "checked" : ""} onchange="PK.notif()"> Browser pop-ups</label>
<label>Send me <select id="nR" onchange="PK.notif()"><option value="critical" ${n.rule == "critical" ? "selected" : ""}>critical alerts only</option><option value="warning" ${n.rule == "warning" ? "selected" : ""}>warnings and critical</option></select></label>
<label>Simulated message via <select id="nC" onchange="PK.notif()"><option ${n.ch == "SMS" ? "selected" : ""}>SMS</option><option ${n.ch == "WhatsApp" ? "selected" : ""}>WhatsApp</option></select></label>
<input id="nP" placeholder="Phone number (kept in this browser only)" value="${esc(n.phone)}" onchange="PK.notif()"><button onclick="PK.test()">Send a test alert</button></div><p class="mut">SMS and WhatsApp are simulated: messages appear in the outbox below, nothing is really sent.</p><div class="sc" id="ob"></div></div></div>`; },
  u: () => { const e = $("#ob"); if (e) e.innerHTML = "<table>" + LS("pk-out", []).map(m => `<tr><td>${esc(m.at)}</td><td>${m.ch} → ${esc(m.to || "(no number)")}</td><td>${esc(m.text)}</td></tr>`).join("") + "</table>"; } };

/* ---------- Guided demo (runs on its own fresh plant, then restores yours) ---------- */
let demo = null;
const STEPS = [[0, "Sunny morning. Solar is strong, so Prakhar charges the battery with the surplus.", s => { s.sc = "sunny"; }], [35, "A cloud front arrives. Solar output drops and the forecast adjusts.", s => { s.sc = "cloudy"; }],
  [70, "Fault! The solar panels lose efficiency (for example, dust or a failing string).", s => { s.f.solar = true; }], [100, "Alert fired. Watch the Alerts page: Prakhar raised a warning with a suggested action.", () => {}],
  [125, "Prakhar reacts: it protects the clinic and lights first and sheds non-critical loads if the battery runs low.", s => { s.sc = "windy"; }], [155, "Fault cleared. Wind and sun recover and the battery charges again.", s => { s.f = {}; s.sc = "sunny"; }]];
const bar = m => { let b = $("#demobar"); if (!b) { b = document.createElement("div"); b.id = "demobar"; b.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(var(--hh,64px) + 8px);z-index:9;max-width:92vw;background:var(--ac);color:#fff;padding:10px 16px;border-radius:12px;box-shadow:var(--sh);font-weight:600"; document.body.appendChild(b); } b.style.display = m ? "" : "none"; b.textContent = m || ""; };
const stopDemo = () => { if (!demo) return; clearInterval(demo.id); cur = demo.old; demo = null; bar(""); go(); };
const startDemo = () => { if (demo) return stopDemo(); const s = mk(PL[0]); s.speed = 30; s.run = true; s.auto = true; demo = { old: cur, n: 0, id: 0 }; cur = s; location.hash = "dashboard"; go();
  demo.id = setInterval(() => { const st = STEPS.find(x => x[0] == demo.n); if (st) { st[2](cur); bar("Demo " + Math.floor(demo.n / 60) + ":" + pad(demo.n % 60) + " · " + st[1]); } if (++demo.n > 180) { stopDemo(); toast("Demo finished"); } }, 1000); };
pages.demo = { b: () => `<div class="card"><h3>3-minute guided demo</h3><p>A sunny day, a cloud front, a solar fault, an alert and Prakhar's reaction, all on a fresh simulated plant. Your own plant settings are restored when it ends.</p><button class="p" onclick="PK.demo()">${demo ? t("Stop demo") : t("Start demo")}</button></div>`, u: () => {} };

/* ---------- Learned forecast (TensorFlow.js, trained in the browser) ---------- */
const mlCard = `<div class="card"><h3>Learned forecast (TensorFlow.js)</h3><p class="mut">Trains a small neural network in your browser to predict solar output one hour ahead, then compares its error with the statistical baseline on readings it has not seen.</p><button class="p" onclick="PK.train()">Train model</button><p id="mlo" class="mut"></p></div>`;
const D0p = pages.dashboard; pages.dashboard = { b: s => D0p.b(s) + mlCard, u: D0p.u };
async function train() { const s = cur, P = s.p, o = $("#mlo"); try {
  o.textContent = "Loading TensorFlow.js…";
  if (!window.tf) await new Promise((ok, no) => { const e = document.createElement("script"); e.src = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js"; e.onload = ok; e.onerror = () => no(new Error("Could not load TensorFlow.js. Check your internet connection.")); document.head.appendChild(e); });
  const H = s.hist, K = 12, X = [], Y = [], B = [];
  for (let i = 0; i + K < H.length; i++) { const a = H[i], b = H[i + K], h = (b.t % 1440) / 60; X.push([Math.sin(h / 24 * 6.2832), Math.cos(h / 24 * 6.2832), a.sol / P.S, a.cl]); Y.push([b.sol / P.S]); B.push(b.fs / P.S); }
  if (X.length < 80) throw new Error("Not enough history yet. Let the simulation run a little longer.");
  const cut = Math.floor(X.length * .75); o.textContent = "Training…"; await tf.nextFrame();
  const m = tf.sequential({ layers: [tf.layers.dense({ units: 16, activation: "relu", inputShape: [4] }), tf.layers.dense({ units: 8, activation: "relu" }), tf.layers.dense({ units: 1 })] });
  m.compile({ optimizer: tf.train.adam(.01), loss: "meanSquaredError" });
  const xt = tf.tensor2d(X.slice(0, cut)), yt = tf.tensor2d(Y.slice(0, cut)); await m.fit(xt, yt, { epochs: 80, batchSize: 32, shuffle: true, verbose: 0 });
  const pr = await m.predict(tf.tensor2d(X.slice(cut))).data(), te = Y.slice(cut).map(v => v[0]), n = te.length;
  const mae = pr.reduce((a, v, i) => a + Math.abs(v - te[i]), 0) / n * P.S, base = B.slice(cut).reduce((a, v, i) => a + Math.abs(v - te[i]), 0) / n * P.S;
  const nx = (await m.predict(tf.tensor2d([X[X.length - 1]])).data())[0] * P.S; xt.dispose(); yt.dispose(); PK.model = m;
  o.textContent = `Learned model error: ${mae.toFixed(2)} kW. Baseline error: ${base.toFixed(2)} kW (${n} unseen readings). ` + (mae < base ? `The learned model is ${((1 - mae / base) * 100).toFixed(0)}% more accurate.` : "The baseline is still better here; more history may help.") + ` Latest one-hour-ahead solar estimate: ${Math.max(0, nx).toFixed(1)} kW.`;
} catch (e) { o.textContent = e.message; } }

/* ---------- Alert notifications ---------- */
const seen = new Set(); let primed = false;
const outbox = (text, n) => { const o = LS("pk-out", []); o.unshift({ at: new Date().toLocaleTimeString(), ch: n.ch, to: n.phone, text }); SV("pk-out", o.slice(0, 30)); };
const notify = (text, n) => { toast(text); outbox(text, n); if (n.on && window.Notification && Notification.permission == "granted") try { new Notification("Prakhar", { body: text, icon: "assets/prakhar-icon.png" }); } catch (e) {} };
setInterval(() => { if (!ME) return; const n = NS(), ok = a => a.st != "resolved" && (a.sev == "critical" || (n.rule == "warning" && a.sev == "warning"));
  Object.keys(ST).forEach(i => ST[i].alerts.forEach(a => { const k = i + ":" + a.id + ":" + ST[i].p.name; if (!seen.has(k)) { seen.add(k); if (primed && ok(a)) notify(ST[i].p.name + ": " + a.msg, n); } })); primed = true; }, 2000);

/* ---------- Auto-save readings to the server (Operators and Admins only) ---------- */
setInterval(() => { if (!ME || !isOp() || demo) return; Object.keys(ST).forEach(i => { const h = ST[i].hist.slice(-1); if (h.length) api("history", { plant: +i, rows: h.map(x => ({ sol: x.sol, win: x.win, load: x.load, soc: x.soc })) }).catch(() => {}); }); }, 20000);

/* ---------- Shared report page (opens without login) ---------- */
async function pubReport() { const m = location.hash.match(/^#r-([0-9a-f]{18})$/); if (!m) return; $("#nav").style.display = "none";
  try { const r = await (await fetch("/api/shared/" + m[1])).json(); if (r.error) throw new Error(r.error); $("#app").innerHTML = `<div class="card">${repHtml(r.report)}<p class="mut">Read-only report shared by ${esc(r.by)}.</p><button onclick="window.print()">${t("Print / save as PDF")}</button></div>`; }
  catch (e) { $("#app").innerHTML = `<div class="card"><h3>${esc(e.message)}</h3></div>`; } }
addEventListener("hashchange", () => setTimeout(pubReport, 0)); setTimeout(pubReport, 0);

/* ---------- Actions used by the buttons ---------- */
const E = f => async (...a) => { try { await f(...a); } catch (e) { toast(e.message); } };
window.PK = { model: null, demo: startDemo, train,
  hist: E(async () => { const j = await api(`history?plant=${$("#hp").value}&from=${$("#hf").value}&to=${$("#ht").value}`), r = j.rows;
    $("#hc").innerHTML = r.length ? svg([r.map(x => x.sol + x.win), r.map(x => x.load)], ["#16a34a", "#d97706"]) + '<p class="mut">Green: solar + wind (kW). Orange: load (kW).</p>' : '<p class="mut">No saved readings in this range yet. Sign in as an Operator and leave the app open.</p>';
    $("#hr").innerHTML = r.length ? "<table><tr><th>Time</th><th>Solar</th><th>Wind</th><th>Load</th><th>Battery %</th></tr>" + r.slice(-15).reverse().map(x => `<tr><td>${new Date(x.ts).toLocaleString()}</td><td>${x.sol}</td><td>${x.win}</td><td>${x.load}</td><td>${x.soc}</td></tr>`).join("") + "</table>" : ""; }),
  print: () => { $("#prt").innerHTML = repHtml(repData(cur)); try { window.print(); } catch (e) { toast("Printing is blocked here"); } },
  share: E(async () => { const j = await api("share", { report: repData(cur) }), u = location.origin + "/#r-" + j.id; $("#sl").innerHTML = `Read-only link: <input readonly value="${u}" style="width:min(420px,100%)" onclick="this.select()">`; }),
  key: E(async () => { const j = await api("device-key", {}); $("#dk").textContent = `Device key (shown once): ${j.key}\n\ncurl -X POST ${location.origin}/api/ingest -H "X-Device-Key: ${j.key}" -H "Content-Type: application/json" -d '{"plant":0,"solar":12.3,"wind":3.1,"load":9.8,"soc":64}'`; }),
  dev: E(async () => { const j = await api("devices"), L = Object.entries(j.live); $("#dv").innerHTML = L.length ? "<table><tr><th>Plant</th><th>Last seen</th><th>Solar</th><th>Wind</th><th>Load</th></tr>" + L.map(([i, x]) => `<tr><td>${esc(PL[i].name)}</td><td>${new Date(x.ts).toLocaleString()}</td><td>${x.solar}</td><td>${x.wind}</td><td>${x.load}</td></tr>`).join("") + "</table>" : '<p class="mut">No device has reported yet.</p>'; }),
  plan: () => { const S = +$("#pS").value, B = +$("#pB").value; set("vS", S); set("vB", B); const a = sim(cur.p.S, cur.p.B), b = sim(S, B), row = (n, k, u) => `<tr><td>${n}</td><td>${a[k].toFixed(1)} ${u}</td><td>${b[k].toFixed(1)} ${u}</td></tr>`;
    $("#po").innerHTML = `<table><tr><th>Per day</th><th>Current (${cur.p.S} kW / ${cur.p.B} kWh)</th><th>Your choice</th></tr>${row("Wasted energy", "wasted", "kWh")}${row("Unmet demand", "unmet", "kWh")}${row("Diesel hours", "dz", "h")}</table>`; },
  save: () => { const s = cur, n = nd(s.days), h = (sum(s.days, "bD") - sum(s.days, "dz")) / n, L = +$("#sL").value || 0, P = +$("#sP").value || 0, F = clamp(+$("#sF").value || 50, 10, 100) / 100, d = h * L * P * F;
    $("#so").innerHTML = `<div class="g4"><div class="k"><span>Diesel hours avoided / day</span><b>${h.toFixed(1)}</b></div><div class="k"><span>Saved per month</span><b>₹${Math.round(d * 30).toLocaleString("en-IN")}</b></div><div class="k"><span>Saved per year</span><b>₹${Math.round(d * 365).toLocaleString("en-IN")}</b></div><div class="k"><span>CO₂ avoided / year</span><b>${Math.round(h * F * 12 * 365)} kg</b></div></div><p class="mut">Compares the same simulated days with and without Prakhar. Fuel use, price and the percentage you count are assumptions, not measurements. A real generator would not run every simulated hour, so the default counts half.</p>`; },
  pw: E(async () => { await api("password", { oldPassword: $("#op").value, newPassword: $("#np").value }); $("#op").value = $("#np").value = ""; toast("Password changed"); }),
  outAll: E(async () => { await api("logout-all", {}); await logout(); }),
  notif: () => { const n = { on: $("#nOn").checked, rule: $("#nR").value, ch: $("#nC").value, phone: $("#nP").value.trim() }; SV("pk-notif", n); if (n.on && window.Notification && Notification.permission == "default") Notification.requestPermission(); },
  test: () => notify("Test alert: this is how a critical alert will look.", NS()) };

/* ---------- Hindi / English toggle ---------- */
const b = document.createElement("button"); b.textContent = LANG == "hi" ? "EN" : "हिं"; b.title = "Hindi / English";
b.onclick = () => { LANG = LANG == "hi" ? "en" : "hi"; try { localStorage.setItem("pk-lang", LANG); } catch (e) {} b.textContent = LANG == "hi" ? "EN" : "हिं"; document.documentElement.lang = LANG; relabel(); go(); PKI18N.apply(LANG); };
const th = document.querySelector('header button[onclick="theme()"]'); if (th) th.before(b);
relabel(); go(); PKI18N.apply(LANG);
})();