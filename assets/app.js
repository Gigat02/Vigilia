"use strict";

let DATI = null; // caricato da assets/cacce.json
const COLORI = { tommasi: "#d9483a", busdon: "#3a9a63", rautnik: "#d69a26" };
const $ = (sel) => document.querySelector(sel);

/* ---------------- stato salvato sul telefono ---------------- */
const chiaveStato = (id) => `vigilia2026:${id}`;
function leggiStato(id) {
  try { return JSON.parse(localStorage.getItem(chiaveStato(id))) || { cifre: [], errori: 0, attesaFino: 0 }; }
  catch { return { cifre: [], errori: 0, attesaFino: 0 }; }
}
function salvaStato(id, s) { localStorage.setItem(chiaveStato(id), JSON.stringify(s)); }

/* ---------------- decifratura (AES-GCM, chiave dai numeri trovati) ---------------- */
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function apri(id, passo, cifre) {
  const blob = DATI.famiglie[id].passi[passo];
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(`vigilia:${id}:${cifre.join("")}`), "PBKDF2", false, ["deriveKey"]);
  const chiave = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: b64(blob.s), iterations: DATI.iter, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try {
    const chiaro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(blob.iv) }, chiave, b64(blob.c));
    return JSON.parse(new TextDecoder().decode(chiaro));
  } catch { return null; } // numero sbagliato
}

/* ---------------- navigazione ---------------- */
function instrada() {
  if (!DATI) return;
  const m = location.hash.match(/^#\/(\w+)/);
  const id = m && DATI.famiglie[m[1]] ? m[1] : null;
  $("#home").hidden = !!id;
  $("#caccia").hidden = !id;
  if (id) { window.scrollTo(0, 0); avviaCaccia(id); }
  else aggiornaCartellini();
}
window.addEventListener("hashchange", instrada);

function aggiornaCartellini() {
  for (const el of document.querySelectorAll("[data-stato]")) {
    const n = leggiStato(el.dataset.stato).cifre.length;
    el.textContent = n === 4 ? "🎁 Regalo trovato!" : n > 0 ? `${n} numeri su 4` : "";
  }
}

/* ---------------- caccia al tesoro ---------------- */
let corrente = null;
let timerAttesa = null;

async function avviaCaccia(id) {
  corrente = id;
  document.documentElement.style.setProperty("--colore", COLORI[id]);
  $("#nome-famiglia").textContent = DATI.famiglie[id].nome;
  await mostraPasso(false);
}

async function mostraPasso(animato) {
  const id = corrente;
  const s = leggiStato(id);
  const k = s.cifre.length;
  disegnaPalline(k);

  const dato = await apri(id, k, s.cifre);
  if (id !== corrente) return;
  if (!dato) { salvaStato(id, { cifre: [], errori: 0, attesaFino: 0 }); return mostraPasso(false); }

  const scheda = $("#scheda");
  scheda.classList.toggle("premio", dato.tipo === "regalo");
  if (dato.tipo === "regalo") {
    $("#passo").textContent = "Missione compiuta";
    $("#testo").innerHTML = "";
    const emoji = Object.assign(document.createElement("span"), { className: "emoji", textContent: "🎁" });
    const rima = document.createElement("div");
    rima.append(...versi(dato.rima));
    const posto = Object.assign(document.createElement("strong"), { className: "posto", textContent: dato.posto });
    $("#testo").append(emoji, rima, posto);
    $("#tastierino").hidden = true;
    if (animato) festa();
  } else {
    $("#passo").textContent = `Indovinello ${dato.n} di 4`;
    $("#testo").replaceChildren(...versi(dato.testo));
    $("#tastierino").hidden = false;
    disegnaTasti();
    controllaAttesa();
  }
  if (animato) { scheda.classList.remove("entra"); void scheda.offsetWidth; scheda.classList.add("entra"); }
}

function versi(testo) {
  return testo.split("\n").map((riga) => Object.assign(document.createElement("span"), { className: "verso", textContent: riga }));
}

function disegnaPalline(k) {
  const ol = $("#palline");
  ol.innerHTML = "";
  for (let i = 0; i < 5; i++) {
    const li = document.createElement("li");
    li.textContent = i < 4 ? (i < k ? leggiStato(corrente).cifre[i] : "?") : "🎁";
    if (i < k || (i === 4 && k === 4)) li.classList.add("fatta");
    else if (i === k) li.classList.add("ora");
    if (i === 4) li.classList.add("regalo");
    ol.append(li);
  }
}

function disegnaTasti() {
  const box = $("#tasti");
  if (box.children.length) return;
  for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = d;
    b.setAttribute("aria-label", `Numero ${d}`);
    b.addEventListener("click", () => prova(d));
    box.append(b);
  }
}

function bloccaTasti(si) { for (const b of $("#tasti").children) b.disabled = si; }
function messaggio(testo, tipo) { const m = $("#messaggio"); m.textContent = testo; m.className = `messaggio ${tipo || ""}`; }

async function prova(d) {
  const id = corrente;
  const s = leggiStato(id);
  if (Date.now() < s.attesaFino) return;
  bloccaTasti(true);
  const dato = await apri(id, s.cifre.length + 1, [...s.cifre, d]);
  if (dato) {
    s.cifre.push(d);
    s.errori = 0;
    salvaStato(id, s);
    messaggio(s.cifre.length === 4 ? "" : `Giusto! Il ${d} era quello buono.`, "si");
    bloccaTasti(false);
    await mostraPasso(true);
  } else {
    s.errori++;
    s.attesaFino = Date.now() + Math.min(10 * s.errori, 60) * 1000; // niente tentativi a raffica
    salvaStato(id, s);
    const t = $("#tasti");
    t.classList.remove("trema"); void t.offsetWidth; t.classList.add("trema");
    controllaAttesa();
  }
}

function controllaAttesa() {
  clearInterval(timerAttesa);
  const passa = () => {
    const resto = Math.ceil((leggiStato(corrente).attesaFino - Date.now()) / 1000);
    if (resto > 0) {
      bloccaTasti(true);
      messaggio(`Numero sbagliato! Gli elfi vi fanno aspettare ${resto} s…`, "no");
    } else {
      clearInterval(timerAttesa);
      bloccaTasti(false);
      if ($("#messaggio").classList.contains("no")) messaggio("Riprovate: cercate bene il biglietto!", "");
    }
  };
  passa();
  timerAttesa = setInterval(passa, 500);
}

$("#ricomincia").addEventListener("click", () => {
  if (!confirm("Ricominciare da capo la caccia di questa famiglia su questo telefono?")) return;
  salvaStato(corrente, { cifre: [], errori: 0, attesaFino: 0 });
  messaggio("");
  mostraPasso(true);
});

/* ---------------- festa finale ---------------- */
function festa() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const simboli = ["⭐", "❄", "🎁", "✨", "🎄"];
  for (let i = 0; i < 40; i++) {
    const e = document.createElement("span");
    e.textContent = simboli[i % simboli.length];
    Object.assign(e.style, {
      position: "fixed", left: `${Math.random() * 100}vw`, top: "-40px", fontSize: `${16 + Math.random() * 22}px`,
      zIndex: 10, pointerEvents: "none", transition: `transform ${2 + Math.random() * 2}s cubic-bezier(.2,.6,.4,1), opacity 1s 2.5s`,
    });
    document.body.append(e);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      e.style.transform = `translate(${(Math.random() - .5) * 120}px, ${window.innerHeight + 80}px) rotate(${Math.random() * 720}deg)`;
      e.style.opacity = "0";
    }));
    setTimeout(() => e.remove(), 4500);
  }
  navigator.vibrate?.([80, 60, 160]);
}

/* ---------------- QR e condivisione ---------------- */
const url = location.origin + location.pathname.replace(/index\.html$/, "");
$("#link").textContent = url;
$("#apri-qr").addEventListener("click", () => $("#qr").showModal());
$("#chiudi-qr").addEventListener("click", () => $("#qr").close());
$("#qr").addEventListener("click", (e) => { if (e.target === $("#qr")) $("#qr").close(); });
const copia = $("#copia");
if (navigator.share) copia.textContent = "Invia link";
copia.addEventListener("click", async () => {
  if (navigator.share) { try { await navigator.share({ title: "Il pasticcio di Babbo Natale", url }); } catch {} return; }
  try { await navigator.clipboard.writeText(url); copia.textContent = "Copiato!"; }
  catch { copia.textContent = "Copia non riuscita"; }
  setTimeout(() => (copia.textContent = "Copia link"), 1800);
});

/* ---------------- neve ---------------- */
(function neve() {
  const c = $("#neve");
  const ctx = c.getContext("2d");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let fiocchi = [];
  const dimensiona = () => {
    const r = window.devicePixelRatio || 1;
    c.width = innerWidth * r; c.height = innerHeight * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    const n = Math.round(Math.min(110, innerWidth / 8));
    fiocchi = Array.from({ length: n }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: 1 + Math.random() * 2.6, v: .3 + Math.random() * .9, o: Math.random() * Math.PI * 2,
    }));
  };
  dimensiona();
  addEventListener("resize", dimensiona);
  (function frame(t) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = "rgba(255,255,255,.85)";
    for (const f of fiocchi) {
      f.y += f.v;
      f.x += Math.sin(t / 1600 + f.o) * .35;
      if (f.y > innerHeight + 5) { f.y = -5; f.x = Math.random() * innerWidth; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(frame);
  })(0);
})();

// cache: "no-cache" → il browser chiede sempre al server se gli indizi sono cambiati
fetch("assets/cacce.json", { cache: "no-cache" })
  .then((r) => r.json())
  .then((d) => { DATI = d; instrada(); })
  .catch(() => { document.querySelector(".regole").textContent = "Connessione assente: ricaricate la pagina."; });
