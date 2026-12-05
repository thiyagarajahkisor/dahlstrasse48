/* Dahlstraße 48 – Hausverwaltung
   Daten: Google Drive, Ordner 3_DAHLSTRASSE/_HAUSVERWALTUNG/App (daten.json, finanzen.json).
   Dokumente: live aus 3_DAHLSTRASSE. Technik: siehe _HAUSVERWALTUNG/APP_TECHNIK.md */
(function () {
"use strict";

const CFG = {
  clientId: "715525323565-r72gu7p1sk8957vjv2n83gie7fi2s63g.apps.googleusercontent.com",
  scope: "https://www.googleapis.com/auth/drive",
  root: "3_DAHLSTRASSE",
  appPfad: ["_HAUSVERWALTUNG", "App"],
  sortieren: "00_Sortieren",
  ohne: ["Dahlstraße_Ilyas_Kisor", "_LÖSCHEN", "_HAUSVERWALTUNG"],
  excel: "Hausverwaltung_Dahlstrasse48.xlsx",
  pdfjs: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/"
};
const QS = new URLSearchParams(location.search);
const TEST = QS.has("test");
const FOLDER = "application/vnd.google-apps.folder";
const LS = "d48.";

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf2 = new Intl.NumberFormat("de-DE", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const eur = v => v == null || v === "" || isNaN(v) ? "–" : nf2.format(v) + " €";
const fmtD = s => { if (!s) return ""; const [y, m, d] = String(s).slice(0, 10).split("-"); return d ? `${d}.${m}.${y}` : s; };
const pad = n => String(n).padStart(2, "0");
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const heute = () => isoDay(new Date());
const jetzt = () => new Date().toISOString();
const days = s => Math.round((new Date(s + "T12:00:00") - new Date(heute() + "T12:00:00")) / 864e5);
const rel = s => { const n = days(s); if (n === 0) return "heute"; if (n === 1) return "morgen"; if (n === -1) return "seit gestern"; return n > 0 ? `in ${n} Tagen` : `seit ${-n} Tagen`; };
const MON = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
const WTAG = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"];
const KAT = ["Frist","Zahlung","Kündigung","Anwalt","Versorger","Nebenkosten","Unterlagen","Finanzierung","Mieterhöhung","Wartung","Sonstiges"];
const neueId = p => p + new Date().toISOString().replace(/\D/g, "").slice(0, 12) + Math.random().toString(36).slice(2, 5);
const lsGet = (k, d) => { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { console.warn("Speicher voll", e); } };
const groesse = b => b == null ? "" : b >= 1048576 ? (b / 1048576).toLocaleString("de-DE", {maximumFractionDigits: 1}) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
const endung = n => (String(n).includes(".") ? n.split(".").pop() : "").toLowerCase();
const ohneEndung = n => String(n).replace(/\.[^.\/]+$/, "");
const lesbar = n => ohneEndung(n).replace(/_/g, " ");

/* ---------- Anmeldung (Google) ---------- */
class AuthFehler extends Error {}
const Auth = {
  token: lsGet("token", null), client: null, warte: null,
  gueltig() { return this.token && this.token.bis > Date.now() + 60000; },
  laden() {
    if (window.google && google.accounts) return Promise.resolve();
    if (this.laedt) return this.laedt;
    return this.laedt = new Promise((ok, nein) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = ok; s.onerror = () => { this.laedt = null; s.remove(); nein(new Error("Google-Anmeldung nicht erreichbar")); }; document.head.appendChild(s); });
  },
  async anmelden(wahl) {
    if (!(window.google && google.accounts)) await this.laden(); // ist normalerweise schon beim Seitenaufruf geladen
    if (!this.client) this.client = google.accounts.oauth2.initTokenClient({ client_id: CFG.clientId, scope: CFG.scope, callback: r => {
      const w = this.warte; this.warte = null; if (!w) return;
      if (r && r.access_token) { this.token = { t: r.access_token, bis: Date.now() + (r.expires_in || 3600) * 1000, mail: this.token && this.token.mail }; lsSet("token", this.token); w.ok(); }
      else w.nein(new Error(r && r.error || "Anmeldung abgebrochen"));
    }, error_callback: e => { const w = this.warte; this.warte = null; if (w) w.nein(new Error(e && e.type === "popup_closed" ? "Anmeldefenster geschlossen" : "Anmeldung nicht möglich")); } });
    await new Promise((ok, nein) => { this.warte = { ok, nein }; this.client.requestAccessToken({ prompt: wahl ? "select_account" : "", login_hint: this.token && this.token.mail || undefined }); });
    try { const r = await api("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)"); const u = await r.json(); this.token.mail = u.user.emailAddress; this.token.name = u.user.displayName; lsSet("token", this.token); } catch (e) {}
  },
  abmelden() { if (this.token && window.google && google.accounts) try { google.accounts.oauth2.revoke(this.token.t); } catch (e) {} this.token = null; Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); location.reload(); }
};
async function api(url, opt = {}) {
  if (!Auth.gueltig()) throw new AuthFehler("Anmeldung abgelaufen");
  const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: "Bearer " + Auth.token.t }, opt.headers || {}) }));
  if (r.status === 401) { Auth.token.bis = 0; lsSet("token", Auth.token); throw new AuthFehler("Anmeldung abgelaufen"); }
  if (!r.ok) { let t = ""; try { t = (await r.json()).error.message; } catch (e) {} throw new Error(`Google Drive meldet ${r.status}${t ? ": " + t : ""}`); }
  return r;
}

/* ---------- Speicher: Google Drive ---------- */
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const qEsc = s => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const Drive = {
  ids: lsGet("ids", {}),
  async kinder(id, nurOrdner) {
    let alle = [], tok = "";
    do {
      const q = `'${id}' in parents and trashed=false` + (nurOrdner ? ` and mimeType='${FOLDER}'` : "");
      const r = await api(`${DRIVE}?q=${encodeURIComponent(q)}&pageSize=1000&fields=nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)${tok ? "&pageToken=" + tok : ""}`);
      const j = await r.json(); alle = alle.concat(j.files || []); tok = j.nextPageToken || "";
    } while (tok);
    return alle;
  },
  async kind(id, name) {
    const q = `'${id}' in parents and name='${qEsc(name)}' and trashed=false`;
    const r = await api(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType)`);
    return ((await r.json()).files || [])[0] || null;
  },
  async einrichten() {
    if (this.ids.daten && this.ids.root) return;
    const q = `name='${CFG.root}' and mimeType='${FOLDER}' and trashed=false`;
    const r = await api(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name)`);
    const kandidaten = (await r.json()).files || [];
    for (const k of kandidaten) {
      let p = k.id, ok = true; const ids = { root: k.id };
      for (const n of CFG.appPfad) { const c = await this.kind(p, n); if (!c) { ok = false; break; } p = c.id; }
      if (!ok) continue;
      ids.app = p;
      const d = await this.kind(p, "daten.json"); if (!d) continue;
      ids.daten = d.id;
      const f = await this.kind(p, "finanzen.json"); if (f) ids.finanzen = f.id;
      const s = await this.kind(k.id, CFG.sortieren); if (s) ids.sortieren = s.id;
      const hv = await this.kind(k.id, "_HAUSVERWALTUNG"); if (hv) { const x = await this.kind(hv.id, CFG.excel); if (x) ids.excel = x.id; }
      this.ids = ids; lsSet("ids", ids); return;
    }
    throw new Error("Der Ordner „3_DAHLSTRASSE/_HAUSVERWALTUNG/App“ mit daten.json wurde in Google Drive nicht gefunden.");
  },
  async darfAendern() { const r = await api(`${DRIVE}/${this.ids.daten}?fields=capabilities(canEdit)`); return !!(await r.json()).capabilities.canEdit; },
  async json(id) { const r = await api(`${DRIVE}/${id}?alt=media`, { cache: "no-store" }); return r.json(); },
  async ladeDaten() { return this.json(this.ids.daten); },
  async ladeFinanzen(alt) { // nur neu laden, wenn die Datei sich geändert hat (sie ist einige Hundert KB groß)
    if (!this.ids.finanzen) return null;
    const m = (await (await api(`${DRIVE}/${this.ids.finanzen}?fields=modifiedTime`)).json()).modifiedTime;
    if (alt && alt._mod === m) return alt;
    const f = await this.json(this.ids.finanzen); f._mod = m; return f;
  },
  async speichereDaten(obj) { await api(`${UPLOAD}/${this.ids.daten}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(obj, null, 1) }); },
  async dateien() {
    const liste = [], warte = [{ id: this.ids.root, pfad: "" }];
    const arbeiter = async () => {
      while (warte.length) {
        const o = warte.shift();
        const k = await this.kinder(o.id);
        for (const f of k) {
          if (!o.pfad && CFG.ohne.includes(f.name.normalize("NFC"))) continue;
          const pfad = o.pfad ? o.pfad + "/" + f.name : f.name;
          if (f.mimeType === FOLDER) warte.push({ id: f.id, pfad });
          else liste.push({ id: f.id, name: f.name, ordner: o.pfad, groesse: f.size ? +f.size : null, geaendert: f.modifiedTime, mime: f.mimeType, link: f.webViewLink });
        }
      }
    };
    // mehrere Ordner gleichzeitig lesen; neue Ordner kommen während des Laufs hinzu
    let aktiv = 0; const laeufe = [];
    const start = () => { while (aktiv < 6 && warte.length) { aktiv++; laeufe.push(arbeiter().finally(() => { aktiv--; start(); })); } };
    start(); while (laeufe.length) { await Promise.all(laeufe.splice(0)); start(); }
    return liste;
  },
  async datei(id) { const r = await api(`${DRIVE}/${id}?alt=media`); return r.blob(); },
  async hochladen(file, name, fortschritt) {
    const meta = { name, parents: [this.ids.sortieren] };
    const typ = file.type || "application/octet-stream";
    if (file.size <= 5 * 1048576) {
      const fd = new FormData();
      fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
      fd.append("file", file);
      const r = await api(`${UPLOAD}?uploadType=multipart&fields=id,name`, { method: "POST", body: fd });
      return r.json();
    }
    const r = await api(`${UPLOAD}?uploadType=resumable&fields=id,name`, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8", "X-Upload-Content-Type": typ, "X-Upload-Content-Length": String(file.size) }, body: JSON.stringify(meta) });
    const ziel = r.headers.get("Location");
    if (!ziel) throw new Error("Hochladen nicht möglich (keine Upload-Adresse)");
    return new Promise((ok, nein) => {
      const x = new XMLHttpRequest(); x.open("PUT", ziel); x.setRequestHeader("Content-Type", typ);
      x.upload.onprogress = e => fortschritt && e.lengthComputable && fortschritt(e.loaded / e.total);
      x.onload = () => x.status < 300 ? ok(JSON.parse(x.responseText)) : nein(new Error("Hochladen fehlgeschlagen (" + x.status + ")"));
      x.onerror = () => nein(new Error("Hochladen fehlgeschlagen (keine Verbindung)"));
      x.send(file);
    });
  }
};

/* ---------- Speicher: Testbetrieb (nur lokal, ?test) ---------- */
const Test = {
  ids: { daten: "t", sortieren: "00_Sortieren", excel: "x" },
  async einrichten() {}, async darfAendern() { return !QS.has("ro"); },
  async ladeDaten() { const s = lsGet("test.remote", null); return s || (await fetch("/test/daten.json", { cache: "no-store" })).json(); },
  async ladeFinanzen() { return (await fetch("/test/finanzen.json", { cache: "no-store" })).json(); },
  async speichereDaten(o) { await new Promise(r => setTimeout(r, 250)); lsSet("test.remote", o); },
  async dateien() { const l = await (await fetch("/test/dateien.json", { cache: "no-store" })).json(); return l.concat(lsGet("test.uploads", [])); },
  async datei(id) { const n = String(id).toLowerCase(); return (await fetch(n.endsWith(".pdf") ? "/test/beispiel.pdf" : n.match(/\.(png|jpe?g)$/) ? "/test/beispiel.png" : "/test/daten.json")).blob(); },
  async hochladen(file, name, f) { for (let i = 1; i <= 4; i++) { await new Promise(r => setTimeout(r, 150)); f && f(i / 4); } const u = lsGet("test.uploads", []); u.push({ id: "00_Sortieren/" + name, name, ordner: "00_Sortieren", groesse: file.size, geaendert: jetzt(), mime: file.type }); lsSet("test.uploads", u); return { id: name, name }; }
};
const B = TEST ? Test : Drive;

/* ---------- Zustand und Abgleich ---------- */
const KOLL = ["einheiten", "aufgaben", "faelle", "protokoll", "post", "fragen", "kontakte", "klaerung"];
const S = {
  daten: lsGet("daten", null), finanzen: lsGet("finanzen", null), dateien: lsGet("dateien", null),
  dirty: lsGet("dirty", false), schreiben: lsGet("schreiben", true), status: "ok", fehler: "",
  view: "uebersicht", unit: null, tab: "ueberblick", docQ: "", docOffen: {}, fristAnsicht: "liste", fristFilter: "", kalMonat: null, kalTag: null, erledigtAlle: false,
  sub: "", finQ: "", finFilter: { jahr: "", einheit: "", kat: "" }, finMehr: 200, jahrOffen: {}, postAlle: false
};
const merge = (fern, lokal) => {
  if (!lokal) return fern; if (!fern) return lokal;
  const out = Object.assign({}, fern);
  for (const k of KOLL) {
    const a = fern[k] || {}, b = lokal[k] || {}, m = {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[id], y = b[id];
      m[id] = !x ? y : !y ? x : (String(y.geaendert || "") > String(x.geaendert || "") ? y : x);
    }
    out[k] = m;
  }
  out.meta = String((lokal.meta || {}).geaendert || "") > String((fern.meta || {}).geaendert || "") ? lokal.meta : fern.meta;
  return out;
};
const speichernLokal = () => { lsSet("daten", S.daten); lsSet("dirty", S.dirty); };
let syncLaeuft = false, syncNochmal = false, syncTimer = null;
let aenderungen = 0;
function setStatus(s, f) { S.status = s; S.fehler = f || ""; zeigeStatus(); }
async function abgleich() {
  if (syncLaeuft) { syncNochmal = true; return; }
  if (!TEST && !Auth.gueltig()) { setStatus("auth"); return; }
  syncLaeuft = true; setStatus("busy");
  try {
    await B.einrichten();
    S.schreiben = await B.darfAendern(); lsSet("schreiben", S.schreiben);
    const stand = aenderungen, warDirty = S.dirty;
    const lokal = warDirty ? JSON.parse(JSON.stringify(S.daten)) : null;
    const fern = await B.ladeDaten();
    const neu = warDirty ? merge(fern, lokal) : fern;
    if (warDirty && S.schreiben) await B.speichereDaten(neu);
    if (aenderungen !== stand) { S.daten = merge(neu, S.daten); syncNochmal = true; } // während des Abgleichs geändert
    else { S.daten = neu; S.dirty = false; }
    speichernLokal();
    try { const f = await B.ladeFinanzen(S.finanzen); if (f && f !== S.finanzen) { S.finanzen = f; lsSet("finanzen", f); } } catch (e) { console.warn(e); }
    setStatus("ok");
  } catch (e) {
    console.warn(e);
    setStatus(e instanceof AuthFehler ? "auth" : navigator.onLine === false ? "off" : "err", e.message);
  }
  syncLaeuft = false;
  render();
  if (syncNochmal) { syncNochmal = false; abgleich(); }
}
const spaeterAbgleichen = () => { clearTimeout(syncTimer); syncTimer = setTimeout(abgleich, 700); };
async function dateienLaden(still) {
  if (S.dateienLaedt) return; S.dateienLaedt = true; if (!still) render();
  try { await B.einrichten(); const liste = await B.dateien(); liste.forEach(d => { d.name = d.name.normalize("NFC"); d.ordner = d.ordner.normalize("NFC"); });
    S.dateien = { zeit: Date.now(), liste: liste.filter(d => !CFG.ohne.includes(d.ordner.split("/")[0])) }; lsSet("dateien", S.dateien); }
  catch (e) { console.warn(e); if (e instanceof AuthFehler) setStatus("auth"); else toast("Dokumente konnten nicht geladen werden"); }
  S.dateienLaedt = false; render();
}
const dateienAlt = () => !S.dateien || Date.now() - S.dateien.zeit > 10 * 60000;

/* Änderungen: ein Eintrag wird immer ganz ersetzt und bekommt einen Zeitstempel. */
const alle = k => Object.values((S.daten && S.daten[k]) || {}).filter(x => !x.geloescht);
const eintrag = (k, id) => { const x = S.daten && S.daten[k] && S.daten[k][id]; return x && !x.geloescht ? x : null; };
function setze(k, id, rec) {
  S.daten[k] = S.daten[k] || {};
  S.daten[k][id] = Object.assign({}, rec, { id, geaendert: jetzt() });
  aenderungen++;
  S.dirty = true; speichernLokal(); render(); spaeterAbgleichen();
}
function aendere(k, id, aenderung, text) {
  const alt = S.daten[k][id];
  setze(k, id, Object.assign({}, alt, aenderung));
  toast(text || "Gespeichert", () => setze(k, id, alt));
}
const darf = () => S.schreiben !== false;

/* ---------- Rahmen ---------- */
const IC = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  inbox: '<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5M4 16v2.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V16"/>',
  house: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h1.5M13.5 7H15M9 11h1.5M13.5 11H15M10 21v-4h4v4"/>',
  law: '<path d="M12 3v17M6 20h12M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  euro: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10h9M4 14h9"/>',
  more: '<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const NAV = [
  { v: "uebersicht", l: "Übersicht", i: "home" }, { v: "fristen", l: "Fristen", i: "cal" }, { v: "eingang", l: "Eingang", i: "inbox" },
  { v: "wohnungen", l: "Wohnungen", i: "house" }, { v: "rechtsfaelle", l: "Rechtsfälle", i: "law" }, { v: "postausgang", l: "Postausgang", i: "mail" },
  { v: "dokumente", l: "Dokumente", i: "folder" }, { v: "finanzen", l: "Finanzen", i: "euro" }
];
function rahmen() {
  $("#nav").innerHTML = NAV.map(n => `<a href="#/${n.v}" data-v="${n.v}">${svg(n.i)}<span>${n.l}</span>${n.v === "fristen" ? `<span class="cnt" id="cnt"></span>` : ""}</a>`).join("");
  const unten = ["uebersicht", "fristen", "wohnungen", "dokumente"].map(v => NAV.find(n => n.v === v));
  $("#bottom").innerHTML = unten.map(n => `<a href="#/${n.v}" data-v="${n.v}">${svg(n.i)}<span>${n.l}</span></a>`).join("") + `<button id="mehr" data-v="mehr">${svg("more")}<span>Mehr</span></button>`;
  $("#mehr").onclick = () => sheet("Weitere Bereiche", `<ul class="menu">${["eingang", "rechtsfaelle", "postausgang", "finanzen"].map(v => { const n = NAV.find(x => x.v === v); return `<li><a href="#/${v}" data-close>${svg(n.i)}${n.l}</a></li>`; }).join("")}<li><a href="#" data-konto>${svg("home")}Konto und Anmeldung</a></li></ul>`, "");
}
function zeigeStatus() {
  const T = { ok: S.schreiben ? "Gespeichert" : "Nur lesen", busy: "Wird abgeglichen …", off: "Offline – wird später gespeichert", err: "Abgleich gestört", auth: "Bitte neu anmelden" };
  const cls = { ok: "", busy: "busy", off: "off", err: "err", auth: "off" }[S.status];
  const text = S.dirty && S.status !== "busy" ? "Nicht gespeicherte Änderungen" : T[S.status];
  const h = `<i></i><span>${esc(text)}</span>`;
  $$(".sync").forEach(e => { e.className = "sync " + (S.dirty && S.status !== "busy" ? "off" : cls); e.innerHTML = h; e.title = S.fehler || text; });
}
function fuss() {
  const t = Auth.token;
  $("#foot").innerHTML = `<div class="sync"></div>${TEST ? `<div class="who">Testbetrieb${QS.has("ro") ? " · nur lesen" : ""}</div>` : t && t.mail ? `<div class="who" title="${esc(t.mail)}">${esc(t.mail)}</div>` : ""}<button class="btn sm" id="konto">Konto</button>`;
  $("#konto").onclick = kontoSheet;
  zeigeStatus();
}
function kontoSheet() {
  const t = Auth.token;
  sheet("Konto", `<p class="muted" style="margin-top:0">${TEST ? "Testbetrieb (lokale Daten)" : t && t.mail ? "Angemeldet als <b style=\"color:var(--text)\">" + esc(t.mail) + "</b>" : "Nicht angemeldet"}</p>
    <p class="muted">${S.schreiben ? "Du kannst alles bearbeiten." : "Nur lesen: Änderungen sind mit diesem Konto nicht möglich."}</p>
    <p class="small muted">Daten: Google Drive › 3_DAHLSTRASSE › _HAUSVERWALTUNG › App</p>`,
    `<button class="btn left" data-neu>Jetzt abgleichen</button>${TEST ? "" : `<button class="btn danger-btn" data-ab>Abmelden</button>`}`);
  $("#sh-f [data-neu]").onclick = () => { closeSheet(); abgleich(); dateienLaden(true); };
  const ab = $("#sh-f [data-ab]"); if (ab) ab.onclick = () => Auth.abmelden();
}
function route() {
  const p = (location.hash || "#/uebersicht").slice(2).split("/").map(decodeURIComponent);
  S.view = p[0] || "uebersicht"; S.unit = p[0] === "wohnung" ? p[1] : null; S.tab = p[2] || "ueberblick"; S.sub = p[1] || "";
  closeSheet(true); render(); window.scrollTo(0, 0);
  if ((S.view === "dokumente" || S.view === "eingang" || S.view === "postausgang" || (S.view === "wohnung" && S.tab === "dokumente")) && dateienAlt()) dateienLaden();
}
window.addEventListener("hashchange", route);

function render() {
  if (!S.daten) return;
  const navV = S.view === "wohnung" ? "wohnungen" : S.view;
  $$("#nav a,#bottom a").forEach(a => a.classList.toggle("on", a.dataset.v === navV));
  const ueber = offene().filter(a => a.datum && days(a.datum) < 0).length;
  const c = $("#cnt"); if (c) c.textContent = ueber || "";
  const V = { uebersicht: vHome, fristen: vFristen, eingang: vEingang, wohnungen: vUnits, wohnung: vUnit, dokumente: vDokumente, finanzen: vFinanzen, postausgang: vPost, rechtsfaelle: vFaelle }[S.view] || vHome;
  const ae = document.activeElement, fid = ae && ["doc-q", "fin-q"].includes(ae.id) ? ae.id : null, fokus = fid ? ae.selectionStart : null;
  $("#view").innerHTML = banner() + V();
  bind();
  if (fid) { const q = $("#" + fid); if (q) { q.focus(); q.setSelectionRange(fokus, fokus); } }
  zeigeStatus();
}
function banner() {
  if (S.status === "auth") return `<div class="banner"><span>Die Anmeldung ist abgelaufen. Du siehst den zuletzt geladenen Stand${S.dirty ? "; deine Änderungen werden nach dem Anmelden gespeichert" : ""}.</span><button class="btn sm" data-login>Anmelden</button></div>`;
  if (S.status === "off" || (S.status === "err" && S.dirty)) return `<div class="banner"><span>Keine Verbindung zu Google Drive. ${S.dirty ? "Deine Änderungen sind auf diesem Gerät gesichert und werden später gespeichert." : "Du siehst den zuletzt geladenen Stand."}</span><button class="btn sm" data-retry>Erneut versuchen</button></div>`;
  if (S.status === "err") return `<div class="banner"><span>${esc(S.fehler || "Abgleich gestört.")}</span><button class="btn sm" data-retry>Erneut versuchen</button></div>`;
  return "";
}

/* ---------- Bausteine ---------- */
const einheiten = () => alle("einheiten").sort((a, b) => (a.reihenfolge || 99) - (b.reihenfolge || 99));
const unit = id => eintrag("einheiten", id);
const fallVon = id => alle("faelle").find(f => f.einheit === id);
const offene = () => alle("aufgaben").filter(a => a.status !== "erledigt");
const nachDatum = (a, b) => (a.datum || "9999").localeCompare(b.datum || "9999");
const konto = id => S.finanzen && S.finanzen.mietkonto ? S.finanzen.mietkonto[id] : null;
function statusPill(u) {
  if (u.status === "gekuendigt") return `<span class="pill danger">Gekündigt</span>`;
  if (u.status === "leer") return `<span class="pill info">Leerstand</span>`;
  return `<span class="pill ok">Aktiv</span>`;
}
function offenText(v) {
  if (v == null) return "–";
  if (v > 0.5) return `<span class="danger">${eur(v)}</span>`;
  if (v < -0.5) return `<span class="ok">${eur(-v)} Guthaben</span>`;
  return `<span>ausgeglichen</span>`;
}
function taskRow(a, opt = {}) {
  const fertig = a.status === "erledigt";
  const d = a.datum ? days(a.datum) : null;
  const cls = fertig ? "" : d == null ? "" : d < 0 ? "danger" : d <= 7 ? "warn" : "";
  const u = a.einheit && !opt.ohneEinheit ? unit(a.einheit) : null;
  return `<li class="${fertig ? "done" : ""}">
    <button class="chk ${fertig ? "on" : ""}" data-chk="${esc(a.id)}" ${darf() ? "" : "disabled"} aria-label="${fertig ? "Wieder öffnen" : "Als erledigt markieren"}"></button>
    <div class="main click" data-task="${esc(a.id)}"><div class="t">${esc(a.titel)}</div>
      <div class="m">${a.datum ? `<span class="${cls}">${fmtD(a.datum)} · ${fertig ? "erledigt" : rel(a.datum)}</span>` : `<span>${fertig ? "erledigt" + (a.erledigtAm ? " am " + fmtD(a.erledigtAm) : "") : "ohne Datum"}</span>`}${u ? `<a class="tag" href="#/wohnung/${esc(u.id)}">${esc(u.name)}</a>` : ""}${a.kategorie && opt.kat ? `<span>${esc(a.kategorie)}</span>` : ""}</div>
      ${opt.notiz && a.notiz ? `<div class="note">${esc(a.notiz)}</div>` : ""}
    </div></li>`;
}
const leer = t => `<div class="empty">${t}</div>`;
const laedt = () => `<div class="spin" role="status" aria-label="Wird geladen"></div>`;

/* ---------- Übersicht ---------- */
function vHome() {
  const k = (S.finanzen && S.finanzen.kennzahlen) || {};
  const o = offene();
  const ueber = o.filter(a => a.datum && days(a.datum) < 0).sort(nachDatum).reverse();
  const woche = o.filter(a => a.datum && days(a.datum) >= 0 && days(a.datum) <= 7).sort(nachDatum);
  const faelle = alle("faelle").filter(f => f.status !== "erledigt");
  const fragen = alle("fragen").filter(f => f.status === "offen");
  const ereignisse = alle("faelle").flatMap(f => (f.chronik || []).map(c => ({ datum: c.datum, text: c.text, einheit: f.einheit })))
    .concat(alle("protokoll").filter(p => !/^Wochenbericht/.test(p.titel)).map(p => ({ datum: String(p.datum).slice(0, 10), text: p.titel })))
    .sort((a, b) => String(b.datum).localeCompare(String(a.datum))).slice(0, 4);
  const h = new Date();
  return `<div class="head"><h1>Übersicht</h1><div class="sub">${WTAG[h.getDay()]}, ${fmtD(heute())}${S.finanzen ? ` · Kontoauszug bis ${fmtD(S.finanzen.stand)}` : ""}</div></div>
  ${fragen.length ? `<section class="card" style="margin-bottom:16px"><div class="card-h"><h2>${fragen.length === 1 ? "Eine Rückfrage" : fragen.length + " Rückfragen"} von Claude</h2><a class="link" href="#/eingang">Beantworten</a></div><div class="muted">${esc(fragen[0].frage)}</div></section>` : ""}
  <section class="card">
    <div class="card-h"><h2>Fristen</h2><a class="link" href="#/fristen">Alle</a></div>
    <div class="big ${ueber.length ? "danger" : "ok"}">${ueber.length ? ueber.length + " überfällig" : "Nichts überfällig"}</div>
    <div class="muted" style="margin-bottom:10px">${woche.length === 1 ? "1 Frist" : woche.length + " Fristen"} in den nächsten 7 Tagen</div>
    ${woche.length ? `<div class="grp">Diese Woche</div><ul class="rows">${woche.map(a => taskRow(a)).join("")}</ul>` : ""}
    ${ueber.length ? `<div class="grp">Zuletzt überfällig</div><ul class="rows">${ueber.slice(0, 3).map(a => taskRow(a)).join("")}</ul>${ueber.length > 3 ? `<a class="more" href="#/fristen" style="display:block">und ${ueber.length - 3} weitere überfällige</a>` : ""}` : ""}
  </section>
  <div class="stats">
    <a class="stat" href="#/finanzen"><span class="l">Offene Forderungen</span><span class="v num ${k.offenGesamt > 0 ? "danger" : ""}">${eur(k.offenGesamt)}</span><span class="s">Mieten und BK-Abrechnungen</span></a>
    <a class="stat" href="#/finanzen"><span class="l">Kontostand</span><span class="v num">${eur(k.kontostand)}</span><span class="s">Mietkonto Sparkasse</span></a>
    <a class="stat" href="#/rechtsfaelle"><span class="l">Rechtsfälle</span><span class="v num">${faelle.length} offen</span><span class="s">${faelle.filter(f => f.status === "anwalt").length} beim Anwalt</span></a>
  </div>
  <section class="card" style="margin-top:16px">
    <div class="card-h"><h2>Zuletzt passiert</h2></div>
    ${ereignisse.length ? `<ul class="rows">${ereignisse.map(e => { const u = e.einheit && unit(e.einheit); return `<li><div class="main"><div class="t">${esc(e.text)}</div><div class="m"><span>${fmtD(e.datum)}</span>${u ? `<a class="tag" href="#/wohnung/${esc(u.id)}">${esc(u.name)}</a>` : ""}</div></div></li>`; }).join("")}</ul>` : leer("Noch nichts.")}
  </section>`;
}

/* ---------- Fristen ---------- */
function vFristen() {
  const f = S.fristFilter;
  const liste = alle("aufgaben").filter(a => !f || a.einheit === f || (f === "haus" && !a.einheit));
  const kopf = `<div class="head"><h1>Fristen und Aufgaben</h1><div class="sub">${liste.filter(a => a.status !== "erledigt").length} offen</div></div>
  <div class="toolbar"><div class="seg" role="tablist"><button data-ansicht="liste" class="${S.fristAnsicht === "liste" ? "on" : ""}">Liste</button><button data-ansicht="kalender" class="${S.fristAnsicht === "kalender" ? "on" : ""}">Kalender</button></div>
    <select class="btn sm" id="frist-filter" aria-label="Wohnung"><option value="">Alle Bereiche</option><option value="haus" ${f === "haus" ? "selected" : ""}>Ganzes Haus</option>${einheiten().map(u => `<option value="${esc(u.id)}" ${f === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select>
    <span class="sp"></span>${darf() ? `<button class="btn primary sm" data-tadd="${esc(f && f !== "haus" ? f : "")}">Neue Frist</button>` : ""}</div>`;
  return kopf + (S.fristAnsicht === "kalender" ? kalender(liste) : fristListe(liste));
}
function fristListe(liste) {
  const o = liste.filter(a => a.status !== "erledigt").sort(nachDatum);
  const gruppen = [
    ["Überfällig", o.filter(a => a.datum && days(a.datum) < 0)],
    ["Nächste 7 Tage", o.filter(a => a.datum && days(a.datum) >= 0 && days(a.datum) <= 7)],
    ["Später", o.filter(a => a.datum && days(a.datum) > 7)],
    ["Ohne Datum", o.filter(a => !a.datum)]
  ].filter(g => g[1].length);
  const erl = liste.filter(a => a.status === "erledigt").sort((a, b) => String(b.erledigtAm || b.datum || "").localeCompare(String(a.erledigtAm || a.datum || "")));
  const zeig = S.erledigtAlle ? erl : erl.slice(0, 5);
  return `<section class="card">${gruppen.length ? gruppen.map(([t, l]) => `<div class="grp">${t} · ${l.length}</div><ul class="rows">${l.map(a => taskRow(a, { notiz: true })).join("")}</ul>`).join("") : leer("Nichts offen.")}</section>
  ${erl.length ? `<section class="card"><div class="card-h"><h2>Erledigt</h2></div><ul class="rows">${zeig.map(a => taskRow(a)).join("")}</ul>${erl.length > 5 ? `<button class="link" data-erl>${S.erledigtAlle ? "Weniger zeigen" : `Alle ${erl.length} zeigen`}</button>` : ""}</section>` : ""}`;
}
function kalender(liste) {
  const m = S.kalMonat || heute().slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const erster = new Date(y, mo - 1, 1), start = new Date(erster); start.setDate(1 - ((erster.getDay() + 6) % 7));
  const proTag = {}; liste.filter(a => a.datum).forEach(a => (proTag[a.datum] = proTag[a.datum] || []).push(a));
  let zellen = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const s = isoDay(d);
    if (i >= 35 && d.getMonth() !== mo - 1) break;
    const t = proTag[s] || [];
    const dots = t.slice(0, 3).map(a => `<b class="${a.status === "erledigt" ? "g" : days(s) < 0 ? "r" : days(s) <= 7 ? "y" : ""}"></b>`).join("");
    zellen += `<button class="d ${d.getMonth() !== mo - 1 ? "out" : ""} ${s === heute() ? "today" : ""} ${s === S.kalTag ? "sel" : ""}" data-tag="${s}" aria-label="${fmtD(s)}${t.length ? ", " + t.length + " Fristen" : ""}"><span>${d.getDate()}</span><span class="dots">${dots}</span></button>`;
  }
  const tag = S.kalTag && S.kalTag.slice(0, 7) === m ? S.kalTag : null;
  const imMonat = liste.filter(a => a.datum && a.datum.slice(0, 7) === m).sort(nachDatum);
  const zeigen = tag ? (proTag[tag] || []) : imMonat;
  return `<section class="card"><div class="cal-h"><button data-kal="-1" aria-label="Voriger Monat">‹</button><h2>${MON[mo - 1]} ${y}</h2><button data-kal="1" aria-label="Nächster Monat">›</button></div>
    <div class="cal">${["Mo","Di","Mi","Do","Fr","Sa","So"].map(w => `<div class="wd">${w}</div>`).join("")}${zellen}</div></section>
  <section class="card"><div class="card-h"><h2>${tag ? fmtD(tag) : "Im " + MON[mo - 1]}</h2>${tag ? `<button class="link" data-tag="">Ganzer Monat</button>` : ""}</div>
    ${zeigen.length ? `<ul class="rows">${zeigen.map(a => taskRow(a)).join("")}</ul>` : leer(tag ? "An diesem Tag nichts." : "In diesem Monat nichts.")}</section>`;
}

/* ---------- Eingang ---------- */
function vEingang() {
  const imEingang = (S.dateien ? S.dateien.liste : []).filter(d => d.ordner === CFG.sortieren).sort((a, b) => String(b.geaendert).localeCompare(String(a.geaendert)));
  const fragen = alle("fragen").filter(f => f.status === "offen");
  const fertig = alle("fragen").filter(f => f.status !== "offen").sort((a, b) => String(b.geaendert).localeCompare(String(a.geaendert))).slice(0, 3);
  return `<div class="head"><h1>Eingang</h1><div class="sub">Neue Unterlagen landen in 00_Sortieren. Claude ordnet sie ein, wenn du „Eingang abarbeiten“ sagst.</div></div>
  ${darf() ? `<section class="drop" id="drop"><b>Dateien hierher ziehen</b>PDF, Fotos, Word oder Excel – auch mehrere auf einmal.<br><button class="btn primary" id="wahl">Dateien auswählen</button><input type="file" id="datei" multiple hidden></section>` : ""}
  ${fragen.length ? `<section class="card" style="margin-top:16px"><div class="card-h"><h2>Rückfragen von Claude</h2></div>${fragen.map(f => `<div class="q"><div style="font-weight:500">${esc(f.frage)}</div>${f.kontext ? `<div class="small muted" style="margin-top:4px">${esc(f.kontext)}</div>` : ""}${darf() ? `<textarea data-antwort="${esc(f.id)}" placeholder="Deine Antwort">${esc(f.antwort || "")}</textarea><div class="acts"><button class="btn sm primary" data-senden="${esc(f.id)}">Antwort speichern</button></div>` : ""}</div>`).join("")}</section>` : ""}
  <section class="card" style="margin-top:16px"><div class="card-h"><h2>Wartet auf Einordnung</h2>${S.dateienLaedt ? "" : `<button class="link" data-neuladen>Aktualisieren</button>`}</div>
    ${S.dateienLaedt && !S.dateien ? laedt() : imEingang.length ? `<ul class="rows">${imEingang.map(docRow).join("")}</ul><div class="small muted" style="margin-top:12px">Zum Einordnen sag Claude: „Eingang abarbeiten“.</div>` : leer("Der Eingang ist leer.")}</section>
  ${fertig.length ? `<section class="card"><div class="card-h"><h2>Zuletzt beantwortet</h2></div><ul class="rows">${fertig.map(f => `<li><div class="main"><div class="t">${esc(f.frage)}</div><div class="m"><span>${esc(f.antwort || "")}</span></div></div></li>`).join("")}</ul></section>` : ""}`;
}
const datumAusName = n => { const m = String(n).match(/(20\d\d)[-_.](\d{1,2})[-_.](\d{1,2})/); return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : ""; };
const istKontoauszug = n => /^Konto_\d+-Auszug/i.test(n);
const sauber = s => String(s || "").trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").replace(/_+/g, "-");
function zielName(f, v) {
  if (istKontoauszug(f.name)) return f.name;
  const e = endung(f.name);
  return [v.datum || heute(), sauber(v.thema), sauber(v.name)].filter(Boolean).join("_") + (e ? "." + e : "");
}
function hochladenSheet(files) {
  files = Array.from(files); if (!files.length) return;
  const zeilen = files.map((f, i) => {
    const k = istKontoauszug(f.name);
    return `<div class="upl" data-i="${i}"><div class="fn">${esc(f.name)} <span class="muted small">· ${groesse(f.size)}</span></div>
      ${k ? `<div class="small muted">Kontoauszug – der Dateiname der Bank bleibt.</div>` : `<div class="form">
        <label>Datum des Dokuments<input type="date" name="datum" value="${datumAusName(f.name) || heute()}"></label>
        <label>Thema<input type="text" name="thema" placeholder="z. B. Mahnung" required></label>
        <label class="w">Name<input type="text" name="name" placeholder="z. B. Nachname des Mieters (optional)"></label></div>`}
      <div class="res" data-res></div></div>`;
  }).join("");
  sheet(files.length === 1 ? "Datei hochladen" : files.length + " Dateien hochladen", `<form onsubmit="return false">${zeilen}</form><div class="hint" style="margin-top:12px">Ziel: 00_Sortieren. Name: JJJJ-MM-TT_Thema_Name</div>`,
    `<button class="btn" data-cancel>Abbrechen</button><button class="btn primary" data-save>Hochladen</button>`, () => { hochladen(files); return false; });
  const vorschau = () => $$("#sh-b .upl").forEach(el => { const f = files[+el.dataset.i]; el.querySelector("[data-res]").textContent = "→ " + zielName(f, werte(el)); });
  $$("#sh-b input").forEach(i => i.oninput = vorschau); vorschau();
}
const werte = el => Object.fromEntries(Array.from(el.querySelectorAll("input")).map(i => [i.name, i.value]));
async function hochladen(files) {
  const els = $$("#sh-b .upl");
  for (const el of els) { const f = files[+el.dataset.i]; if (!istKontoauszug(f.name) && !werte(el).thema.trim()) { toast("Bitte bei jeder Datei ein Thema eintragen."); el.querySelector("[name=thema]").focus(); return; } }
  const knopf = $("#sh-f [data-save]"); knopf.disabled = true; knopf.textContent = "Wird hochgeladen …";
  let ok = 0;
  for (const el of els) {
    const f = files[+el.dataset.i], name = zielName(f, werte(el)), res = el.querySelector("[data-res]");
    try {
      await B.einrichten();
      if (!B.ids.sortieren) throw new Error("Ordner 00_Sortieren nicht gefunden");
      await B.hochladen(f, name, p => res.textContent = `Wird hochgeladen … ${Math.round(p * 100)} %`);
      res.textContent = "✓ " + name; ok++;
    } catch (e) { res.textContent = "Fehler: " + e.message; res.style.color = "var(--danger)"; if (e instanceof AuthFehler) setStatus("auth"); }
  }
  knopf.textContent = "Fertig"; knopf.disabled = false; knopf.onclick = () => closeSheet();
  toast(ok === els.length ? (ok === 1 ? "Hochgeladen" : ok + " Dateien hochgeladen") : `${ok} von ${els.length} hochgeladen`);
  dateienLaden(true);
}

/* ---------- Wohnungen ---------- */
function vUnits() {
  const e = einheiten();
  return `<div class="head"><h1>Wohnungen</h1><div class="sub">6 Wohnungen, 7 Mietparteien, dazu Garagen und Stellplätze</div></div>
  <div class="units">${e.map(u => { const k = konto(u.id); return `<a class="unit click" href="#/wohnung/${esc(u.id)}">
    <div class="top"><span class="n">${esc(u.name)}</span>${statusPill(u)}</div>
    <div class="w">${esc(u.mieter)}</div>
    <div class="f"><span>Offen<b class="num">${offenText(k ? k.offen : null)}</b></span><span>Soll im Monat<b class="num">${eur(u.gesamt)}</b></span></div>
  </a>`; }).join("")}</div>`;
}
function vUnit() {
  const u = unit(S.unit);
  if (!u) return `<a class="back" href="#/wohnungen">‹ Wohnungen</a><div class="card empty">Diese Wohnung gibt es nicht.</div>`;
  const f = fallVon(u.id);
  const tasks = alle("aufgaben").filter(a => a.einheit === u.id);
  const uo = (u.ordner || "").normalize("NFC");
  const docs = S.dateien ? S.dateien.liste.filter(d => uo && (d.ordner === uo || d.ordner.startsWith(uo + "/"))) : null;
  const nOffen = tasks.filter(a => a.status !== "erledigt").length;
  const tabs = [["ueberblick", "Überblick"], ["mietkonto", "Mietkonto"]].concat(f ? [["rechtsfall", "Rechtsfall"]] : [], [["fristen", "Fristen" + (nOffen ? " " + nOffen : "")], ["dokumente", "Dokumente" + (docs ? " " + docs.length : "")]]);
  const tab = tabs.some(t => t[0] === S.tab) ? S.tab : "ueberblick";
  const body = { ueberblick: tUeberblick, mietkonto: tKonto, rechtsfall: tFall, fristen: tFristen, dokumente: tDocs }[tab](u, f, tasks, docs);
  return `<a class="back" href="#/wohnungen">‹ Wohnungen</a>
  <div class="uhead"><div><h1>${esc(u.name)}</h1><div class="sub">${esc(u.mieter)}</div></div>${statusPill(u)}</div>
  ${u.statusText ? `<div class="note-status">${esc(u.statusText)}</div>` : ""}
  <nav class="tabs">${tabs.map(([k, l]) => `<a href="#/wohnung/${esc(u.id)}/${k}" class="${k === tab ? "on" : ""}">${esc(l)}</a>`).join("")}</nav>
  ${body}`;
}
function tUeberblick(u) {
  const k = konto(u.id);
  const kv = [["Mietbeginn", u.mietbeginn], ["Fläche", u.m2 ? String(u.m2).replace(".", ",") + " m²" : null], ["Kaltmiete", u.km != null ? eur(u.km) : null], ["Vorauszahlung BK/HK", u.vz != null ? eur(u.vz) : null], ["Neue Vorauszahlung", u.vzNeu != null ? eur(u.vzNeu) + (u.vzNeuAb ? " ab " + fmtD(u.vzNeuAb) : " ab 01.01.2027") : null], ["Garage/Stellplatz", u.garage ? eur(u.garage) : null], ["Zahler", u.zahler], ["Jobcenter", u.jobcenter], ["Telefon", u.telefon], ["E-Mail", u.email]];
  return `<section class="card"><div class="trio">
      <div><div class="l">Soll im Monat</div><div class="v num">${eur(u.gesamt)}</div></div>
      <div><div class="l">Offen</div><div class="v num">${offenText(k ? k.offen : null)}</div></div>
      <div><div class="l">Kaution</div><div class="v num">${u.kaution != null ? eur(u.kaution) : "–"}</div></div>
    </div></section>
  <section class="card"><div class="card-h"><h2>Mietvertrag</h2>${darf() ? `<button class="btn sm" data-edit="${esc(u.id)}">Bearbeiten</button>` : ""}</div>
    <div class="kv">${kv.map(([l, v]) => `<div><span>${l}</span><b class="num">${v ? esc(v) : "–"}</b></div>`).join("")}</div></section>
  <section class="card"><div class="card-h"><h2>Notizen</h2></div><div class="notes">${u.hinweise ? esc(u.hinweise) : '<span class="muted">Keine Notizen.</span>'}</div></section>`;
}
function tKonto(u) {
  const k = konto(u.id);
  if (!k) return `<section class="card">${leer("Für diese Einheit gibt es noch keine Zahlen aus der Master-Excel.")}</section>`;
  const m = k.monate || [], last = m[m.length - 1];
  const monat = s => { const [y, mo] = s.split("-"); return MON[+mo - 1] + " " + y; };
  return `<section class="card"><div class="trio">
      <div><div class="l">Offen</div><div class="v num">${offenText(k.offen)}</div></div>
      <div><div class="l">Soll im Monat</div><div class="v num">${eur(k.soll)}</div></div>
      <div><div class="l">${last ? "Gezahlt im " + MON[+last.monat.slice(5) - 1] : "Gezahlt"}</div><div class="v num">${last ? eur(last.ist) : "–"}</div></div>
    </div><div class="small muted" style="margin-top:14px">Stand ${fmtD(S.finanzen.stand)} · aus der Master-Excel</div></section>
  ${m.length ? `<section class="card"><div class="card-h"><h2>Monate</h2></div>
    <table class="t num"><thead><tr><th>Monat</th><th>Soll</th><th>Gezahlt</th><th>Saldo</th></tr></thead><tbody>
    ${m.slice().reverse().map(r => `<tr><td>${monat(r.monat)}</td><td>${eur(r.soll)}</td><td class="${r.ist < r.soll - 0.5 ? "warn" : ""}">${eur(r.ist)}</td><td class="${r.saldo > 0.5 ? "danger" : ""}">${eur(r.saldo)}</td></tr>`).join("")}
    </tbody></table></section>` : ""}
  ${k.bk || k.kaution ? `<section class="card"><div class="kv">${k.bk ? `<div><span>Betriebskosten</span><b>${esc(k.bk)}</b></div>` : ""}${k.kaution ? `<div><span>Kaution</span><b>${esc(k.kaution)}</b></div>` : ""}</div></section>` : ""}`;
}
const FS = { vorbereitung: ["In Vorbereitung", "warn"], anwalt: ["Beim Anwalt", "info"], gericht: ["Gericht", "danger"], vollstreckung: ["Vollstreckung", "danger"], erledigt: ["Erledigt", "ok"] };
function tFall(u, f) {
  const st = FS[f.status] || [f.status, "info"];
  const chronik = (f.chronik || []).slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  return `<section class="card"><div class="card-h"><h2>${esc(f.titel)}</h2><span class="pill ${st[1]}">${st[0]}</span></div>
    <div class="kv">
      <div><span>Forderung</span><b class="num">${f.forderung != null ? eur(f.forderung) : "–"}</b></div>
      <div><span>Frist</span><b class="${f.frist && days(f.frist) < 0 && f.status !== "erledigt" ? "danger" : ""}">${f.frist ? fmtD(f.frist) + (f.status !== "erledigt" ? " · " + rel(f.frist) : "") : "–"}</b></div>
      <div><span>Anwalt</span><b>${esc(f.anwalt || "noch nicht eingetragen")}</b></div>
      <div><span>Aktenzeichen</span><b>${esc(f.aktenzeichen || "–")}</b></div>
    </div>
    <div style="margin-top:18px"><span class="muted small">Nächster Schritt</span><div style="font-weight:500">${esc(f.naechsterSchritt || "–")}</div></div>
    ${f.forderungText ? `<div class="small muted" style="margin-top:12px">${esc(f.forderungText)}</div>` : ""}
    ${darf() ? `<div style="margin-top:18px"><button class="btn sm" data-fedit="${esc(f.id)}">Bearbeiten</button></div>` : ""}
  </section>
  <section class="card"><div class="card-h"><h2>Verlauf</h2>${darf() ? `<button class="btn sm" data-fadd="${esc(f.id)}">Eintrag</button>` : ""}</div>
    ${chronik.length ? `<ul class="tl">${chronik.map(c => `<li><div class="d">${fmtD(c.datum)}</div><div>${esc(c.text)}</div></li>`).join("")}</ul>` : leer("Noch kein Eintrag.")}</section>`;
}
function tFristen(u, f, tasks) {
  const o = tasks.filter(a => a.status !== "erledigt").sort(nachDatum), e = tasks.filter(a => a.status === "erledigt");
  return `<section class="card"><div class="card-h"><h2>Fristen und Aufgaben</h2>${darf() ? `<button class="btn sm" data-tadd="${esc(u.id)}">Neue Frist</button>` : ""}</div>
    ${o.length ? `<ul class="rows">${o.map(a => taskRow(a, { ohneEinheit: true, notiz: true })).join("")}</ul>` : leer("Nichts offen.")}
    ${e.length ? `<div class="grp" style="margin-top:22px">Erledigt</div><ul class="rows">${e.map(a => taskRow(a, { ohneEinheit: true })).join("")}</ul>` : ""}</section>`;
}

/* ---------- Dokumente ---------- */
function docIcon(n) { const e = endung(n); const c = ["docx", "doc", "txt"].includes(e) ? "doc" : ["xlsx", "xls", "xlsm", "csv"].includes(e) ? "xls" : ["png", "jpg", "jpeg", "heic", "gif", "webp"].includes(e) ? "img" : ""; return `<span class="ico ${c}">${esc((e || "?").toUpperCase().slice(0, 4))}</span>`; }
function docRow(d, opt = {}) {
  const sub = opt.ordner && d.ordner ? d.ordner.split("/").slice(opt.ab || 0).join(" › ") : "";
  return `<li class="doc-row" data-doc="${esc(d.id)}" tabindex="0">${docIcon(d.name)}<div class="main"><div class="t">${esc(lesbar(d.name))}</div><div class="m"><span>${esc(endung(d.name).toUpperCase())}${d.groesse ? " · " + groesse(d.groesse) : ""}</span>${sub ? `<span>${esc(sub)}</span>` : ""}</div></div></li>`;
}
// Datierte Dateien zuerst (neueste oben), danach die übrigen alphabetisch
const sortDatum = n => { const m = String(n).match(/^(20\d\d)[-_](\d{1,2})(?:[-_](\d{1,2}))?/); return m ? `${m[1]}-${pad(m[2])}-${pad(m[3] || 0)}` : datumAusName(n); };
const sortiereDocs = l => l.slice().sort((a, b) => { const da = sortDatum(a.name), db = sortDatum(b.name); if (da && db) return db.localeCompare(da) || a.name.localeCompare(b.name, "de"); if (da || db) return da ? -1 : 1; return a.name.localeCompare(b.name, "de"); });
function suche(liste, q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  return liste.filter(d => { const t = (d.name + " " + d.ordner).toLowerCase().replace(/_/g, " "); return w.every(x => t.includes(x)); });
}
function tDocs(u, f, t, docs) {
  if (!docs) return `<section class="card">${laedt()}</section>`;
  const q = S.docQ.trim();
  const l = q ? suche(docs, q) : docs;
  const ab = u.ordner.split("/").length;
  const gruppen = {}; l.forEach(d => { const g = d.ordner.split("/").slice(ab).join(" › "); (gruppen[g] = gruppen[g] || []).push(d); });
  return `<section class="card"><input class="search" id="doc-q" type="search" placeholder="In ${docs.length} Dokumenten suchen" value="${esc(S.docQ)}" autocomplete="off">
    ${Object.keys(gruppen).sort().map(g => `${g ? `<div class="grp" style="margin-top:22px">${esc(g.replace(/_/g, " "))}</div>` : ""}<ul class="rows">${sortiereDocs(gruppen[g]).map(d => docRow(d)).join("")}</ul>`).join("") || leer("Nichts gefunden.")}
  </section>`;
}
function vDokumente() {
  const kopf = n => `<div class="head"><h1>Dokumente</h1><div class="sub">${n}</div></div>`;
  if (!S.dateien) return kopf("Wird aus Google Drive geladen …") + `<section class="card">${laedt()}</section>`;
  const liste = S.dateien.liste;
  const q = S.docQ.trim();
  const such = `<input class="search" id="doc-q" type="search" placeholder="In ${liste.length} Dokumenten suchen" value="${esc(S.docQ)}" autocomplete="off">`;
  const stand = `<div class="small muted" style="margin-top:14px">${S.dateienLaedt ? "Wird aktualisiert …" : "Stand " + new Date(S.dateien.zeit).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr · "}${S.dateienLaedt ? "" : `<button class="link small" data-neuladen>Aktualisieren</button>`}</div>`;
  if (q) {
    const t = suche(liste, q); const zeig = sortiereDocs(t).slice(0, 150);
    return kopf(`${t.length} Treffer`) + `<section class="card">${such}${zeig.length ? `<ul class="rows">${zeig.map(d => docRow(d, { ordner: true })).join("")}</ul>` : leer("Nichts gefunden.")}${t.length > 150 ? `<div class="more">Weitere ${t.length - 150} – bitte genauer suchen.</div>` : ""}</section>`;
  }
  const gruppen = {}; liste.forEach(d => { const g = d.ordner.split("/")[0] || "Hauptordner"; (gruppen[g] = gruppen[g] || []).push(d); });
  return kopf(`${liste.length} Dateien in 3_DAHLSTRASSE`) + `<section class="card">${such}<div style="margin-top:10px">${Object.keys(gruppen).sort().map(g => {
    const offen = !!S.docOffen[g];
    return `<button class="folder-h ${offen ? "open" : ""}" data-ordner="${esc(g)}" aria-expanded="${offen}"><span class="ar">›</span>${esc(g.replace(/^\d\d_/, "").replace(/_/g, " "))}<span class="c">${gruppen[g].length}</span></button>${offen ? `<ul class="rows" style="margin-bottom:8px">${sortiereDocs(gruppen[g]).map(d => docRow(d, { ordner: true, ab: 1 })).join("")}</ul>` : ""}`;
  }).join("")}</div>${stand}</section>`;
}
let pdfjs = null;
async function oeffneDoc(id) {
  const d = (S.dateien ? S.dateien.liste : []).find(x => x.id === id); if (!d) return;
  const e = endung(d.name), bild = ["png", "jpg", "jpeg", "gif", "webp"].includes(e), pdf = e === "pdf";
  sheet(lesbar(d.name), `<div class="pdf" id="pv">${pdf || bild ? laedt() : `<div class="pv-msg">Für ${esc(e.toUpperCase() || "diese Datei")} gibt es keine Vorschau. Lade die Datei herunter${d.link ? " oder öffne sie in Google Drive" : ""}.</div>`}</div>`,
    `${d.link ? `<a class="btn left" href="${esc(d.link)}" target="_blank" rel="noopener">In Drive öffnen</a>` : ""}<button class="btn primary" data-dl>Herunterladen</button>`, null, true);
  let blob = null;
  const holen = async () => blob || (blob = await B.datei(d.id));
  $("#sh-f [data-dl]").onclick = async () => {
    try { const b = await holen(); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = d.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
    catch (err) { toast("Download nicht möglich: " + err.message); }
  };
  if (!pdf && !bild) return;
  try {
    const b = await holen(); const pv = $("#pv"); if (!pv) return;
    if (bild) { pv.innerHTML = `<img alt="${esc(d.name)}" src="${URL.createObjectURL(b)}">`; return; }
    if (!pdfjs) { pdfjs = await import(CFG.pdfjs + "pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = CFG.pdfjs + "pdf.worker.min.mjs"; }
    const doc = await pdfjs.getDocument({ data: await b.arrayBuffer() }).promise;
    pv.innerHTML = "";
    const breite = Math.min(pv.clientWidth || 800, 900), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const max = Math.min(doc.numPages, 40);
    for (let i = 1; i <= max; i++) {
      if (!$("#pv")) return;
      const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: breite / v0.width * dpr });
      const c = document.createElement("canvas"); c.width = v.width; c.height = v.height; c.style.width = breite + "px";
      pv.appendChild(c); await p.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
    }
    if (doc.numPages > max) pv.insertAdjacentHTML("beforeend", `<div class="pv-msg">Weitere ${doc.numPages - max} Seiten – bitte herunterladen.</div>`);
  } catch (err) { const pv = $("#pv"); if (pv) pv.innerHTML = `<div class="pv-msg">Vorschau nicht möglich (${esc(err.message)}). Bitte herunterladen.</div>`; if (err instanceof AuthFehler) setStatus("auth"); }
}

/* ---------- Finanzen ---------- */
const monatName = s => { const [y, mo] = String(s).split("-"); return MON[+mo - 1] + " " + y; };
const betrag = v => `<span class="num ${v > 0 ? "ok" : ""}">${v > 0 ? "+" : ""}${eur(v)}</span>`;
const buchungen = () => (S.finanzen && S.finanzen.buchungen) || [];
const buchung = id => buchungen().find(b => b.id === id);
const klaerId = bid => "k" + String(bid).replace(/[^0-9A-Za-z]/g, "_");
const offeneKlaerung = () => ((S.finanzen && S.finanzen.ungeklaert) || []).map(buchung).filter(Boolean);
function excelLaden() {
  if (!B.ids.excel) { toast("Die Master-Excel wurde in Google Drive nicht gefunden."); return; }
  toast("Master-Excel wird geladen …");
  B.datei(B.ids.excel).then(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = CFG.excel; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast("Master-Excel heruntergeladen"); })
    .catch(e => toast("Download nicht möglich: " + e.message));
}
function vFinanzen() {
  const F = S.finanzen;
  const kopf = `<div class="head"><h1>Finanzen</h1><div class="sub">${F ? `Kontoauszug bis ${fmtD(F.stand)} · aus der Master-Excel` : "Zahlen aus der Master-Excel"}</div></div>`;
  if (!F) return kopf + `<section class="card">${leer("Noch keine Zahlen aus der Master-Excel.")}</section>`;
  const nK = offeneKlaerung().length;
  const tabs = [["ueberblick", "Überblick"], ["buchungen", "Buchungen"], ["klaerung", "Klärung" + (nK ? " " + nK : "")], ["jahre", "Jahre"]];
  const tab = tabs.some(t => t[0] === S.sub) ? S.sub : "ueberblick";
  const body = { ueberblick: fUeberblick, buchungen: fBuchungen, klaerung: fKlaerung, jahre: fJahre }[tab](F);
  return kopf + `<nav class="tabs" style="margin-top:0">${tabs.map(([k, l]) => `<a href="#/finanzen/${k}" class="${k === tab ? "on" : ""}">${esc(l)}</a>`).join("")}</nav>` + body;
}
function fUeberblick(F) {
  const k = F.kennzahlen || {};
  const mk = einheiten().map(u => ({ u, k: konto(u.id) })).filter(x => x.k);
  const monate = Object.keys(F.monate || {}).sort().reverse().slice(0, 12);
  const alt = F.mietkontoStand && F.mietkontoStand < F.stand;
  return `<div class="stats" style="margin-top:0">
    <div class="stat"><span class="l">Kontostand</span><span class="v num">${eur(k.kontostand)}</span><span class="s">am ${fmtD(F.stand)}</span></div>
    <div class="stat"><span class="l">Offene Forderungen</span><span class="v num ${k.offenGesamt > 0 ? "danger" : ""}">${eur(k.offenGesamt)}</span><span class="s">Mieten und BK-Abrechnungen</span></div>
    <a class="stat" href="#/finanzen/klaerung"><span class="l">Ungeklärte Buchungen</span><span class="v num ${k.ungeklaert ? "warn" : ""}">${k.ungeklaert || 0}</span><span class="s">${k.ungeklaert ? "bitte zuordnen" : "alles zugeordnet"}</span></a>
  </div>
  <section class="card" style="margin-top:16px"><div class="card-h"><h2>Mietkonten</h2><span class="muted small">Soll ${eur(k.sollMonat)} im Monat</span></div>
    ${alt ? `<div class="hint" style="margin:-4px 0 10px">Mietkonten Stand ${fmtD(F.mietkontoStand)} – die Excel wird beim nächsten Rechenlauf aktualisiert.</div>` : ""}
    <ul class="rows">${mk.map(({ u, k }) => `<li><div class="main click" data-href="#/wohnung/${esc(u.id)}/mietkonto"><div class="t">${esc(u.name)}</div><div class="m"><span>${esc(u.mieter)}</span><span>Soll ${eur(k.soll)}</span></div></div><div class="num" style="text-align:right;font-weight:550">${offenText(k.offen)}</div></li>`).join("")}</ul></section>
  <section class="card"><div class="card-h"><h2>Letzte Monate</h2><button class="btn sm" data-excel>Master-Excel herunterladen</button></div>
    <div class="tscroll"><table class="t num"><thead><tr><th>Monat</th><th>Mieten</th><th>Betriebskosten</th><th>Cashflow</th><th>Kontostand</th></tr></thead><tbody>
    ${monate.map(m => { const x = F.monate[m]; return `<tr><td>${monatName(m)}</td><td>${eur(x.miete)}</td><td>${eur(x.bk)}</td><td class="${x.cashflow < 0 ? "danger" : ""}">${eur(x.cashflow)}</td><td>${x.kontostand != null ? eur(x.kontostand) : "–"}</td></tr>`; }).join("")}
    </tbody></table></div>
    <div class="small muted" style="margin-top:12px">Cashflow = Mieten + Betriebskosten + nicht umlagefähige Kosten + Zinsen (ohne LBS, Eigentümer, Fördermittel).</div></section>`;
}
function fBuchungen(F) {
  const f = S.finFilter; const alle = buchungen();
  const jahre = [...new Set(alle.map(b => b.datum.slice(0, 4)))].sort().reverse();
  const hk = [...new Set(alle.map(b => b.hkat))].sort((a, b) => a.localeCompare(b, "de"));
  let l = alle.filter(b => (!f.jahr || b.datum.startsWith(f.jahr)) && (!f.einheit || (f.einheit === "-" ? !b.einheit : b.einheit === f.einheit)) && (!f.kat || b.hkat === f.kat));
  const q = S.finQ.trim().toLowerCase();
  if (q) { const w = q.split(/\s+/); l = l.filter(b => { const t = `${b.text} ${b.ukat} ${b.hkat} ${b.schluessel} ${b.bem} ${b.art} ${fmtD(b.datum)} ${nf2.format(b.betrag)} ${(b.betrag || 0).toFixed(2).replace(".", ",")}`.toLowerCase(); return w.every(x => t.includes(x)); }); }
  l = l.slice().reverse();
  const summe = l.reduce((s, b) => s + (b.betrag || 0), 0);
  const zeig = l.slice(0, S.finMehr);
  const gruppen = []; zeig.forEach(b => { const m = b.datum.slice(0, 7); const g = gruppen[gruppen.length - 1]; if (g && g.m === m) g.l.push(b); else gruppen.push({ m, l: [b] }); });
  const sel = (id, leerText, opts, v) => `<select class="btn sm" id="${id}">${`<option value="">${leerText}</option>` + opts.map(([k, t]) => `<option value="${esc(k)}" ${v === k ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  return `<section class="card"><input class="search" id="fin-q" type="search" placeholder="Buchungen durchsuchen (Text, Betrag, Datum)" value="${esc(S.finQ)}" autocomplete="off">
    <div class="toolbar" style="margin:8px 0 4px">${sel("fin-jahr", "Alle Jahre", jahre.map(j => [j, j]), f.jahr)}${sel("fin-einheit", "Alle Bereiche", einheiten().map(u => [u.id, u.name]).concat([["-", "Ohne Mieter"]]), f.einheit)}${sel("fin-kat", "Alle Kategorien", hk.map(h => [h, h]), f.kat)}</div>
    <div class="small muted">${l.length} Buchungen · Summe ${eur(summe)}</div>
    ${gruppen.map(g => { const s = g.l.reduce((a, b) => a + (b.betrag || 0), 0); return `<div class="grp" style="margin-top:22px">${monatName(g.m)}<span style="float:right;text-transform:none;letter-spacing:0">${eur(s)}</span></div><ul class="rows">${g.l.map(buchungRow).join("")}</ul>`; }).join("") || leer("Keine Buchung gefunden.")}
    ${l.length > zeig.length ? `<button class="btn" data-finmehr style="margin-top:14px;width:100%">Weitere ${Math.min(200, l.length - zeig.length)} zeigen</button>` : ""}
  </section>`;
}
function buchungRow(b) {
  const u = b.einheit && unit(b.einheit); const k = eintrag("klaerung", klaerId(b.id));
  return `<li class="doc-row" data-buchung="${esc(b.id)}" tabindex="0"><div class="main"><div class="t clamp">${esc(b.text || b.art)}</div>
    <div class="m"><span>${fmtD(b.datum)}</span><span class="${b.typ === "UNGEKLÄRT" ? "warn" : ""}">${esc(b.typ === "UNGEKLÄRT" ? (k ? "Vorschlag: " + (k.ukat || "eingetragen") : "ungeklärt") : b.ukat)}</span>${u ? `<span class="tag">${esc(u.name)}</span>` : ""}</div></div>
    <div style="text-align:right;font-weight:550;white-space:nowrap">${betrag(b.betrag)}</div></li>`;
}
function fKlaerung(F) {
  const offen = offeneKlaerung();
  const erledigt = alle("klaerung").filter(k => !(F.ungeklaert || []).includes(k.buchung)).sort((a, b) => String(b.geaendert).localeCompare(String(a.geaendert))).slice(0, 5);
  return `<section class="card"><div class="card-h"><h2>${offen.length ? (offen.length === 1 ? "Eine Buchung" : offen.length + " Buchungen") + " ohne Zuordnung" : "Alles zugeordnet"}</h2></div>
    <div class="muted" style="margin:-6px 0 8px">${darf() ? "Trag ein, wofür die Zahlung war. Claude übernimmt das beim nächsten „Eingang abarbeiten“ in die Master-Excel." : "Diese Buchungen sind in der Master-Excel noch keiner Kategorie zugeordnet."}</div>
    ${offen.length ? `<ul class="rows">${offen.map(b => { const k = eintrag("klaerung", klaerId(b.id)); const u = k && k.einheit && unit(k.einheit);
      return `<li class="doc-row" data-buchung="${esc(b.id)}" tabindex="0"><div class="main"><div class="t">${esc(b.text || b.art)}</div>
        <div class="m"><span>${fmtD(b.datum)}</span><span>${esc(b.art)}</span></div>
        ${k ? `<div class="note" style="color:var(--ok)">Dein Vorschlag: ${esc([k.ukat, u && u.name, k.notiz].filter(Boolean).join(" · "))} – wartet auf Übernahme</div>` : darf() ? `<div class="note" style="color:var(--accent)">Zuordnen ›</div>` : ""}</div>
        <div style="text-align:right;font-weight:550;white-space:nowrap">${betrag(b.betrag)}</div></li>`; }).join("")}</ul>` : leer("Alle Buchungen sind einer Kategorie zugeordnet.")}</section>
  ${erledigt.length ? `<section class="card"><div class="card-h"><h2>Übernommen</h2></div><ul class="rows">${erledigt.map(k => `<li><div class="main"><div class="t">${esc(k.ukat || "Zuordnung")}</div><div class="m"><span>Buchung ${esc(k.buchung)}</span>${k.notiz ? `<span>${esc(k.notiz)}</span>` : ""}</div></div></li>`).join("")}</ul></section>` : ""}`;
}
function fJahre(F) {
  const jahre = [...new Set(Object.keys(F.monate || {}).map(m => m.slice(0, 4)))].sort().slice(-4);
  const sum = (j, f) => Object.keys(F.monate).filter(m => m.startsWith(j)).reduce((s, m) => s + (F.monate[m][f] || 0), 0);
  const ende = j => { const m = Object.keys(F.monate).filter(x => x.startsWith(j) && F.monate[x].kontostand != null).sort().pop(); return m ? F.monate[m].kontostand : null; };
  const zeile = (l, f, cls = "") => `<tr class="${cls}"><td>${l}</td>${jahre.map(j => { const v = f(j); return `<td class="${v < 0 && cls.includes("sum") ? "danger" : ""}">${v == null ? "–" : eur(v)}</td>`; }).join("")}</tr>`;
  const kopf = `<thead><tr><th></th>${jahre.map(j => `<th>${j}${j === F.stand.slice(0, 4) ? "*" : ""}</th>`).join("")}</tr></thead>`;
  const erg = [["Mieteinnahmen", j => sum(j, "miete")], ["Betriebskosten (umlagefähig)", j => sum(j, "bk")], ["Nicht umlagefähige Kosten", j => sum(j, "nichtUml")],
    ["Überschuss vor Finanzierung", j => sum(j, "miete") + sum(j, "bk") + sum(j, "nichtUml"), "sum"], ["Zinsen Darlehen", j => sum(j, "zinsen")], ["Cashflow nach Zinsen", j => sum(j, "cashflow"), "sum"],
    ["LBS-Bausparrate", j => sum(j, "lbs")], ["Fördermittel und sonstige Einnahmen", j => sum(j, "sonstEin")], ["Eigentümer (Einlagen + / Entnahmen –)", j => sum(j, "eigentuemer")], ["Kontostand am Jahresende", ende, "sum"]];
  return `<section class="card"><div class="card-h"><h2>Ergebnis je Jahr</h2></div><div class="tscroll"><table class="t num jt">${kopf}<tbody>${erg.map(([l, f, c]) => zeile(l, f, c)).join("")}</tbody></table></div>
    <div class="small muted" style="margin-top:12px">* laufendes Jahr bis ${fmtD(F.stand)}</div></section>
  <section class="card"><div class="card-h"><h2>Nach Kategorien</h2></div><div class="tscroll"><table class="t num jt">${kopf}<tbody>
    ${(F.jahre || []).map(h => { const offen = !!S.jahrOffen[h.kat]; return `<tr class="kat click" data-jahr="${esc(h.kat)}"><td><span class="ar ${offen ? "open" : ""}">›</span>${esc(h.kat)}</td>${jahre.map(j => `<td>${h.werte[j] != null ? eur(h.werte[j]) : "–"}</td>`).join("")}</tr>
      ${offen ? (h.unter || []).map(x => `<tr class="unter"><td>${esc(x.kat)}</td>${jahre.map(j => `<td>${x.werte[j] != null ? eur(x.werte[j]) : "–"}</td>`).join("")}</tr>`).join("") : ""}`; }).join("")}
  </tbody></table></div></section>`;
}
function buchungSheet(b) {
  const u = b.einheit && unit(b.einheit); const kid = klaerId(b.id); const k = eintrag("klaerung", kid);
  const kv = `<div class="kv"><div><span>Datum</span><b>${fmtD(b.datum)}</b></div><div><span>Betrag</span><b>${betrag(b.betrag)}</b></div>
    <div><span>Kategorie</span><b>${esc(b.typ === "UNGEKLÄRT" ? "ungeklärt" : b.ukat)}</b></div><div><span>Mieter</span><b>${u ? esc(u.name) : esc(b.schluessel || "–")}</b></div>
    <div><span>Buchungsart</span><b>${esc(b.art || "–")}</b></div><div><span>Kontoauszug</span><b>${esc(b.auszug || "–")} · Nr. ${esc(b.id)}</b></div></div>
    <div class="notes" style="margin-top:18px">${esc(b.text)}</div>${b.bem ? `<div class="small muted" style="margin-top:10px">Bemerkung: ${esc(b.bem)}</div>` : ""}`;
  if (b.typ !== "UNGEKLÄRT" || !darf()) { sheet("Buchung", kv + (k ? `<div class="hint" style="margin-top:16px">Dein Vorschlag: ${esc([k.ukat, k.notiz].filter(Boolean).join(" · "))}</div>` : ""), ""); return; }
  const ukats = [...new Set(buchungen().map(x => x.ukat).filter(Boolean))].sort((a, c) => a.localeCompare(c, "de"));
  sheet("Buchung zuordnen", kv + `<form class="form" style="margin-top:20px">
    <label class="w">Wofür war die Zahlung?<select name="ukat"><option value="">Bitte wählen</option>${ukats.map(x => `<option ${k && k.ukat === x ? "selected" : ""}>${esc(x)}</option>`).join("")}<option value="Andere – siehe Notiz" ${k && k.ukat === "Andere – siehe Notiz" ? "selected" : ""}>Andere – siehe Notiz</option></select></label>
    <label class="w">Mieter (falls es eine Miete ist)<select name="einheit"><option value="">Kein Mieter</option>${einheiten().map(x => `<option value="${esc(x.id)}" ${k && k.einheit === x.id ? "selected" : ""}>${esc(x.name)} – ${esc(x.mieter)}</option>`).join("")}</select></label>
    <label class="w">Notiz für Claude<textarea name="notiz" placeholder="z. B. Stadtwerke-Vertrag für den Hausstrom, gehört zu Allgemeinstrom">${esc(k ? k.notiz : "")}</textarea></label>
    <div class="hint">Claude trägt das beim nächsten „Eingang abarbeiten“ in die Master-Excel ein.</div></form>`,
    (k ? `<button class="btn left danger-btn" data-del>Vorschlag löschen</button>` : "") + FOOT, () => {
      const v = formular(); if (!v.ukat && !v.notiz.trim()) { toast("Bitte eine Kategorie wählen oder eine Notiz schreiben."); return false; }
      setze("klaerung", kid, Object.assign({}, k || { erstellt: jetzt() }, { buchung: b.id, datum: b.datum, betrag: b.betrag, ukat: v.ukat || null, einheit: v.einheit || null, notiz: txt(v.notiz), status: "offen" }));
      toast("Vorschlag gespeichert", () => k ? setze("klaerung", kid, k) : setze("klaerung", kid, Object.assign({}, eintrag("klaerung", kid), { geloescht: true })));
    }, true);
  const del = $("#sh-f [data-del]"); if (del) del.onclick = () => { closeSheet(); aendere("klaerung", kid, { geloescht: true }, "Vorschlag gelöscht"); };
}

/* ---------- Postausgang ---------- */
const PS = { vorlage: ["Entwurf", "info"], versandfertig: ["Versandfertig", "warn"], versendet: ["Versendet", "info"], zugestellt: ["Zugestellt", "ok"] };
const ZUSTELL = ["Einwurf-Einschreiben", "Einschreiben mit Rückschein", "Persönlich übergeben (Bote)", "Briefkasten (Bote)", "Post", "Gerichtsvollzieher", "E-Mail", "Fax"];
const postDatum = p => p.zugestelltAm || p.versendetAm || datumAusName(p.name) || "";
const postDoc = p => { if (!S.dateien || !p.pfad) return null; const pf = p.pfad.normalize("NFC"); return S.dateien.liste.find(d => (d.ordner ? d.ordner + "/" : "") + d.name === pf) || null; };
function vPost() {
  const l = alle("post");
  const offen = l.filter(p => p.status !== "zugestellt").length;
  const kopf = `<div class="head"><h1>Postausgang</h1><div class="sub">${offen ? offen + " noch nicht zugestellt" : "Alles zugestellt"} · Briefe von Claude liegen in _POSTAUSGANG</div></div>
    ${darf() ? `<div class="toolbar"><span class="sp"></span><button class="btn primary sm" data-padd>Brief erfassen</button></div>` : ""}`;
  const gruppen = ["versandfertig", "versendet", "vorlage", "zugestellt"].map(s => [s, l.filter(p => p.status === s).sort((a, b) => postDatum(b).localeCompare(postDatum(a)))]).filter(g => g[1].length);
  if (!gruppen.length) return kopf + `<section class="card">${leer("Noch keine Briefe.")}</section>`;
  return kopf + gruppen.map(([s, g]) => {
    const zeig = s === "zugestellt" && !S.postAlle ? g.slice(0, 6) : g;
    return `<section class="card"><div class="card-h"><h2>${PS[s][0]}</h2><span class="pill ${PS[s][1]}">${g.length}</span></div><ul class="rows">${zeig.map(postRow).join("")}</ul>
      ${zeig.length < g.length ? `<button class="link" data-palle>Alle ${g.length} zeigen</button>` : ""}</section>`;
  }).join("");
}
function postRow(p) {
  const u = p.einheit && unit(p.einheit);
  const info = p.status === "zugestellt" ? `zugestellt ${fmtD(p.zugestelltAm)}${p.zustellart ? " · " + p.zustellart : ""}` : p.status === "versendet" ? `versendet ${fmtD(p.versendetAm)}${p.zustellart ? " · " + p.zustellart : ""}` : p.status === "versandfertig" ? "liegt zum Versand bereit" : "Entwurf";
  const naechst = { versandfertig: ["versendet", "Versendet"], versendet: ["zugestellt", "Zugestellt"] }[p.status];
  return `<li>${docIcon(p.name)}<div class="main click" data-post="${esc(p.id)}"><div class="t">${esc(lesbar(p.name))}</div>
    <div class="m"><span>${esc(info)}</span>${p.empfaenger ? `<span>an ${esc(p.empfaenger)}</span>` : ""}${u ? `<a class="tag" href="#/wohnung/${esc(u.id)}">${esc(u.name)}</a>` : ""}</div></div>
    ${naechst && darf() ? `<button class="btn sm" data-pnext="${esc(p.id)}" data-st="${naechst[0]}">${naechst[1]}</button>` : ""}</li>`;
}
function postWeiter(id, st) {
  const p = eintrag("post", id); if (!p) return;
  const n = { status: st }; if (st === "versendet") n.versendetAm = p.versendetAm || heute(); if (st === "zugestellt") n.zugestelltAm = p.zugestelltAm || heute();
  aendere("post", id, n, st === "versendet" ? "Als versendet markiert" : "Als zugestellt markiert");
}
function postSheet(p) {
  const neu = !p; p = p || { name: "", einheit: null, status: "versandfertig", empfaenger: "", notiz: "" };
  const d = postDoc(p);
  const knopfDoc = d ? `<button class="btn left" data-pdoc>Dokument ansehen</button>` : "";
  if (!darf()) {
    const u = p.einheit && unit(p.einheit);
    sheet(lesbar(p.name), `<div class="kv"><div><span>Status</span><b>${PS[p.status] ? PS[p.status][0] : esc(p.status)}</b></div><div><span>Wohnung</span><b>${u ? esc(u.name) : "–"}</b></div><div><span>Empfänger</span><b>${esc(p.empfaenger || "Mieter")}</b></div><div><span>Zustellung</span><b>${esc(p.zustellart || "–")}</b></div><div><span>Versendet am</span><b>${p.versendetAm ? fmtD(p.versendetAm) : "–"}</b></div><div><span>Zugestellt am</span><b>${p.zugestelltAm ? fmtD(p.zugestelltAm) : "–"}</b></div><div><span>Bote / Zeuge</span><b>${esc(p.bote || "–")}</b></div></div>${p.notiz ? `<div class="notes" style="margin-top:18px">${esc(p.notiz)}</div>` : ""}`, knopfDoc);
  } else {
    sheet(neu ? "Brief erfassen" : "Brief", `<form class="form">
      ${neu ? `<label class="w">Dateiname oder Bezeichnung<input name="name" type="text" placeholder="z. B. 2026-12-05_Mahnung_Nachname.pdf"></label>` : `<div class="w" style="font-weight:500">${esc(lesbar(p.name))}</div>`}
      <label>Status<select name="status">${Object.entries(PS).map(([k, [l]]) => `<option value="${k}" ${p.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>Wohnung<select name="einheit"><option value="">Ganzes Haus / andere</option>${einheiten().map(u => `<option value="${esc(u.id)}" ${u.id === p.einheit ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
      ${inp("empfaenger", "Empfänger (falls nicht der Mieter)", p.empfaenger, "text", "w")}
      <label>Zustellart<select name="zustellart"><option value="">–</option>${(ZUSTELL.includes(p.zustellart) || !p.zustellart ? ZUSTELL : [p.zustellart].concat(ZUSTELL)).map(z => `<option ${z === p.zustellart ? "selected" : ""}>${esc(z)}</option>`).join("")}</select></label>
      ${inp("bote", "Bote / Zeuge", p.bote)}${inp("versendetAm", "Versendet am", p.versendetAm, "date")}${inp("zugestelltAm", "Zugestellt am", p.zugestelltAm, "date")}
      <label class="w">Notiz<textarea name="notiz">${esc(p.notiz)}</textarea></label>
      ${!neu && p.pfad ? `<div class="hint w">Datei: ${esc(p.pfad)}</div>` : ""}</form>`,
      knopfDoc + (neu ? "" : `<button class="btn danger-btn" data-del>Löschen</button>`) + FOOT, () => {
        const v = formular(); if (neu && !v.name.trim()) { toast("Bitte eine Bezeichnung eintragen."); return false; }
        const daten = { status: v.status, einheit: v.einheit || null, empfaenger: txt(v.empfaenger), zustellart: txt(v.zustellart), bote: txt(v.bote), versendetAm: v.versendetAm || null, zugestelltAm: v.zugestelltAm || null, notiz: txt(v.notiz) };
        if (daten.status === "zugestellt" && !daten.zugestelltAm) daten.zugestelltAm = heute();
        if (daten.status === "versendet" && !daten.versendetAm) daten.versendetAm = heute();
        if (neu) { const id = neueId("p"); setze("post", id, Object.assign({ name: v.name.trim(), pfad: null, erstellt: jetzt(), quelle: "App" }, daten)); toast("Brief erfasst", () => setze("post", id, Object.assign({}, eintrag("post", id), { geloescht: true }))); }
        else aendere("post", p.id, daten);
      }, true);
    const del = $("#sh-f [data-del]"); if (del) del.onclick = () => { closeSheet(); aendere("post", p.id, { geloescht: true }, "Gelöscht"); };
  }
  const b = $("#sh-f [data-pdoc]"); if (b) b.onclick = () => oeffneDoc(d.id);
}

/* ---------- Rechtsfälle ---------- */
function vFaelle() {
  const l = alle("faelle");
  const offen = l.filter(f => f.status !== "erledigt").sort((a, b) => (a.frist || "9999").localeCompare(b.frist || "9999"));
  const erl = l.filter(f => f.status === "erledigt");
  const summe = offen.reduce((s, f) => s + (f.forderung || 0), 0);
  return `<div class="head"><h1>Rechtsfälle</h1><div class="sub">${offen.length} offen${summe ? " · Forderungen " + eur(summe) : ""}</div></div>
    ${offen.length ? `<div class="units">${offen.map(fallKarte).join("")}</div>` : `<section class="card">${leer("Kein offener Rechtsfall.")}</section>`}
    ${erl.length ? `<div class="grp" style="margin:28px 0 12px">Erledigt</div><div class="units">${erl.map(fallKarte).join("")}</div>` : ""}`;
}
function fallKarte(f) {
  const u = unit(f.einheit) || { name: f.einheit, mieter: "" }; const st = FS[f.status] || [f.status, "info"];
  const letzte = (f.chronik || []).slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum)))[0];
  const ueber = f.frist && f.status !== "erledigt" && days(f.frist) < 0;
  return `<a class="unit click" href="#/wohnung/${esc(f.einheit)}/rechtsfall">
    <div class="top"><span class="n">${esc(u.name)}</span><span class="pill ${st[1]}">${st[0]}</span></div>
    <div class="w">${esc(f.titel)}${u.mieter ? " · " + esc(u.mieter) : ""}</div>
    <div class="f"><span>Forderung<b class="num">${f.forderung != null ? eur(f.forderung) : "–"}</b></span><span>Frist<b class="${ueber ? "danger" : ""}">${f.frist ? fmtD(f.frist) : "–"}</b></span></div>
    ${f.naechsterSchritt ? `<div style="margin-top:10px;font-size:14.5px"><span class="muted">Nächster Schritt: </span>${esc(f.naechsterSchritt)}</div>` : ""}
    ${letzte ? `<div class="small muted" style="margin-top:6px">Zuletzt ${fmtD(letzte.datum)}: ${esc(letzte.text)}</div>` : ""}</a>`;
}

/* ---------- Ereignisse ---------- */
function bind() {
  $$("[data-chk]").forEach(b => b.onclick = e => { e.preventDefault(); abhaken(b.dataset.chk); });
  $$("[data-task]").forEach(b => b.onclick = e => { if (e.target.closest("a")) return; aufgabeSheet(eintrag("aufgaben", b.dataset.task)); });
  $$("[data-edit]").forEach(b => b.onclick = () => einheitSheet(unit(b.dataset.edit)));
  $$("[data-fedit]").forEach(b => b.onclick = () => fallSheet(eintrag("faelle", b.dataset.fedit)));
  $$("[data-fadd]").forEach(b => b.onclick = () => chronikSheet(eintrag("faelle", b.dataset.fadd)));
  $$("[data-tadd]").forEach(b => b.onclick = () => aufgabeSheet(null, b.dataset.tadd));
  $$("[data-doc]").forEach(r => { r.onclick = () => oeffneDoc(r.dataset.doc); r.onkeydown = e => { if (e.key === "Enter") oeffneDoc(r.dataset.doc); }; });
  $$("[data-ordner]").forEach(b => b.onclick = () => { S.docOffen[b.dataset.ordner] = !S.docOffen[b.dataset.ordner]; render(); });
  $$("[data-neuladen]").forEach(b => b.onclick = () => dateienLaden());
  $$("[data-login]").forEach(b => b.onclick = () => anmelden(false));
  $$("[data-retry]").forEach(b => b.onclick = () => abgleich());
  $$("[data-ansicht]").forEach(b => b.onclick = () => { S.fristAnsicht = b.dataset.ansicht; render(); });
  $$("[data-kal]").forEach(b => b.onclick = () => { const [y, m] = (S.kalMonat || heute().slice(0, 7)).split("-").map(Number); const d = new Date(y, m - 1 + Number(b.dataset.kal), 1); S.kalMonat = isoDay(d).slice(0, 7); S.kalTag = null; render(); });
  $$("[data-tag]").forEach(b => b.onclick = () => { S.kalTag = b.dataset.tag || null; render(); });
  $$("[data-erl]").forEach(b => b.onclick = () => { S.erledigtAlle = !S.erledigtAlle; render(); });
  $$("[data-senden]").forEach(b => b.onclick = () => { const id = b.dataset.senden, t = $(`[data-antwort="${CSS.escape(id)}"]`).value.trim(); if (!t) { toast("Bitte eine Antwort eintragen."); return; } aendere("fragen", id, { antwort: t, status: "beantwortet", beantwortetAm: jetzt() }, "Antwort gespeichert"); });
  $$("[data-href]").forEach(b => b.onclick = () => { location.hash = b.dataset.href; });
  $$("[data-excel]").forEach(b => b.onclick = excelLaden);
  $$("[data-buchung]").forEach(r => { const auf = () => { const b = buchung(r.dataset.buchung); if (b) buchungSheet(b); }; r.onclick = auf; r.onkeydown = e => { if (e.key === "Enter") auf(); }; });
  $$("[data-finmehr]").forEach(b => b.onclick = () => { S.finMehr += 200; render(); });
  $$("[data-jahr]").forEach(b => b.onclick = () => { S.jahrOffen[b.dataset.jahr] = !S.jahrOffen[b.dataset.jahr]; render(); });
  $$("[data-post]").forEach(b => b.onclick = e => { if (e.target.closest("a")) return; postSheet(eintrag("post", b.dataset.post)); });
  $$("[data-pnext]").forEach(b => b.onclick = () => postWeiter(b.dataset.pnext, b.dataset.st));
  $$("[data-padd]").forEach(b => b.onclick = () => postSheet(null));
  $$("[data-palle]").forEach(b => b.onclick = () => { S.postAlle = true; render(); });
  const fq = $("#fin-q"); if (fq) fq.oninput = () => { S.finQ = fq.value; S.finMehr = 200; render(); };
  ["jahr", "einheit", "kat"].forEach(k => { const s = $("#fin-" + k); if (s) s.onchange = () => { S.finFilter[k] = s.value; S.finMehr = 200; render(); }; });
  const ff = $("#frist-filter"); if (ff) ff.onchange = () => { S.fristFilter = ff.value; render(); };
  const q = $("#doc-q"); if (q) q.oninput = () => { S.docQ = q.value; render(); };
  const drop = $("#drop");
  if (drop) {
    const inp = $("#datei");
    $("#wahl").onclick = () => inp.click(); inp.onchange = () => { hochladenSheet(inp.files); inp.value = ""; };
    ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", e => hochladenSheet(e.dataTransfer.files));
  }
}
// Dateien, die irgendwo ins Fenster gezogen werden, landen im Eingang
window.addEventListener("dragover", e => { if (S.view !== "eingang" && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) e.preventDefault(); });
window.addEventListener("drop", e => { if (S.view === "eingang" || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); if (darf()) { location.hash = "#/eingang"; hochladenSheet(e.dataTransfer.files); } });

function abhaken(id) {
  const a = eintrag("aufgaben", id); if (!a || !darf()) return;
  const fertig = a.status !== "erledigt";
  aendere("aufgaben", id, { status: fertig ? "erledigt" : "offen", erledigtAm: fertig ? heute() : null }, fertig ? "Erledigt" : "Wieder offen");
}

/* ---------- Fenster von unten ---------- */
let sheetSave = null;
function sheet(title, body, foot, onSave, breit) {
  $("#sh-t").textContent = title; $("#sh-b").innerHTML = body; $("#sh-f").innerHTML = foot; $("#sh-f").hidden = !foot;
  $("#sheet").classList.toggle("wide", !!breit);
  sheetSave = onSave || null;
  $("#scrim").hidden = false; $("#sheet").hidden = false;
  requestAnimationFrame(() => { $("#scrim").classList.add("show"); $("#sheet").classList.add("show"); });
  $$("#sh-b [data-close]").forEach(a => a.onclick = () => closeSheet());
  $$("#sh-b [data-konto]").forEach(a => a.onclick = e => { e.preventDefault(); kontoSheet(); });
  const c = $("#sh-f [data-cancel]"); if (c) c.onclick = () => closeSheet();
  const s = $("#sh-f [data-save]"); if (s && onSave) s.onclick = () => { if (sheetSave && sheetSave() !== false) closeSheet(); };
  const f = $("#sh-b form"); if (f) f.onsubmit = e => { e.preventDefault(); if (s) s.click(); };
  const first = $("#sh-b input:not([type=date]),#sh-b textarea"); if (first && window.innerWidth > 899) setTimeout(() => first.focus(), 260);
}
function closeSheet(sofort) {
  $("#scrim").classList.remove("show"); $("#sheet").classList.remove("show");
  const weg = () => { $("#scrim").hidden = true; $("#sheet").hidden = true; $("#sh-b").innerHTML = ""; };
  sofort ? weg() : setTimeout(weg, 260);
}
$("#scrim").onclick = () => closeSheet(); $("#sh-x").onclick = () => closeSheet();
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#sheet").hidden) closeSheet(); });
const FOOT = `<button class="btn" data-cancel>Abbrechen</button><button class="btn primary" data-save>Speichern</button>`;
const inp = (k, l, v, t = "text", w = "") => `<label class="${w}">${l}<input name="${k}" type="${t}" ${t === "number" ? 'step="0.01" inputmode="decimal"' : ""} value="${esc(v ?? "")}"></label>`;
const formular = () => Object.fromEntries(new FormData($("#sh-b form")).entries());
const zahl = v => v === "" || v == null ? null : Number(String(v).replace(/\./g, "").replace(",", "."));
const zahlFeld = v => v == null ? "" : String(v);
const txt = v => (v || "").trim() || null;

function einheitSheet(u) {
  sheet(`${u.name} bearbeiten`, `<form class="form">
    <div class="sec">Mieter</div>${inp("mieter", "Vertragspartei", u.mieter, "text", "w")}${inp("telefon", "Telefon", u.telefon, "tel")}${inp("email", "E-Mail", u.email, "email")}
    <div class="sec">Vertrag</div>${inp("mietbeginn", "Mietbeginn", u.mietbeginn)}${inp("m2", "Fläche in m²", zahlFeld(u.m2), "number")}${inp("km", "Kaltmiete €", zahlFeld(u.km), "number")}${inp("vz", "Vorauszahlung BK/HK €", zahlFeld(u.vz), "number")}${inp("vzNeu", "Neue Vorauszahlung €", zahlFeld(u.vzNeu), "number")}${inp("garage", "Garage/Stellplatz €", zahlFeld(u.garage), "number")}${inp("kaution", "Kaution lt. Vertrag €", zahlFeld(u.kaution), "number")}
    <div class="sec">Zahlung</div>${inp("zahler", "Zahler", u.zahler)}${inp("jobcenter", "Jobcenter", u.jobcenter)}
    <div class="sec">Status</div><label>Status<select name="status">${[["aktiv", "Aktiv"], ["gekuendigt", "Gekündigt"], ["leer", "Leerstand"]].map(([k, l]) => `<option value="${k}" ${u.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>${inp("statusText", "Hinweis zum Status", u.statusText, "text", "w")}
    <label class="w">Notizen<textarea name="hinweise">${esc(u.hinweise)}</textarea></label>
    <div class="hint">Geänderte Mieten trägt Claude beim nächsten „Eingang abarbeiten“ in die Master-Excel ein – bitte in den Notizen vermerken, ab wann sie gelten.</div>
  </form>`, FOOT, () => {
    const v = formular(), n = {};
    ["mieter", "telefon", "email", "mietbeginn", "zahler", "jobcenter", "status", "statusText", "hinweise"].forEach(k => n[k] = txt(v[k]));
    for (const k of ["m2", "km", "vz", "vzNeu", "garage", "kaution"]) { n[k] = zahl(v[k]); if (n[k] != null && isNaN(n[k])) { toast("Bitte eine gültige Zahl eintragen."); return false; } }
    n.status = n.status || "aktiv";
    n.gesamt = Math.round(((n.km || 0) + (n.vz || 0) + (n.garage || 0)) * 100) / 100;
    aendere("einheiten", u.id, n);
  });
}
function fallSheet(f) {
  sheet("Rechtsfall bearbeiten", `<form class="form">
    <label>Status<select name="status">${Object.entries(FS).map(([k, [l]]) => `<option value="${k}" ${f.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    ${inp("frist", "Frist", f.frist, "date")}${inp("anwalt", "Anwalt / Kanzlei", f.anwalt)}${inp("aktenzeichen", "Aktenzeichen", f.aktenzeichen)}${inp("forderung", "Forderung €", zahlFeld(f.forderung), "number")}${inp("titel", "Titel", f.titel)}
    ${inp("naechsterSchritt", "Nächster Schritt", f.naechsterSchritt, "text", "w")}
    <label class="w">Forderung im Detail<textarea name="forderungText">${esc(f.forderungText)}</textarea></label>
  </form>`, FOOT, () => {
    const v = formular(), fo = zahl(v.forderung);
    if (fo != null && isNaN(fo)) { toast("Bitte eine gültige Zahl eintragen."); return false; }
    aendere("faelle", f.id, { status: v.status, frist: v.frist || null, anwalt: txt(v.anwalt), aktenzeichen: txt(v.aktenzeichen), forderung: fo, titel: txt(v.titel) || f.titel, naechsterSchritt: txt(v.naechsterSchritt), forderungText: txt(v.forderungText) });
  });
}
function chronikSheet(f) {
  sheet("Eintrag im Verlauf", `<form class="form">${inp("datum", "Datum", heute(), "date")}<label class="w">Was ist passiert?<textarea name="text"></textarea></label></form>`, FOOT, () => {
    const v = formular(); if (!v.text.trim()) { toast("Bitte eintragen, was passiert ist."); return false; }
    aendere("faelle", f.id, { chronik: (f.chronik || []).concat([{ datum: v.datum || heute(), text: v.text.trim() }]) }, "Eintrag gespeichert");
  });
}
function aufgabeSheet(a, einheitVor) {
  const neu = !a; a = a || { titel: "", datum: "", einheit: einheitVor || null, kategorie: "Frist", notiz: "", status: "offen" };
  const nurLesen = !darf();
  if (nurLesen) {
    const u = a.einheit && unit(a.einheit);
    sheet(a.titel, `<div class="kv"><div><span>Fällig</span><b>${a.datum ? fmtD(a.datum) : "ohne Datum"}</b></div><div><span>Bereich</span><b>${u ? esc(u.name) : "Ganzes Haus"}</b></div><div><span>Art</span><b>${esc(a.kategorie || "–")}</b></div><div><span>Status</span><b>${a.status === "erledigt" ? "erledigt" : "offen"}</b></div></div>${a.notiz ? `<div class="notes" style="margin-top:18px">${esc(a.notiz)}</div>` : ""}`, "");
    return;
  }
  sheet(neu ? "Neue Frist" : "Frist bearbeiten", `<form class="form"><label class="w">Was ist zu tun?<input name="titel" type="text" value="${esc(a.titel)}"></label>${inp("datum", "Fällig am", a.datum, "date")}
    <label>Bereich<select name="einheit"><option value="">Ganzes Haus</option>${einheiten().map(u => `<option value="${esc(u.id)}" ${u.id === a.einheit ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
    <label>Art<select name="kategorie">${(KAT.includes(a.kategorie) ? KAT : [a.kategorie].concat(KAT)).filter(Boolean).map(k => `<option ${k === a.kategorie ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
    <label class="w">Notiz<textarea name="notiz">${esc(a.notiz)}</textarea></label></form>`,
    (neu ? "" : `<button class="btn left danger-btn" data-del>Löschen</button>`) + FOOT, () => {
      const v = formular(); if (!v.titel.trim()) { toast("Bitte eintragen, was zu tun ist."); return false; }
      const daten = { titel: v.titel.trim(), datum: v.datum || null, einheit: v.einheit || null, kategorie: v.kategorie, notiz: txt(v.notiz) };
      if (neu) { const id = neueId("a"); setze("aufgaben", id, Object.assign({ status: "offen", erledigtAm: null, erstellt: jetzt(), quelle: "App" }, daten)); toast("Frist angelegt", () => setze("aufgaben", id, Object.assign({}, eintrag("aufgaben", id), { geloescht: true }))); }
      else aendere("aufgaben", a.id, daten);
    });
  const del = $("#sh-f [data-del]");
  if (del) del.onclick = () => { closeSheet(); aendere("aufgaben", a.id, { geloescht: true }, "Gelöscht"); };
}

/* ---------- Kurze Bestätigung ---------- */
let tt = null;
function toast(text, undo) {
  const T = $("#toast"); $("#toast-t").textContent = text;
  const u = $("#toast-u"); u.hidden = !undo; u.onclick = () => { undo(); T.classList.remove("show"); setTimeout(() => toast("Rückgängig gemacht"), 50); };
  T.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => T.classList.remove("show"), undo ? 6000 : 2600);
}

/* ---------- Start ---------- */
function loginSeite(fehler) {
  $("#app").hidden = true; $("#bottom").hidden = true; $("#login").hidden = false;
  $("#login").innerHTML = `<div class="card"><img class="logo" src="icons/icon-192.png" alt=""><h1>Dahlstraße 48</h1><p>Hausverwaltung für Kisor und Ilyas.<br>Melde dich mit deinem Google-Konto an.</p>
    <button class="btn primary" id="go">Mit Google anmelden</button>${fehler ? `<div class="err">${esc(fehler)}</div>` : ""}</div>`;
  $("#go").onclick = () => anmelden(true);
  Auth.laden().catch(() => {}); // früh laden, damit das Anmeldefenster direkt beim Klick aufgeht (sonst blockt der Browser es)
}
async function anmelden(wahl) {
  try { await Auth.anmelden(wahl); }
  catch (e) { if (!S.daten) loginSeite(e.message); else toast(e.message); return; }
  if (!S.daten) { $("#login").innerHTML = `<div class="card">${laedt()}<p>Daten werden aus Google Drive geladen …</p></div>`; }
  await abgleich();
  if (!S.daten) { loginSeite(S.fehler || "Die Daten konnten nicht geladen werden."); return; }
  starteApp();
}
let gestartet = false;
function starteApp() {
  $("#login").hidden = true; $("#app").hidden = false; $("#bottom").hidden = false;
  if (!gestartet) { gestartet = true; rahmen(); }
  fuss(); route();
}
window.addEventListener("online", () => abgleich());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.daten) abgleich(); });
setInterval(() => { if (document.visibilityState === "visible" && S.daten && !S.dirty) abgleich(); }, 120000);
window.addEventListener("beforeunload", e => { if (S.dirty && S.status === "busy") { e.preventDefault(); e.returnValue = ""; } });

if (TEST) { Auth.token = { t: "test", bis: Date.now() + 864e5, mail: "test" }; }
else Auth.laden().catch(() => {});
if (S.daten) { starteApp(); abgleich(); }
else if (TEST || Auth.gueltig()) { $("#login").hidden = false; $("#login").innerHTML = `<div class="card">${laedt()}<p>Daten werden geladen …</p></div>`; abgleich().then(() => S.daten ? starteApp() : loginSeite(S.fehler)); }
else loginSeite();
window.D48 = { S, abgleich, merge }; // für Tests
})();
