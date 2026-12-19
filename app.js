const el = id => document.getElementById(id);
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bin = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const courbe = { name: 'ECDH', namedCurve: 'P-256' };
const publique = x => crypto.subtle.importKey('raw', x, courbe, false, []);
const cleAES = (pub, priv, usage) => crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, [usage]);
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const fm = m => m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m';
const cardinal = a => ['N','NE','E','SE','S','SO','O','NO'][Math.round(a / 45) % 8];
const modeVit = k => k < 1 ? '🛑' : k < 7 ? '🚶' : k < 20 ? '🚲' : '🏍️';
const fmtT = ms => { const n = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
function relevement(a, b) {
  const dl = rad(b[1] - a[1]), y = Math.sin(dl) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
function destination(lat, lng, cap, dist) {
  const d = dist / 6371000, br = rad(cap), la = rad(lat), lo = rad(lng);
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
  const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [deg(la2), deg(lo2)];
}
const couleur = id => 'hsl(' + ([...id].reduce((a, c) => a + c.charCodeAt(0), 0) * 47 % 360) + ' 70% 40%)';
function icone(nom, c, cap) {
  const d = document.createElement('div');
  d.className = 'pin'; d.style.background = c; d.textContent = (String(nom)[0] || '?').toUpperCase();
  d.style.setProperty('--cap', (cap != null ? cap : 0) + 'deg');
  return L.divIcon({ className: '', html: d, iconSize: [30, 30], iconAnchor: [15, 15] });
}
const btn = (txt, fn, rouge) => { const b = document.createElement('button'); b.className = 'act' + (rouge ? ' rouge' : ''); b.textContent = txt; b.onclick = fn; return b; };
const estAdmin = () => document.body.classList.contains('admin');
const REG_DEF = { prec: 50, derive: 10, sens: 0.8, conf: 2, iMouv: 3, iArret: 6, kq: 4, lisse: true, saut: 60 };
const REG = Object.assign({}, REG_DEF);
function recalcReg() {
  Object.assign(REG, REG_DEF, estAdmin() ? (window.regL || {}) : Object.assign({}, window.regG || {}, window.regI || {}));
}

const journal = [];
function journaliser(txt) {
  journal.push({ t: Date.now(), txt });
  if (journal.length > 500) journal.shift();
  try { localStorage.setItem('journal', JSON.stringify(journal)); } catch (e) {}
}
try { journal.push(...JSON.parse(localStorage.getItem('journal') || '[]')); } catch (e) {}

function compresserImage(file, cb) {
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(320 / img.width, 320 / img.height, 1);
      const w = Math.round(img.width * ratio), h = Math.round(img.height * ratio);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      cb(cv.toDataURL('image/jpeg', 0.45).split(',')[1]);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}
const PHOTO_TTL = 3600 * 1000;
function sauverPhoto(cle, dataUrl, meta) {
  try {
    const arr = JSON.parse(localStorage.getItem('photos') || '{}');
    arr[cle] = { dataUrl, meta, t: Date.now() };
    const now = Date.now();
    Object.keys(arr).forEach(k => { if (now - arr[k].t > PHOTO_TTL) delete arr[k]; });
    localStorage.setItem('photos', JSON.stringify(arr));
  } catch (e) { toast('⚠️ Photo non sauvegardée (stockage plein)'); }
}
function chargerPhotos() {
  try {
    const arr = JSON.parse(localStorage.getItem('photos') || '{}'), now = Date.now(), out = {};
    Object.keys(arr).forEach(k => { if (now - arr[k].t < PHOTO_TTL) out[k] = arr[k]; });
    return out;
  } catch (e) { return {}; }
}

let ac;
function toast(msg, rouge) {
  journaliser(msg);
  const d = document.createElement('div');
  d.className = 'toast' + (rouge ? ' r' : ''); d.textContent = msg;
  el('toasts').appendChild(d); setTimeout(() => d.remove(), 8000);
  if (!window.silence) navigator.vibrate?.(rouge ? [400, 150, 400] : [150]);
  try {
    if (window.silence) throw 0;
    ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination); g.gain.value = .1; o.frequency.value = rouge ? 880 : 520;
    o.start(); o.stop(ac.currentTime + .25);
  } catch (e) {}
  try { if (document.hidden && Notification.permission === 'granted') new Notification(msg); } catch (e) {}
}

// ═══ CARTE (moteur SVG : les traces ne disparaissent pas) ═══
const carte = L.map('carte', {
  preferCanvas: false, zoomAnimation: true, fadeAnimation: true, markerZoomAnimation: true,
  inertia: true, inertiaDeceleration: 2000, wheelPxPerZoomLevel: 120, zoomSnap: 0.5, zoomDelta: 0.5, tap: true
}).setView([6.37, 2.39], 12);
const plan = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(carte);
const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri' });

// ═══ MA POSITION : rejet > 50 m, anti-saut, anti-dérive ═══
const TRACE = { color: '#2563eb', weight: 2, opacity: 0.7, dashArray: '2 6' };
let maPos, monPoint, monCercle, monTrace, veille;
let saved = [];
try { saved = JSON.parse(localStorage.getItem('mespas') || '[]'); } catch (e) { saved = []; }
let anciens = saved.length ? L.polyline(saved, TRACE).addTo(carte) : null;

function suivreMoi() {
  if (veille !== undefined) return;
  veille = navigator.geolocation.watchPosition(p => {
    window.gpsTs = Date.now();
    const nv = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, vit: p.coords.speed, cap: p.coords.heading, alt: p.coords.altitude };
    const pr = window.dernierOK;
    if (nv.acc > REG.prec) { if (maPos) maPos.acc = nv.acc; return; }
    if (pr) {
      const d = carte.distance([pr.lat, pr.lng], [nv.lat, nv.lng]);
      const dt = Math.max(1, (p.timestamp - pr.ts) / 1000);
      const bouge = (nv.vit != null && nv.vit >= 1) || d / dt >= 1;
      window.cptMouv = bouge ? (window.cptMouv || 0) + 1 : 0;
      window.mouvConfirme = window.cptMouv >= REG.conf;
      if (d / dt > REG.saut || (!window.mouvConfirme && d < Math.max(REG.derive, nv.acc * REG.sens))) { if (maPos) maPos.acc = nv.acc; return; }
    }
    window.dernierOK = { lat: nv.lat, lng: nv.lng, ts: p.timestamp };
    if (nv.vit == null && pr) {
      const dtv = (p.timestamp - pr.ts) / 1000;
      if (dtv > 0 && dtv < 30) nv.vit = carte.distance([pr.lat, pr.lng], [nv.lat, nv.lng]) / dtv;
    }
    if (nv.vit != null) { nv.vit = window.vitL == null ? nv.vit : 0.6 * window.vitL + 0.4 * nv.vit; window.vitL = nv.vit; }
    maPos = nv;
    try { localStorage.setItem('dernierePos', JSON.stringify({ lat: maPos.lat, lng: maPos.lng, t: Date.now() })); } catch (e) {}
    const ll = [maPos.lat, maPos.lng];
    if (!monPoint) {
      monPoint = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(carte).bindTooltip('Moi', { permanent: true });
      monCercle = L.circle(ll, { radius: maPos.acc, weight: 1 }).addTo(carte);
      carte.setView(ll, 17);
    } else { monPoint.setLatLng(ll); monCercle.setLatLng(ll).setRadius(maPos.acc); }
    const lt = monTrace && monTrace.getLatLngs().slice(-1)[0];
    if (!lt || carte.distance(lt, ll) > 12) {
      monTrace = monTrace || L.polyline([], TRACE).addTo(carte);
      monTrace.addLatLng(ll);
    }
  }, () => el('etat').textContent = 'Active le GPS et autorise la position.',
  { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
}
setInterval(() => {
  try {
    const cur = monTrace ? monTrace.getLatLngs().map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6)]) : [];
    localStorage.setItem('mespas', JSON.stringify(cur.length > 1 ? saved.concat([cur]) : saved));
  } catch (e) {}
}, 10000);

// ═══ DÉMARRAGE ═══
(async () => {
  const cfg = await (await fetch('config.json', { cache: 'no-store' })).json();
  window.cfgG = cfg;
  const mq = mqtt.connect('wss://broker.hivemq.com:8884/mqtt', { keepalive: 20, reconnectPeriod: 2000 });
  window.mqG = mq;
  securiser(cfg, mq);
  try { await membre(cfg, mq); } catch (e) { console.error('membre', e); }
  admin(cfg, mq);
  outils(cfg, mq);
  reglagesUI(cfg, mq);
  affichages();
})();

// ═══ ORDRES ADMIN SIGNÉS (ECDSA) ═══
function securiser(cfg, mq) {
  const P = 'suivi-groupe/' + cfg.g + '/';
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, HASH = { name: 'ECDSA', hash: 'SHA-256' };
  const LISTE = ['alerte', 'msg', 'rassemblement', 'chrono', 'vocal', 'rdv', 'admin', 'role', 'retirer', 'points', 'parcours', 'reglages'];
  const signe = s => LISTE.includes(s) || s.startsWith('priv/') || s.startsWith('photoAdmin/') || s.startsWith('reglages/');
  const retenu = s => ['rassemblement', 'chrono', 'rdv', 'role', 'points', 'parcours', 'admin'].includes(s) || s.startsWith('reglages');
  const enc = new TextEncoder();
  const vk = cfg.spub ? crypto.subtle.importKey('raw', bin(cfg.spub), ALG, false, ['verify']) : null;
  const pub0 = mq.publish.bind(mq), on0 = mq.on.bind(mq);
  mq.publish = (topic, msg, opts, cb) => {
    const s = topic.startsWith(P) ? topic.slice(P.length) : '';
    if (!s || !signe(s) || !cfg.spub) return pub0(topic, msg, opts, cb);
    (async () => {
      if (!window.sigPriv) return toast('❌ Ordre non signé, reconnecte-toi en admin', true);
      const t = Date.now(), m = String(msg);
      const sig = b64(new Uint8Array(await crypto.subtle.sign(HASH, window.sigPriv, enc.encode(s + '|' + t + '|' + m))));
      pub0(topic, JSON.stringify({ m, t, s: sig }), opts, cb);
    })().catch(() => toast('❌ Signature impossible', true));
  };
  mq.on = (ev, fn) => ev !== 'message' ? on0(ev, fn) : on0(ev, async (topic, payload, ...r) => {
    const s = topic.startsWith(P) ? topic.slice(P.length) : '';
    if (!s || !signe(s) || !vk) return fn(topic, payload, ...r);
    try {
      const raw = payload.toString();
      if (!raw) return fn(topic, payload, ...r);
      const e = JSON.parse(raw);
      if (typeof e.m !== 'string' || typeof e.t !== 'number') return;
      if (!retenu(s) && Math.abs(Date.now() - e.t) > 1800000) { toast('⚠️ Message ignoré : heure du téléphone décalée de ' + Math.round((Date.now() - e.t) / 60000) + ' min', true); return; }
      if (!(await crypto.subtle.verify(HASH, await vk, bin(e.s), enc.encode(s + '|' + e.t + '|' + e.m)))) { toast('⚠️ Message ignoré : signature invalide (admin pas reconnecté ou ancienne version)', true); return; }
      return fn(topic, { toString: () => e.m }, ...r);
    } catch (x) {}
  });
}

// ═══ MEMBRE ═══
async function membre(cfg, mq) {
  const eph = await crypto.subtle.generateKey(courbe, false, ['deriveKey']);
  const ephPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const k = await cleAES(await publique(bin(cfg.pub)), eph.privateKey, 'encrypt');
  let moi; try { moi = localStorage.getItem('moi'); el('nom').value = localStorage.getItem('nom') || ''; } catch (e) {}
  moi = moi || b64(crypto.getRandomValues(new Uint8Array(12)));
  try { localStorage.setItem('moi', moi); } catch (e) {}
  const G = 'suivi-groupe/' + cfg.g + '/', sujet = G + moi;
  window.MC = { k, ephPub, moi, sujet };
  let actif = false, pausee = false, minuteur, tp, ecran, sos, bat = null;
  try { navigator.getBattery().then(b => { bat = Math.round(b.level * 100); b.onlevelchange = () => bat = Math.round(b.level * 100); }); } catch (e) {}
  const garder = async () => { try { ecran = await navigator.wakeLock.request('screen'); } catch (e) {} };
  document.addEventListener('visibilitychange', () => { if (actif && !document.hidden) garder(); });

  const abo = () => ['msg', 'priv/' + moi, 'alerte', 'vocal', 'chrono', 'rassemblement', 'rdv', 'admin', 'retirer', 'reglages', 'reglages/' + moi, 'photoAdmin/' + cfg.g].forEach(t => mq.subscribe(G + t));
  mq.on('connect', abo); if (mq.connected) abo();

  const dest = window.destM = {}, mk = {};
  const poser = (cle, pos, nom, coul) => {
    if (mk[cle]) { mk[cle].remove(); mk[cle] = null; }
    dest[cle] = pos || null; if (!pos) return;
    mk[cle] = L.circleMarker([pos.lat, pos.lng], { radius: 12, color: '#fff', weight: 3, fillColor: coul, fillOpacity: 1 }).addTo(carte).bindTooltip(nom, { permanent: true });
  };
  let chronoEl = null, chronoI = null, dernM = null;
  mq.on('message', (suj, m) => {
    if (estAdmin() || !suj.startsWith(G)) return;
    const s = suj.slice(G.length), txt = m.toString();
    if (s === 'reglages' || s === 'reglages/' + moi) {
      try { const r = txt ? JSON.parse(txt) : {}; if (s === 'reglages') window.regG = r; else window.regI = r; recalcReg(); if (txt) toast('⚙️ Réglages mis à jour par l’admin'); } catch (e) {}
      return;
    }
    if (s === 'retirer') { if (txt === moi && actif) { toast('🚫 Retiré par l’admin', true); el('stop').click(); } return; }
    if (s === 'alerte') {
      el('alerteTxt').textContent = txt || 'Ordre reçu'; el('alerteBox').hidden = false;
      navigator.vibrate?.([800, 200, 800, 200, 800]);
      try {
        const ctx = ac || new AudioContext();
        for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(ctx.destination); g.gain.value = .15; o.frequency.value = 1400; o.start(ctx.currentTime + i * 0.4); o.stop(ctx.currentTime + i * 0.4 + 0.3); }
      } catch (e) {}
      return;
    }
    if (s === 'msg' || s === 'priv/' + moi) {
      if (!txt) return;
      const d = document.createElement('div'); d.className = 'toast'; d.textContent = (s === 'msg' ? '✉️ ' : '🔒 ') + txt;
      el('toasts').appendChild(d); setTimeout(() => d.remove(), 10000);
      navigator.vibrate?.([300, 100, 300, 100, 300]); return;
    }
    if (s === 'vocal') {
      try { const a = new Audio('data:audio/webm;base64,' + JSON.parse(txt).b64); a.play().catch(() => toast('🎙️ Vocal reçu (touche pour jouer)')); toast('🎙️ Message vocal de l’admin'); } catch (e) {}
      return;
    }
    if (s === 'chrono') {
      clearInterval(chronoI); if (chronoEl) { chronoEl.remove(); chronoEl = null; }
      if (!txt) return;
      try {
        const t0 = JSON.parse(txt).t;
        chronoEl = document.createElement('div'); chronoEl.className = 'chrono'; document.body.appendChild(chronoEl);
        const maj = () => { chronoEl.textContent = '⏱️ ' + fmtT(Date.now() - t0); };
        maj(); chronoI = setInterval(maj, 1000);
      } catch (e) {}
      return;
    }
    if (s === 'photoAdmin/' + cfg.g) {
      try { el('photoModalImg').src = 'data:image/jpeg;base64,' + JSON.parse(txt).img; el('photoModalTxt').textContent = '📸 Photo de l’admin'; el('photoModal').hidden = false; toast('📸 Photo reçue de l’admin'); } catch (e) {}
      return;
    }
    if (s === 'rassemblement' || s === 'rdv' || s === 'admin') {
      let r = null;
      try { if (txt) r = JSON.parse(txt); } catch (e) { return; }
      if (r && typeof r.lat !== 'number') return;
      if (s === 'rassemblement') { poser('rass', r, 'Rassemblement', '#dc2626'); if (r) toast('📍 Point de rassemblement' + (maPos ? ' : ' + fm(carte.distance([maPos.lat, maPos.lng], [r.lat, r.lng])) : '')); }
      else if (s === 'rdv') { poser('rdv', r, 'RDV', '#f59e0b'); if (r) toast('📍 RDV placé par l’admin'); }
      else poser('admin', r, 'Admin', '#7c3aed');
    }
  });
  el('alerteOk').onclick = () => { el('alerteBox').hidden = true; };
  el('photoModalClose').onclick = () => el('photoModal').hidden = true;

  const montrer = v => {
    el('go').hidden = el('nom').hidden = el('tel').hidden = v;
    ['stop', 'sos', 'pause', 'recaler', 'photoBtn', 'danger', 'gpsQualite', 'silence', 'itinM'].forEach(i => el(i).hidden = !v);
    el('demande').hidden = v;
  };
  montrer(false);

  // ---- Envoi : précision ≤ 50 m puis filtre de Kalman ----
  async function envoyer() {
    if (!actif) return;
    if (pausee) { el('etat').textContent = '⏸ En pause.'; return; }
    if (!maPos || !mq.connected) {
      if (maPos) {
        try {
          const iv0 = crypto.getRandomValues(new Uint8Array(12));
          const c0 = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv0 }, k, new TextEncoder().encode(JSON.stringify({ ...maPos, nom: el('nom').value.trim(), t: Date.now(), sos, bat }))));
          const q = JSON.parse(localStorage.getItem('q_' + cfg.g) || '[]');
          q.push([sujet, b64(new Uint8Array([...ephPub, ...iv0, ...c0]))]);
          localStorage.setItem('q_' + cfg.g, JSON.stringify(q.slice(-100)));
        } catch (e) {}
      }
      return;
    }
    if (maPos.acc > REG.prec) { el('etat').textContent = '🔍 Recherche GPS précis (±' + Math.round(maPos.acc) + ' m) — sors à l\'extérieur'; return; }
    const accM = Math.max(maPos.acc, 3), tNow = Date.now();
    let kf = window.kf;
    if (!kf || tNow - kf.t > 120000) {
      kf = window.kf = { lat: maPos.lat, lng: maPos.lng, v: accM * accM, t: tNow, ts: window.dernierOK && window.dernierOK.ts };
    } else {
      const q = window.mouvConfirme ? REG.kq : REG.kq * 0.075, dt = (tNow - kf.t) / 1000;
      kf.v += dt * q * q; kf.t = tNow;
      if (!window.dernierOK || kf.ts !== window.dernierOK.ts) {
        const K = kf.v / (kf.v + accM * accM);
        kf.lat += K * (maPos.lat - kf.lat); kf.lng += K * (maPos.lng - kf.lng);
        kf.v = (1 - K) * kf.v; kf.ts = window.dernierOK && window.dernierOK.ts;
      }
    }
    const lisse = !REG.lisse ? { lat: maPos.lat, lng: maPos.lng, acc: Math.max(3, maPos.acc), vit: maPos.vit, cap: maPos.cap, alt: maPos.alt } : { lat: kf.lat, lng: kf.lng, acc: Math.max(3, Math.min(maPos.acc, Math.sqrt(kf.v))), vit: maPos.vit, cap: maPos.cap, alt: maPos.alt };
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify({ ...lisse, nom: el('nom').value.trim(), t: Date.now(), sos, bat }))));
    if (!actif || pausee) return;
    mq.publish(sujet, b64(new Uint8Array([...ephPub, ...iv, ...c])), { retain: true });
    try {
      const q = JSON.parse(localStorage.getItem('q_' + cfg.g) || '[]');
      if (q.length) { q.forEach(([s2, pl]) => mq.publish(s2, pl, { retain: true })); localStorage.removeItem('q_' + cfg.g); }
    } catch (e) {}
    el('etat').textContent = '🟢 Partage actif · ±' + Math.round(maPos.acc) + ' m';
  }
  try { el('tel').value = localStorage.getItem('tel') || ''; } catch (e) {}
  el('recaler').onclick = () => {
    if (!actif) return toast('Active d\'abord le partage.');
    el('etat').textContent = '🎯 Recalage GPS...';
    navigator.geolocation.getCurrentPosition(p => {
      maPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, vit: p.coords.speed, cap: p.coords.heading, alt: p.coords.altitude };
      envoyer(); el('etat').textContent = '🎯 GPS recalé · ±' + Math.round(maPos.acc) + ' m';
    }, () => el('etat').textContent = '❌ Recalage impossible (GPS activé ?)', { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
  };
  let taps = 0, tapT;
  el('etat').onclick = () => {
    taps++; clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 800);
    if (taps >= 3) { taps = 0; sos = Date.now(); pausee = false; envoyer(); toast('🆘 SOS discret envoyé', true); }
  };
  el('go').onclick = () => {
    const nom = el('nom').value.trim();
    if (!nom) return alert('Écris ton nom.');
    try { localStorage.setItem('nom', nom); } catch (e) {}
    actif = true; montrer(true); el('etat').textContent = 'Recherche du GPS...';
    garder(); suivreMoi();
    const boucle = () => { if (!actif) return; envoyer(); minuteur = setTimeout(boucle, (window.mouvConfirme ? REG.iMouv : REG.iArret) * 1000); };
    boucle();
  };
  el('demande').onclick = () => {
    const nom = el('nom').value.trim();
    if (!nom) return alert('Écris ton nom.');
    mq.publish(G + 'dem', JSON.stringify({ nom, t: Date.now() }), { retain: false });
    toast('Demande envoyée à l\'admin');
  };
  el('pause').onclick = () => {
    if (pausee) { clearTimeout(tp); pausee = false; el('pause').textContent = 'Pause 15 min'; return; }
    pausee = true; mq.publish(sujet, '', { retain: true }); el('pause').textContent = 'Reprendre';
    el('etat').textContent = '⏸ En pause.';
    tp = setTimeout(() => { pausee = false; el('pause').textContent = 'Pause 15 min'; }, 900000);
  };
  el('sos').onclick = () => {
    sos = Date.now(); pausee = false; envoyer();
    const tel = (el('tel')?.value || '').trim();
    try { localStorage.setItem('tel', tel); } catch (e) {}
    if (tel && maPos) location.href = 'sms:' + encodeURIComponent(tel) + '?body=' + encodeURIComponent('SOS ' + (el('nom').value.trim() || '') + ' https://maps.google.com/?q=' + maPos.lat + ',' + maPos.lng);
    else alert('SOS envoyé. En danger, appelle aussi le 117.');
  };
  el('photoBtn').onclick = () => el('photoInput').click();
  el('photoInput').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (!mq.connected) { toast('Pas de connexion', true); return; }
    compresserImage(f, img => { mq.publish(G + 'photo/' + moi, JSON.stringify({ img, nom: el('nom').value.trim(), t: Date.now() }), { retain: false }); toast('📸 Photo envoyée'); });
    e.target.value = '';
  };
  el('danger').onclick = () => {
    sos = Date.now(); pausee = false; envoyer();
    el('danger').textContent = '✔ Envoyé'; setTimeout(() => el('danger').textContent = '🆘 Discret', 2000);
  };
  el('silence').onclick = () => { window.silence = !window.silence; el('silence').textContent = window.silence ? '🔔 Réactiver sons' : '🔇 Silence'; };
  el('gpsQualite').onclick = () => {
    if (!maPos) return toast('GPS pas encore trouvé.');
    const a = Math.round(maPos.acc);
    toast('📶 ±' + a + ' m · ' + (a <= 10 ? 'excellent' : a <= 20 ? 'bon' : a <= 40 ? 'moyen' : 'faible, sors à l’extérieur'));
  };
  el('dernierePos').onclick = () => {
    try {
      const d = JSON.parse(localStorage.getItem('dernierePos') || 'null');
      if (!d) return toast('Aucune position enregistrée.');
      if (dernM) dernM.remove();
      dernM = L.circleMarker([d.lat, d.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#7c3aed', fillOpacity: 1 }).addTo(carte).bindTooltip('Dernière pos');
      carte.setView([d.lat, d.lng], 17); toast('📍 Dernière position : ' + new Date(d.t).toLocaleTimeString());
    } catch (e) {}
  };
  el('itinM').onclick = () => {
    const o = [];
    if (dest.rdv) o.push({ nom: '📍 RDV', pos: dest.rdv });
    if (dest.rass) o.push({ nom: '🚩 Rassemblement', pos: dest.rass });
    if (dest.admin) o.push({ nom: '🛡️ Admin', pos: dest.admin });
    (window.ptsPartages || []).forEach(q => o.push({ nom: '📌 ' + q.n, pos: q }));
    if (!o.length) return toast('Aucune destination : l’admin n’a pas placé de RDV ni partagé sa position.');
    menuDest(o);
  };
  el('stop').onclick = () => {
    actif = false; pausee = false; clearTimeout(minuteur); clearTimeout(tp); ecran?.release();
    mq.publish(sujet, '', { retain: true });
    if (el('admin').hidden && veille !== undefined) { navigator.geolocation.clearWatch(veille); veille = undefined; maPos = null; }
    el('pause').textContent = 'Pause 15 min'; montrer(false); el('etat').textContent = 'Partage arrêté.';
  };
}

// ═══ ADMIN ═══
function admin(cfg, mq) {
  const gens = window.gensG = new Map(), groupe = 'suivi-groupe/' + cfg.g + '/';
  const trajet = L.polyline([], { color: '#2563eb', weight: 5 }).addTo(carte);
  let suivi = false, priv, choisi, guide = false, zone, dehors = false, proj = false, traces = true, prox = true;
  let rdv = null, attendreRdv = false, rejeu = null, lieux = [], rassemb = null, chronoStart = null, chronoTimer = null;
  let poly = null, attendrePoly = false, polyPts = [], connexions = [], attente = false;
  const LIMITE = 120;
  const RESERVE = ['msg', 'alerte', 'priv', 'rdv', 'admin', 'chrono', 'vocal', 'retirer', 'role', 'points', 'parcours', 'rassemblement', 'dem', 'photo', 'photoAdmin', 'mmsg', 'reglages'];
  window.getRdv = () => rdv; window.getRass = () => rassemb;
  window.tracesGardees = [];
  try { lieux = JSON.parse(localStorage.getItem('lieux') || '[]'); } catch (e) {}
  try { connexions = JSON.parse(localStorage.getItem('connexions') || '[]'); } catch (e) {}
  const sauver = () => { try { localStorage.setItem('lieux', JSON.stringify(lieux)); } catch (e) {} };
  function dessinerLieu(l) {
    const nom = document.createElement('span'); nom.textContent = l.nom;
    l.c = L.circle([l.lat, l.lng], { radius: l.r, color: '#0ea5e9', weight: 2, fillOpacity: .1 }).addTo(carte).bindTooltip(nom);
    l.c.on('click', () => { if (confirm('Supprimer ' + l.nom + ' ?')) { l.c.remove(); lieux = lieux.filter(z => z !== l); sauver(); } });
  }
  lieux.forEach(dessinerLieu);

  const abonner = () => ['+', 'dem', 'photo/+', 'mmsg/+'].forEach(t => mq.subscribe(groupe + t));
  mq.on('connect', () => { if (priv) abonner(); });

  el('roue').onclick = () => {
    if (priv) return;
    el('login').hidden = false; el('mdp').value = '';
    const f = () => { el('mdp').blur(); el('mdp').focus(); };
    requestAnimationFrame(f); setTimeout(f, 100); setTimeout(f, 300);
  };
  el('annul').onclick = () => { el('login').hidden = true; el('mdp').value = ''; };
  el('mdp').onkeydown = e => { if (e.key === 'Enter') el('ok').click(); };
  el('ok').onclick = async () => {
    const mdp = el('mdp').value; el('mdp').value = ''; el('login').hidden = true;
    if (!mdp) return;
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(mdp), 'PBKDF2', false, ['deriveKey']);
      const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bin(cfg.sel), iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const d = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(cfg.iv) }, k, bin(cfg.cle)));
      const x = bin(cfg.pub);
      priv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x: b64(x.slice(1, 33)), y: b64(x.slice(33)) }, courbe, false, ['deriveKey']);
      if (cfg.spub && cfg.scle) {
        const ds = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(cfg.siv) }, k, bin(cfg.scle)));
        const sx = bin(cfg.spub);
        window.sigPriv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: ds, x: b64(sx.slice(1, 33)), y: b64(sx.slice(33)) }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      }
    } catch (e) { return alert('Mot de passe incorrect.'); }
    el('admin').hidden = el('liste').hidden = false; el('menu').hidden = false;
    el('membre').hidden = true; document.body.classList.add('admin');
    try { Notification.requestPermission(); } catch (e) {}
    carte.invalidateSize(); suivreMoi(); abonner();
  };
  el('menu').onclick = () => {
    const r = document.body.classList.toggle('reduit');
    el('menu').textContent = r ? '▴ Contrôles' : '▾ Réduire';
    setTimeout(() => { carte.invalidateSize(); gens.forEach(x => x.trace.redraw()); if (monTrace) monTrace.redraw(); }, 300);
  };

  function glisser(x, to) {
    x.from = x.point.getLatLng(); x.to = L.latLng(to); x.t0 = performance.now();
    if (x.anim) return;
    x.anim = true;
    requestAnimationFrame(function f(now) {
      const kk = Math.min(1, (now - x.t0) / 1500);
      x.point.setLatLng([x.from.lat + (x.to.lat - x.from.lat) * kk, x.from.lng + (x.to.lng - x.from.lng) * kk]);
      if (kk < 1) requestAnimationFrame(f); else x.anim = false;
    });
  }
  function projeter(x) {
    if (x.proj) { x.proj.remove(); x.proj = null; }
    if (!proj || !x.p || !x.p.vit || x.p.vit < 0.5 || x.p.cap == null) return;
    x.proj = L.polyline([[x.p.lat, x.p.lng], destination(x.p.lat, x.p.lng, x.p.cap, x.p.vit * 300)], { color: '#7c3aed', weight: 4, dashArray: '6 8' }).addTo(carte);
  }
  const retirerGens = (id, x) => {
    x.point.remove(); x.cercle?.remove(); x.proj?.remove();
    window.tracesGardees.push(x.trace);
    gens.delete(id); if (choisi === id) choisi = null;
  };

  mq.on('message', async (sujet, m) => {
    if (!priv || !sujet.startsWith(groupe)) return;
    const parts = sujet.slice(groupe.length).split('/'), nom0 = parts[0], txt = m.toString();
    if (nom0 === 'photo' && parts[1]) {
      try {
        const d = JSON.parse(txt), url = 'data:image/jpeg;base64,' + d.img;
        sauverPhoto('recu_' + parts[1] + '_' + d.t, url, { id: parts[1], nom: d.nom, t: d.t });
        toast('📸 Photo reçue de ' + d.nom);
        el('photoModalImg').src = url; el('photoModalTxt').textContent = '📸 ' + d.nom; el('photoModal').hidden = false;
        afficherPhotosMarqueurs();
      } catch (e) {}
      return;
    }
    if (nom0 === 'mmsg' && parts[1]) {
      try {
        const u = bin(txt), kk = await cleAES(await publique(u.slice(0, 65)), priv, 'decrypt');
        const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(65, 77) }, kk, u.slice(77))));
        if (typeof d.txt === 'string') { if (window.surMmsg) window.surMmsg(d, parts[1]); toast('💬 ' + String(d.nom || 'Membre').slice(0, 30) + ' : ' + d.txt.slice(0, 200), true); journaliser('💬 ' + d.nom + ' : ' + d.txt); }
      } catch (e) {}
      return;
    }
    if (parts.length !== 1) return;
    if (RESERVE.includes(nom0)) {
      if (nom0 === 'rassemblement' && txt && !rassemb) {
        try { const r = JSON.parse(txt); rassemb = L.circleMarker([r.lat, r.lng], { radius: 14, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).addTo(carte).bindTooltip('Rassemblement', { permanent: true }); } catch (e) {}
      } else if (nom0 === 'rdv' && txt && !rdv) {
        try { const r = JSON.parse(txt); rdv = L.circleMarker([r.lat, r.lng], { radius: 12, color: '#fff', weight: 3, fillColor: '#f59e0b', fillOpacity: 1 }).addTo(carte).bindTooltip('RDV', { permanent: true }); el('rdv').textContent = 'RDV ✖'; } catch (e) {}
      } else if (nom0 === 'dem') {
        try { toast('👋 ' + JSON.parse(txt).nom + ' demande à partager sa position'); } catch (e) {}
      } else if (nom0 === 'role') {
        try { const r = JSON.parse(txt); window.roles = window.roles || {}; window.roles[r.id] = r.role; const x = gens.get(r.id); if (x) { x.role = r.role; afficher(); } } catch (e) {}
      }
      return;
    }
    const id = nom0;
    let x = gens.get(id);
    if (!txt) { if (x) retirerGens(id, x); return afficher(); }
    let p;
    try {
      const u = bin(txt), kk = await cleAES(await publique(u.slice(0, 65)), priv, 'decrypt');
      p = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(65, 77) }, kk, u.slice(77))));
    } catch (e) { return; }
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
    const ll = [p.lat, p.lng], nom = String(p.nom).slice(0, 30);
    x = gens.get(id);
    if (x && x.p && p.t < x.p.t) return;
    if (x && x.perdu) {
      x.perdu = false; x.point.setOpacity(1);
      x.trace.setStyle({ color: couleur(id), weight: 2, opacity: traces ? 0.7 : 0, dashArray: '2 6' });
    }
    if (!x) {
      const c = couleur(id);
      x = { point: L.marker(ll, { icon: icone(nom, c) }).addTo(carte), trace: L.polyline([], { color: c, weight: 2, opacity: traces ? 0.7 : 0, dashArray: '2 6' }).addTo(carte), histo: [], nom: document.createElement('b'), dist: 0, vmax: 0, dans: new Set() };
      x.cercle = L.circle(ll, { radius: 30, color: '#93c5fd', weight: 1, fillOpacity: 0.08 }).addTo(carte);
      x.nom.textContent = nom;
      x.point.bindTooltip(x.nom, { permanent: true, direction: 'top', offset: [0, -14] }).on('click', () => { choisi = id; afficher(); });
      x.role = (window.roles || {})[id] || 'agent';
      gens.set(id, x);
    } else glisser(x, ll);

    const acc = p.acc || 0;
    let accColor;
    if (acc > 80) { accColor = '🔴'; x.point.setOpacity(0.45); }
    else if (acc > 50) { accColor = '🟠'; x.point.setOpacity(0.65); }
    else if (acc > 20) { accColor = '🟡'; x.point.setOpacity(0.9); }
    else { accColor = '🟢'; x.point.setOpacity(1); }
    x.accTxt = accColor + ' ±' + Math.round(acc) + ' m';

    if (!x.dejaVu) {
      x.dejaVu = true;
      connexions.push({ nom: p.nom, type: 'on', t: Date.now() });
      try { localStorage.setItem('connexions', JSON.stringify(connexions.slice(-200))); } catch (e) {}
    }
    if (p.sos && p.sos !== x.sos && Date.now() - p.sos < 120000) { x.sos = p.sos; toast('🆘 SOS de ' + nom, true); }
    if (p.bat != null && p.bat < 15 && !x.batAlerte) { x.batAlerte = true; toast('🔋 Batterie faible : ' + nom + ' (' + p.bat + '%)', true); }
    if (p.bat != null && p.bat >= 20) x.batAlerte = false;
    const kmh = (p.vit || 0) * 3.6;
    if (kmh > LIMITE && !x.vite) { x.vite = true; toast('🚗 ' + nom + ' roule à ' + Math.round(kmh) + ' km/h', true); }
    if (kmh < LIMITE - 10) x.vite = false;
    if (maPos && prox) {
      const d = carte.distance([maPos.lat, maPos.lng], ll);
      if (d <= 100 && !x.proche) { x.proche = true; toast('👋 ' + nom + ' est à ' + Math.round(d) + ' m de toi'); }
      if (d > 150) x.proche = false;
    }
    if (poly && poly.getLatLngs().length) {
      const ring = poly.getLatLngs()[0];
      let dedans = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const x1 = ring[i].lat, y1 = ring[i].lng, x2 = ring[j].lat, y2 = ring[j].lng;
        if (((y1 > ll[1]) !== (y2 > ll[1])) && (ll[0] < (x2 - x1) * (ll[1] - y1) / (y2 - y1) + x1)) dedans = !dedans;
      }
      if (dedans && !x.dansPoly) toast('📍 ' + nom + ' est entré dans le polygone');
      if (!dedans && x.dansPoly === true) toast('🚪 ' + nom + ' est sorti du polygone');
      x.dansPoly = dedans;
    }
    for (const l of lieux) {
      const dedans = carte.distance([l.lat, l.lng], ll) <= l.r, avait = x.dans.has(l.nom);
      if (dedans && !avait) { x.dans.add(l.nom); toast('📍 ' + nom + ' est arrivé : ' + l.nom); }
      if (!dedans && avait) { x.dans.delete(l.nom); toast('🚪 ' + nom + ' a quitté : ' + l.nom); }
    }
    if (!x.ancre || carte.distance(x.ancre.ll, ll) > 25) { x.ancre = { ll, t: Date.now() }; x.immo = false; }
    x.perdu = false;

    if (x.p && Date.now() - x.p.t < 10000 && carte.distance([x.p.lat, x.p.lng], ll) > 500) { if (choisi === id) afficher(); return; }
    if (kmh > 200) { if (choisi === id) afficher(); return; }
    const prec = x.histo[x.histo.length - 1];
    if (prec) x.dist += carte.distance([prec.lat, prec.lng], ll);
    x.vmax = Math.max(x.vmax, p.vit || 0);
    if (chronoStart && !x.arrive) {
      const cible = rdv ? rdv.getLatLng() : (rassemb ? rassemb.getLatLng() : null);
      if (cible && carte.distance([p.lat, p.lng], [cible.lat, cible.lng]) <= 30) { x.arrive = Date.now() - chronoStart; toast('🏁 ' + nom + ' arrivé en ' + fmtT(x.arrive)); }
    }
    x.p = p;
    const tl = x.trace.getLatLngs(), lp = tl[tl.length - 1];
    if (!lp || carte.distance(lp, ll) > 10) x.trace.addLatLng(ll);
    x.cercle.setLatLng(ll).setRadius(p.acc || 30);
    x.mouv = kmh > 30 ? 'running' : kmh > 2 ? 'moving' : 'stopped';
    if (x.mouv === 'stopped' && !x.debutArret) x.debutArret = Date.now();
    if (x.mouv !== 'stopped') x.debutArret = null;
    if (p.cap != null) { const pin = x.point.getElement()?.querySelector('.pin'); if (pin) pin.style.setProperty('--cap', p.cap + 'deg'); }
    x.histo.push({ lat: p.lat, lng: p.lng, t: p.t });
    if (x.histo.length > 5000) x.histo.shift();
    projeter(x);
    if (choisi === id) {
      if (suivi) carte.panTo(ll);
      if (zone) { const hors = carte.distance(zone.getLatLng(), ll) > 200; if (hors && !dehors) toast('⚠️ ' + nom + ' est sorti de la zone', true); dehors = hors; }
    }
    afficher();
    afficherPhotosMarqueurs();
  });

  function afficherPhotosMarqueurs() {
    const ph = chargerPhotos();
    for (const [id, x] of gens) {
      const l = Object.values(ph).filter(v => v.meta && v.meta.id === id).sort((a, b) => b.t - a.t)[0];
      if (!l) continue;
      x.photo = l;
      if (x.photoBound) continue;
      x.photoBound = true;
      x.point.on('click', () => {
        if (!x.photo) return;
        el('photoModalImg').src = x.photo.dataUrl;
        el('photoModalTxt').textContent = (x.photo.meta.nom || '') + ' · ' + new Date(x.photo.t).toLocaleTimeString();
        el('photoModal').hidden = false;
      });
    }
  }
  window.afficherG = () => afficher();
  function afficher() {
    if (attente) return;
    attente = true;
    requestAnimationFrame(() => { attente = false; dessiner(); });
  }

  const btnChef = document.createElement('button');
  btnChef.className = 'act'; btnChef.id = 'roleChef'; btnChef.hidden = true;
  el('fiche').after(btnChef);
  const majChef = c => { btnChef.hidden = !(c && c.p); if (c && c.p) btnChef.textContent = c.role === 'chef' ? '⭐ Retirer chef' : '⭐ Nommer chef'; };
  btnChef.onclick = () => {
    const c = gens.get(choisi); if (!c || !c.p) return;
    c.role = c.role === 'chef' ? 'agent' : 'chef';
    mq.publish(groupe + 'role', JSON.stringify({ id: choisi, role: c.role }), { retain: true });
    journaliser('👤 ' + c.p.nom + ' → ' + c.role); majChef(c); afficher();
  };

  function dessiner() {
    const q = el('cherche').value.toLowerCase();
    const rows = [...gens].filter(([id, x]) => x.p && String(x.p.nom).toLowerCase().includes(q))
      .map(([id, x]) => ({ id, x, d: maPos ? carte.distance([maPos.lat, maPos.lng], [x.p.lat, x.p.lng]) : null }));
    rows.sort((a, b) => (a.d ?? 1e12) - (b.d ?? 1e12));
    const frag = document.createDocumentFragment();
    for (const { id, x, d } of rows) {
      const s = Math.round((Date.now() - x.p.t) / 1000), div = document.createElement('div');
      let mouvTxt = '';
      if (x.mouv === 'running') mouvTxt = ' 🏃';
      else if (x.mouv === 'moving') mouvTxt = ' 🚶';
      else if (x.mouv === 'stopped' && x.debutArret) { const ar = Math.round((Date.now() - x.debutArret) / 60000); if (ar > 0) mouvTxt = ' 🛑' + ar + 'm'; }
      const feu = s < 10 ? '🟢' : s < 30 ? '🟡' : s < 60 ? '🟠' : '🔴', kv = (x.p.vit || 0) * 3.6;
      let txt = (choisi === id ? '✔ ' : '') + (x.role === 'chef' ? '⭐ ' : '') + feu + ' ' + x.p.nom + mouvTxt + ' · ' + s + ' s · ' + (x.accTxt || ('±' + Math.round(x.p.acc) + ' m')) + ' · ' + modeVit(kv) + ' ' + Math.round(kv) + ' km/h';
      if (x.p.bat != null) txt += ' · 🔋' + x.p.bat + '%';
      if (d != null) txt += ' · ' + fm(d) + ' ' + cardinal(relevement([maPos.lat, maPos.lng], [x.p.lat, x.p.lng]));
      if (rdv) { const dr = carte.distance(rdv.getLatLng(), [x.p.lat, x.p.lng]); txt += ' · RDV ' + fm(dr) + (x.p.vit > 0.5 ? ' (~' + Math.max(1, Math.round(dr / x.p.vit / 60)) + ' min)' : ''); }
      if (x.parc) txt += ' · 🛣️ ' + (x.parc.d > 60 ? '⚠️ hors ' + fm(x.parc.d) : 'reste ' + fm(x.parc.reste));
      div.className = 'ligne'; div.textContent = txt + (x.arrive ? ' · 🏁 ' + fmtT(x.arrive) : '') + (x.adresse ? ' · 📍 ' + x.adresse : '');
      div.onclick = () => { choisi = id; carte.setView([x.p.lat, x.p.lng], 17); afficher(); };
      frag.appendChild(div);
    }
    el('liste').replaceChildren(frag);
    el('total').textContent = gens.size + ' personne(s) en partage';
    if (maPos) gens.forEach(x => { if (x.p) x.point.getElement()?.querySelector('.pin')?.style.setProperty('--az', relevement([maPos.lat, maPos.lng], [x.p.lat, x.p.lng]) + 'deg'); });
    const c = gens.get(choisi);
    el('fiche').textContent = c && c.p ? (() => {
      const duree = c.histo.length > 1 ? (c.histo[c.histo.length - 1].t - c.histo[0].t) / 1000 : 0;
      const vmoy = duree > 0 ? (c.dist / duree) * 3.6 : 0;
      return c.p.nom + ' · alt ' + Math.round(c.p.alt || 0) + ' m · cap ' + (c.p.cap != null ? Math.round(c.p.cap) + '°' : '?')
        + ' · vmax ' + Math.round(c.vmax * 3.6) + ' km/h · vmoy ' + Math.round(vmoy) + ' km/h · parcouru ' + fm(c.dist)
        + (duree > 60 ? ' en ' + Math.round(duree / 60) + ' min' : '');
    })() : '';
    majChef(c);
  }

  async function calculer() {
    const x = gens.get(choisi);
    if (!guide || !maPos || !x) return;
    try {
      const r = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${maPos.lng},${maPos.lat};${x.p.lng},${x.p.lat}?overview=full&geometries=geojson`)).json();
      const t = r.routes[0]; if (!guide) return;
      trajet.setLatLngs(t.geometry.coordinates.map(c => [c[1], c[0]]));
      el('info').textContent = '🛣️ ' + x.p.nom + ' : ' + (t.distance / 1000).toFixed(2) + ' km · ' + Math.round(t.duration / 60) + ' min · ETA ' + new Date(Date.now() + t.duration * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) { el('info').textContent = 'Itinéraire indisponible.'; }
  }
  setInterval(() => {
    if (!priv) return;
    const now = Date.now();
    for (const [id, x] of [...gens]) {
      if (!x.p) continue;
      const age = now - x.p.t;
      if (age > 60000 && !x.perdu) { x.perdu = true; x.point.setOpacity(0.4); x.trace.setStyle({ opacity: 0.3, dashArray: '4 6' }); toast('📡 Signal perdu : ' + x.p.nom, true); }
      if (age > 5 * 60 * 1000) { retirerGens(id, x); continue; }
      if (x.p.bat != null && x.ancre && now - x.ancre.t > 900000 && x.p.bat < 30 && !x.inactif) { x.inactif = true; toast('🕵️ ' + x.p.nom + ' immobile 15 min + batterie < 30 % — possible problème', true); }
      if (x.ancre && now - x.ancre.t > 600000 && !x.immo) { x.immo = true; toast('⏸ ' + x.p.nom + ' immobile depuis 10 min'); }
    }
    afficher(); calculer();
  }, 5000);
  const lastGeo = {};
  setInterval(async () => {
    if (!priv) return;
    for (const [id, x] of gens) {
      if (!x.p) continue;
      const cle = x.p.lat.toFixed(3) + ',' + x.p.lng.toFixed(3);
      if (lastGeo[id] === cle) continue;
      lastGeo[id] = cle;
      try {
        const r = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${x.p.lat}&lon=${x.p.lng}&zoom=18&accept-language=fr`)).json();
        x.adresse = r.display_name ? r.display_name.split(',').slice(0, 2).join(', ') : '';
      } catch (e) { x.adresse = ''; }
    }
    afficher();
  }, 20000);

  const vise = () => gens.get(choisi) || (toast('Touche d\'abord un nom.'), null);
  const arreter = () => { guide = false; trajet.setLatLngs([]); el('info').textContent = ''; el('route').textContent = 'Itinéraire'; };

  // ---- Boutons de base ----
  el('cherche').oninput = afficher;
  el('tous').onclick = () => { choisi = null; arreter(); if (gens.size) carte.fitBounds([...gens.values()].map(x => x.point.getLatLng()), { padding: [40, 40], maxZoom: 17 }); };
  el('moi').onclick = () => { choisi = null; arreter(); maPos ? carte.setView([maPos.lat, maPos.lng], 17) : toast('Position pas encore trouvée.'); };
  el('route').onclick = () => { if (guide) return arreter(); if (!vise()) return; if (!maPos) return toast('Ta position n\'est pas encore trouvée.'); guide = true; el('route').textContent = 'Stop'; calculer(); };
  el('sat').onclick = () => { if (carte.hasLayer(plan)) { plan.remove(); satellite.addTo(carte); } else { satellite.remove(); plan.addTo(carte); } };
  const btnPoly = document.createElement('button');
  btnPoly.className = 'act'; btnPoly.id = 'poly'; btnPoly.textContent = 'Polygone';
  el('zone').parentElement.appendChild(btnPoly);
  btnPoly.onclick = () => {
    if (poly && !attendrePoly) { poly.remove(); poly = null; polyPts = []; btnPoly.textContent = 'Polygone'; return; }
    attendrePoly = true; polyPts = [];
    if (poly) { poly.remove(); poly = null; }
    btnPoly.textContent = '... tracer'; toast('Touche la carte 3+ fois pour tracer un polygone');
  };
  el('zone').onclick = () => {
    if (zone) { zone.remove(); zone = null; el('zone').textContent = 'Zone 200 m'; return; }
    const x = vise(); if (!x) return;
    zone = L.circle([x.p.lat, x.p.lng], { radius: 200, color: '#f59e0b' }).addTo(carte);
    dehors = false; el('zone').textContent = 'Retirer zone';
  };
  el('proj').onclick = () => { proj = !proj; el('proj').textContent = proj ? 'Projection ✔' : 'Projection'; gens.forEach(projeter); };
  el('traces').onclick = () => { traces = !traces; el('traces').textContent = traces ? 'Traces' : 'Traces ✖'; gens.forEach(x => x.trace.setStyle({ opacity: traces ? 0.7 : 0 })); };
  el('prox').onclick = () => { prox = !prox; el('prox').textContent = prox ? 'Proximité ✔' : 'Proximité ✖'; };
  el('noir').onclick = () => document.body.classList.toggle('noir');
  el('lieu').onclick = () => {
    const x = gens.get(choisi), pos = x ? x.p : maPos;
    if (!pos) return toast('Choisis une personne ou attends ta position.');
    const nom = (prompt('Nom du lieu :') || '').trim().slice(0, 30);
    if (!nom) return;
    const l = { nom, lat: pos.lat, lng: pos.lng, r: 100 };
    lieux.push(l); dessinerLieu(l); sauver(); toast('Lieu enregistré : ' + nom);
  };
  let mesurePts = [], mesureLine = null, mesureActive = false;
  carte.on('click', e => {
    if (attendrePoly) {
      polyPts.push(e.latlng);
      if (poly) poly.setLatLngs(polyPts); else poly = L.polygon(polyPts, { color: '#8b5cf6', weight: 2, fillOpacity: 0.15 }).addTo(carte);
      if (polyPts.length >= 3) { polyPts = []; attendrePoly = false; toast('Zone polygone créée (' + poly.getLatLngs()[0].length + ' points)'); }
      return;
    }
    if (mesureActive) {
      mesurePts.push(e.latlng);
      if (mesurePts.length === 2) {
        mesureLine = L.polyline(mesurePts, { color: '#f59e0b', weight: 4 }).addTo(carte);
        toast('📏 Distance : ' + fm(mesurePts[0].distanceTo(mesurePts[1])));
        mesurePts = []; mesureActive = false;
      }
      return;
    }
    if (!attendreRdv) return;
    attendreRdv = false;
    const t = document.createElement('span'); t.textContent = 'RDV';
    rdv = L.circleMarker(e.latlng, { radius: 12, color: '#fff', weight: 3, fillColor: '#f59e0b', fillOpacity: 1 }).addTo(carte).bindTooltip(t, { permanent: true });
    el('rdv').textContent = 'RDV ✖';
    mq.publish(groupe + 'rdv', JSON.stringify({ lat: e.latlng.lat, lng: e.latlng.lng }), { retain: true }); afficher();
  });
  el('rdv').onclick = () => {
    if (rdv) { rdv.remove(); rdv = null; el('rdv').textContent = 'RDV'; mq.publish(groupe + 'rdv', '', { retain: true }); return afficher(); }
    attendreRdv = true; toast('Touche la carte pour placer le RDV.');
  };
  el('mesurer').onclick = () => {
    if (mesureLine) { mesureLine.remove(); mesureLine = null; mesurePts = []; mesureActive = false; return toast('📏 Mesure effacée'); }
    mesurePts = []; mesureActive = true; toast('📏 Touche 2 points sur la carte');
  };
  el('rejeu').onclick = () => {
    if (rejeu) { clearInterval(rejeu.i); rejeu.m.remove(); rejeu = null; el('rejeu').textContent = 'Rejouer'; el('info').textContent = ''; return; }
    const x = vise(); if (!x) return;
    if (x.histo.length < 2) return toast('Pas assez de points.');
    let n = 0;
    const m = L.circleMarker([x.histo[0].lat, x.histo[0].lng], { radius: 10, color: '#fff', fillColor: '#f97316', fillOpacity: 1 }).addTo(carte);
    rejeu = { m, i: setInterval(() => { const h = x.histo[n++]; if (!h) return el('rejeu').click(); m.setLatLng([h.lat, h.lng]); el('info').textContent = '⏪ ' + new Date(h.t).toLocaleTimeString(); }, 100) };
    el('rejeu').textContent = 'Stop rejeu';
  };
  el('gpx').onclick = () => {
    const x = vise(); if (!x) return;
    const gpx = '<?xml version="1.0"?><gpx version="1.1" creator="localisation"><trk><trkseg>' + x.histo.map(p => `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join('') + '</trkseg></trk></gpx>';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gpx])); a.download = 'trajet.gpx'; a.click();
  };
  el('retirer').onclick = () => {
    const x = vise(); if (!x || !confirm('Retirer ' + x.p.nom + ' ?')) return;
    mq.publish(groupe + 'retirer', choisi, { retain: false });
    mq.publish(groupe + choisi, '', { retain: true });
    toast('🚫 ' + x.p.nom + ' retiré');
  };
  el('plein').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  el('suivre').onclick = () => { suivi = !suivi; el('suivre').textContent = suivi ? 'Suivre ✔' : 'Suivre ✖'; };
  el('qr').onclick = () => {
    const url = location.origin + location.pathname + '?g=' + cfg.g;
    el('qrurl').textContent = url; el('qrimg').innerHTML = '';
    try { new QRCode(el('qrimg'), { text: url, width: 240, height: 240 }); } catch (e) { el('qrimg').textContent = 'QR indisponible'; }
    el('qrbox').hidden = false;
  };
  el('qrclose').onclick = () => el('qrbox').hidden = true;
  el('msg').onclick = () => { el('msgbox').hidden = false; el('msgtxt').value = ''; setTimeout(() => el('msgtxt').focus(), 100); };
  el('msgcancel').onclick = () => el('msgbox').hidden = true;
  el('msgsend').onclick = () => {
    const txt = el('msgtxt').value.trim(); if (!txt) return;
    mq.publish(groupe + 'msg', txt, { retain: false }); el('msgbox').hidden = true; toast('✉️ Message envoyé');
  };
  el('msgpriv').onclick = () => {
    const x = vise(); if (!x) return;
    const txt = prompt('Message privé à ' + x.p.nom + ' :'); if (!txt) return;
    mq.publish(groupe + 'priv/' + choisi, txt, { retain: false }); toast('🔒 Message privé envoyé à ' + x.p.nom);
  };
  el('alerte').onclick = () => {
    const txt = prompt('Message d\'urgence à envoyer à tous les membres :'); if (!txt) return;
    mq.publish(groupe + 'alerte', txt, { retain: false }); journaliser('🚨 ALERTE ROUGE : ' + txt); toast('🚨 Alerte envoyée');
  };
  const renderJournal = () => { el('journalList').innerHTML = journal.slice().reverse().map(e => `<div>${new Date(e.t).toLocaleTimeString()} — ${String(e.txt).replace(/[<>&]/g, '')}</div>`).join('') || '<i>Aucun événement.</i>'; };
  el('journal').onclick = () => { renderJournal(); el('journalBox').hidden = false; };
  el('journalClose').onclick = () => el('journalBox').hidden = true;
  el('modalFermer').onclick = () => el('modalGenerique').hidden = true;
  el('journalClear').onclick = () => { journal.length = 0; localStorage.removeItem('journal'); renderJournal(); };

  el('rassemblement').onclick = () => {
    if (rassemb) { rassemb.remove(); rassemb = null; mq.publish(groupe + 'rassemblement', '', { retain: true }); toast('📍 Rassemblement retiré'); return; }
    if (!maPos) return toast('Ta position pas encore trouvée.');
    rassemb = L.circleMarker([maPos.lat, maPos.lng], { radius: 14, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).addTo(carte).bindTooltip('Rassemblement', { permanent: true });
    mq.publish(groupe + 'rassemblement', JSON.stringify({ lat: maPos.lat, lng: maPos.lng, t: Date.now() }), { retain: true });
    toast('📍 Point de rassemblement publié');
  };
  el('vmaxs').onclick = () => {
    const arr = [...gens].filter(([id, x]) => x.p).map(([id, x]) => ({ nom: x.p.nom, v: Math.round(x.vmax * 3.6), d: Math.round(x.dist) })).sort((a, b) => b.v - a.v);
    if (!arr.length) return toast('Aucun membre actif');
    el('modalTitre').textContent = '🚗 Vitesses max';
    el('modalContenu').textContent = arr.map((e, i) => (i + 1) + '. ' + e.nom + ' — ' + e.v + ' km/h · ' + fm(e.d)).join('\n');
    el('modalContenu').style.whiteSpace = 'pre-line'; el('modalGenerique').hidden = false;
  };
  el('chrono').onclick = () => {
    if (chronoStart) {
      clearInterval(chronoTimer); chronoStart = null;
      if (window.chronoAdminEl) { window.chronoAdminEl.remove(); window.chronoAdminEl = null; }
      mq.publish(groupe + 'chrono', '', { retain: true });
      el('chrono').textContent = '⏱️ Chrono'; toast('⏱️ Chrono arrêté'); return;
    }
    chronoStart = Date.now();
    mq.publish(groupe + 'chrono', JSON.stringify({ t: chronoStart }), { retain: true });
    el('chrono').textContent = '⏹ Stop chrono';
    gens.forEach(x => { x.arrive = null; });
    const c = window.chronoAdminEl = document.createElement('div'); c.className = 'chrono'; document.body.appendChild(c);
    const maj = () => { c.textContent = '⏱️ ' + fmtT(Date.now() - chronoStart); };
    maj(); chronoTimer = setInterval(maj, 1000); toast('⏱️ Chrono lancé');
  };
  el('csv').onclick = () => {
    let csv = 'nom,lat,lng,t\n';
    for (const [id, x] of gens) x.histo.forEach(p => { csv += `${String(x.p?.nom || id).replace(/,/g, ' ')},${p.lat},${p.lng},${new Date(p.t).toISOString()}\n`; });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'positions_' + Date.now() + '.csv'; a.click();
    toast('📤 CSV exporté');
  };
  const modal = (titre, lignes) => {
    el('modalTitre').textContent = titre;
    el('modalContenu').style.whiteSpace = 'pre-line';
    el('modalContenu').textContent = lignes.length ? lignes.join('\n') : 'Rien à afficher.';
    el('modalGenerique').hidden = false;
  };
  el('graphe').onclick = () => {
    const arr = [...gens].filter(([id, x]) => x.p), l = [];
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const d = carte.distance([arr[i][1].p.lat, arr[i][1].p.lng], [arr[j][1].p.lat, arr[j][1].p.lng]);
      if (d < 200) l.push(arr[i][1].p.nom + ' ↔ ' + arr[j][1].p.nom + ' — ' + Math.round(d) + ' m');
    }
    modal('🕸️ Proximité (< 200 m)', l);
  };
  el('connexions').onclick = () => modal('📡 Historique connexions', connexions.slice(-50).reverse().map(c => new Date(c.t).toLocaleTimeString() + ' — ' + c.nom + ' 🟢 connecté'));
  el('routage').onclick = async () => {
    if (!maPos) return toast('Ta position pas encore trouvée.');
    const arr = [...gens].filter(([id, x]) => x.p);
    if (arr.length < 2) return toast('Au moins 2 membres requis.');
    const pts = [maPos.lng + ',' + maPos.lat]; arr.forEach(([id, x]) => pts.push(x.p.lng + ',' + x.p.lat)); pts.push(maPos.lng + ',' + maPos.lat);
    try {
      const r = await (await fetch('https://router.project-osrm.org/trip/v1/driving/' + pts.join(';') + '?geometries=geojson&overview=full')).json();
      if (!r.trips?.[0]) return toast('Routage indisponible');
      const t = r.trips[0]; trajet.setLatLngs(t.geometry.coordinates.map(c => [c[1], c[0]]));
      el('info').textContent = '🔀 ' + (t.distance / 1000).toFixed(1) + ' km · ' + Math.round(t.duration / 60) + ' min pour ' + arr.length + ' membres';
    } catch (e) { toast('Routage indisponible'); }
  };
  let heatG = null;
  el('heatmap').onclick = () => {
    if (heatG) { heatG.remove(); heatG = null; return toast('🎨 Heatmap retirée'); }
    heatG = L.layerGroup().addTo(carte); let n = 0;
    for (const [id, x] of gens) x.histo.forEach((p, i) => { if (i % 5) return; L.circle([p.lat, p.lng], { radius: 30, color: '#ef4444', weight: 0, fillOpacity: 0.08 }).addTo(heatG); n++; });
    toast('🎨 Heatmap : ' + n + ' points');
  };
  el('inactif').onclick = () => modal('🕵️ Membres inactifs (> 15 min)', [...gens].filter(([id, x]) => x.p && x.ancre && Date.now() - x.ancre.t > 900000).map(([id, x]) => x.p.nom + ' — immobile ' + Math.round((Date.now() - x.ancre.t) / 60000) + ' min'));
  el('boussole').onclick = () => {
    const x = vise(); if (!x) return;
    if (!maPos) return toast('Ta position pas encore trouvée.');
    const cap = relevement([maPos.lat, maPos.lng], [x.p.lat, x.p.lng]), b = el('boussoleBox');
    b.textContent = '🧭 ' + cardinal(cap) + ' · ' + Math.round(cap) + '° · ' + fm(carte.distance([maPos.lat, maPos.lng], [x.p.lat, x.p.lng]));
    b.hidden = false; setTimeout(() => b.hidden = true, 5000);
  };
  el('recentrer').onclick = () => { const x = vise(); if (!x) return; carte.setView([x.p.lat, x.p.lng], 17); toast('🎯 Recentré sur ' + x.p.nom); };
  el('vocal').onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return toast('Micro non supporté');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), rec = new MediaRecorder(stream), chunks = [];
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        const rd = new FileReader();
        rd.onload = () => { mq.publish(groupe + 'vocal', JSON.stringify({ b64: rd.result.split(',')[1], t: Date.now() }), { retain: false }); toast('🎙️ Vocal envoyé'); };
        rd.readAsDataURL(new Blob(chunks, { type: 'audio/webm' }));
        stream.getTracks().forEach(t => t.stop());
      };
      rec.start(); setTimeout(() => rec.stop(), 5000); toast('🎙️ Enregistrement 5 s...');
    } catch (e) { toast('❌ Micro refusé'); }
  };
  el('statut').onclick = () => modal('🚦 Statuts', [...gens].filter(([id, x]) => x.p).map(([id, x]) => { const s = Math.round((Date.now() - x.p.t) / 1000); return (s < 10 ? '🟢' : s < 30 ? '🟡' : s < 60 ? '🟠' : '🔴') + ' ' + x.p.nom + ' — ' + s + ' s'; }));
  el('spark').onclick = () => toast('📊 Vitesse dans la fiche et sur chaque marqueur');
  el('poursuite').onclick = () => {
    const x = vise(); if (!x) return;
    suivi = true; el('suivre').textContent = 'Suivre ✔'; carte.setView([x.p.lat, x.p.lng], 17); toast('🚔 Poursuite : ' + x.p.nom);
  };
  el('photoAdmin').onclick = () => el('photoAdminInput').click();
  el('photoAdminInput').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    compresserImage(f, img => { mq.publish(groupe + 'photoAdmin/' + cfg.g, JSON.stringify({ img, t: Date.now() }), { retain: false }); toast('📸 Photo envoyée aux membres'); });
    e.target.value = '';
  };
  let adminTimer = null;
  el('posAdmin').onclick = () => {
    if (adminTimer) { clearInterval(adminTimer); adminTimer = null; mq.publish(groupe + 'admin', '', { retain: true }); el('posAdmin').textContent = '📡 Ma pos → membres'; return toast('📡 Partage de ta position arrêté'); }
    if (!maPos) return toast('Ta position pas encore trouvée.');
    const pub = () => { if (maPos) mq.publish(groupe + 'admin', JSON.stringify({ lat: maPos.lat, lng: maPos.lng }), { retain: true }); };
    pub(); adminTimer = setInterval(pub, 5000); el('posAdmin').textContent = '📡 Partage actif ✔'; toast('📡 Les membres voient ta position');
  };
  el('itin').onclick = () => {
    const o = [];
    if (rdv) o.push({ nom: '📍 RDV', pos: rdv.getLatLng() });
    if (rassemb) o.push({ nom: '🚩 Rassemblement', pos: rassemb.getLatLng() });
    (window.ptsPartages || []).forEach(q => o.push({ nom: '📌 ' + q.n, pos: q }));
    for (const [id, x] of gens) if (x.p) o.push({ nom: '👤 ' + x.p.nom, pos: { lat: x.p.lat, lng: x.p.lng } });
    if (!o.length) return toast('Aucune destination disponible.');
    menuDest(o);
  };
  el('fermer').onclick = () => location.reload();
}

// ═══ ITINÉRAIRE (commun admin/membre) ═══
async function tracerItineraire(vers, nom) {
  if (!maPos) { toast('Ta position pas encore trouvée.'); return null; }
  if (window.itinLayer) { window.itinLayer.remove(); window.itinLayer = null; }
  try {
    const r = await (await fetch('https://router.project-osrm.org/route/v1/driving/' + maPos.lng + ',' + maPos.lat + ';' + vers.lng + ',' + vers.lat + '?overview=full&geometries=geojson')).json();
    const t = r.routes[0];
    window.itinLayer = L.polyline(t.geometry.coordinates.map(c => [c[1], c[0]]), { color: '#2563eb', weight: 5 }).addTo(carte);
    carte.fitBounds(window.itinLayer.getBounds(), { padding: [40, 40] });
    return '🛣️ ' + nom + ' : ' + (t.distance / 1000).toFixed(2) + ' km · ' + Math.round(t.duration / 60) + ' min';
  } catch (e) {
    window.itinLayer = L.polyline([[maPos.lat, maPos.lng], [vers.lat, vers.lng]], { color: '#2563eb', weight: 3, dashArray: '6 8' }).addTo(carte);
    carte.fitBounds(window.itinLayer.getBounds(), { padding: [40, 40] });
    return '➖ ' + nom + ' : ' + fm(carte.distance([maPos.lat, maPos.lng], [vers.lat, vers.lng])) + ' à vol d’oiseau (routes indisponibles)';
  }
}
function menuDest(opts) {
  el('modalTitre').textContent = '🧭 Aller vers…';
  const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
  opts.forEach(o => c.appendChild(btn(o.nom, async () => {
    el('modalGenerique').hidden = true;
    const t = await tracerItineraire(o.pos, o.nom.replace(/^\S+\s/, ''));
    if (t) { toast(t); el('info').textContent = t; }
  })));
  c.appendChild(btn('✖ Effacer l’itinéraire', () => {
    el('modalGenerique').hidden = true;
    if (window.itinLayer) { window.itinLayer.remove(); window.itinLayer = null; }
    el('info').textContent = '';
  }, true));
  el('modalGenerique').hidden = false;
}

// ═══ OUTILS : messages, points, parcours, pas, historique ═══
function outils(cfg, mq) {
  const G = 'suivi-groupe/' + cfg.g + '/';
  el('modalFermer').onclick = () => el('modalGenerique').hidden = true;

  // ---- Membre → admin (chiffré) ----
  el('msgAdmin').onclick = async () => {
    const M = window.MC;
    if (!M) return toast('Pas encore prêt, réessaie dans un instant.');
    if (!mq.connected) return toast('Pas de connexion', true);
    const txt = (prompt('Message à l’admin :') || '').trim().slice(0, 200);
    if (!txt) return;
    const nom = el('nom').value.trim() || localStorage.getItem('nom') || 'Membre';
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, M.k, new TextEncoder().encode(JSON.stringify({ nom, txt, t: Date.now() }))));
    mq.publish(G + 'mmsg/' + M.moi, b64(new Uint8Array([...M.ephPub, ...iv, ...c])), { retain: false });
    toast('✉️ Message envoyé à l’admin');
  };

  // ---- Abonnements communs ----
  const abo = () => ['points', 'parcours'].forEach(t => mq.subscribe(G + t));
  mq.on('connect', abo); if (mq.connected) abo();

  // ---- Points marqués ----
  const lay = L.layerGroup().addTo(carte);
  window.ptsPartages = [];
  const publierPts = l => mq.publish(G + 'points', JSON.stringify(l), { retain: true });
  function dessinerPts(list) {
    lay.clearLayers(); window.ptsPartages = list;
    list.forEach((q, i) => {
      const t = document.createElement('span'); t.textContent = q.n;
      L.marker([q.lat, q.lng], { icon: L.divIcon({ className: '', html: '<div style="font-size:24px">📌</div>', iconSize: [24, 24], iconAnchor: [6, 22] }) })
        .bindTooltip(t, { permanent: true, direction: 'right' })
        .on('click', () => { if (estAdmin() && confirm('Supprimer « ' + q.n + ' » ?')) publierPts(list.filter((_, j) => j !== i)); })
        .addTo(lay);
    });
  }
  let modeP = false;
  el('ptMarquer').onclick = () => {
    modeP = !modeP;
    el('ptMarquer').textContent = modeP ? '✖ Annuler le marquage' : '📌 Marquer un point';
    if (modeP) toast('📌 Touche la carte à l’endroit à marquer.');
  };
  carte.on('click', e => {
    if (!modeP) return;
    modeP = false; el('ptMarquer').textContent = '📌 Marquer un point';
    if (window.ptsPartages.length >= 30) return toast('30 points maximum.');
    const n = (prompt('Nom du point :') || '').trim().slice(0, 30);
    if (!n) return;
    publierPts(window.ptsPartages.concat([{ n, lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }]));
    toast('📌 Point « ' + n + ' » partagé');
  });

  // ---- Parcours partagé ----
  let couche = null, pts = [], ver = 0, mode = 0, wp = [], wpMk = [], horsM = false, finiM = false;
  const badge = document.createElement('div'); badge.id = 'badgeParc'; badge.hidden = true;
  carte.getContainer().appendChild(badge);
  const bp = el('parcours'), bu = el('parcoursUndo');
  const valide = r => r && Array.isArray(r.pts) && r.pts.length >= 2 && r.pts.every(p => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number');
  const proj = (lat, lng, ref) => ({ x: (lng - ref.lng) * 111320 * Math.cos(ref.lat * Math.PI / 180), y: (lat - ref.lat) * 110540 });
  function ecart(route, pos) {
    let best = Infinity, bi = 0, bt = 0;
    for (let i = 0; i < route.length - 1; i++) {
      const a = proj(route[i][0], route[i][1], pos), b = proj(route[i + 1][0], route[i + 1][1], pos);
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      let t = l2 ? (-a.x * dx - a.y * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(a.x + t * dx, a.y + t * dy);
      if (d < best) { best = d; bi = i; bt = t; }
    }
    let reste = carte.distance(route[bi], route[bi + 1]) * (1 - bt);
    for (let i = bi + 1; i < route.length - 1; i++) reste += carte.distance(route[i], route[i + 1]);
    return { d: best, reste };
  }
  function dessinerParcours(r) {
    if (couche) { couche.remove(); couche = null; }
    pts = []; ver++; horsM = false; finiM = false;
    if (valide(r)) {
      pts = r.pts;
      const g = L.layerGroup();
      L.polyline(pts, { color: '#fff', weight: 9, opacity: 0.8 }).addTo(g);
      L.polyline(pts, { color: '#16a34a', weight: 5, opacity: 0.9 }).addTo(g);
      const w = Array.isArray(r.wp) ? r.wp.filter(p => Array.isArray(p) && typeof p[0] === 'number') : [];
      w.forEach((p, i) => { const fin = i === w.length - 1; L.circleMarker(p, { radius: 11, color: '#fff', weight: 2, fillColor: fin ? '#111' : '#16a34a', fillOpacity: 1 }).bindTooltip(i === 0 ? 'Départ' : fin ? 'Arrivée' : 'Étape ' + i, { permanent: true, direction: 'top' }).addTo(g); });
      couche = g.addTo(carte);
    }
    lab();
  }
  function lab() {
    bp.textContent = mode === 1 ? '✔ Valider (' + wp.length + ' pts)' : (pts.length ? '✖ Effacer le parcours' : '🛣️ Tracer un parcours');
    bu.hidden = mode !== 1;
  }
  const nettoyerWp = () => { wpMk.forEach(m => m.remove()); wpMk = []; wp = []; };
  async function calculParcours(P) {
    try {
      const r = await (await fetch('https://router.project-osrm.org/route/v1/driving/' + P.map(p => p[1] + ',' + p[0]).join(';') + '?overview=full&geometries=geojson')).json();
      const t = r.routes[0];
      return { line: t.geometry.coordinates.map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]), km: t.distance / 1000, min: Math.round(t.duration / 60), route: true };
    } catch (e) {
      let km = 0; for (let i = 0; i < P.length - 1; i++) km += carte.distance(P[i], P[i + 1]) / 1000;
      return { line: P.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]), km, min: 0, route: false };
    }
  }
  const alleger = line => { if (line.length <= 400) return line; const n = line.length; return Array.from({ length: 400 }, (_, i) => line[Math.floor(i * (n - 1) / 399)]); };
  bp.onclick = async () => {
    if (mode === 0) {
      if (pts.length) { mq.publish(G + 'parcours', '', { retain: true }); dessinerParcours(null); toast('🛣️ Parcours effacé'); return; }
      mode = 1; nettoyerWp(); lab(); toast('🛣️ Touche la carte : départ, étapes, arrivée. Puis Valider.'); return;
    }
    if (wp.length < 2) return toast('Pose au moins 2 points.');
    bp.disabled = true;
    const r = await calculParcours(wp);
    const data = { pts: alleger(r.line), wp: wp.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]), km: r.km, min: r.min };
    mq.publish(G + 'parcours', JSON.stringify(data), { retain: true });
    mode = 0; nettoyerWp(); dessinerParcours(data);
    carte.fitBounds(L.polyline(pts).getBounds(), { padding: [40, 40] });
    toast(r.route ? '🛣️ Parcours publié : ' + r.km.toFixed(1) + ' km' : '➖ Routes indisponibles : parcours en ligne droite');
    bp.disabled = false; lab();
  };
  bu.onclick = () => { wp.pop(); const m = wpMk.pop(); if (m) m.remove(); lab(); };
  carte.on('click', e => {
    if (mode !== 1) return;
    if (wp.length >= 25) return toast('25 points maximum.');
    wp.push([e.latlng.lat, e.latlng.lng]);
    wpMk.push(L.circleMarker(e.latlng, { radius: 10, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).bindTooltip(String(wp.length), { permanent: true, direction: 'top' }).addTo(carte));
    lab();
  });
  mq.on('message', (suj, m) => {
    if (suj !== G + 'points' && suj !== G + 'parcours') return;
    const txt = m.toString();
    if (suj === G + 'points') {
      try { const l = txt ? JSON.parse(txt) : []; if (Array.isArray(l)) dessinerPts(l.filter(q => q && typeof q.lat === 'number' && typeof q.lng === 'number' && typeof q.n === 'string').slice(0, 30)); } catch (e) {}
      return;
    }
    if (!txt) { dessinerParcours(null); return; }
    try { const r = JSON.parse(txt); if (!valide(r)) return; dessinerParcours(r); if (!estAdmin()) toast('🛣️ Parcours reçu : ' + (r.km ? r.km.toFixed(1) + ' km' : 'suis la ligne verte')); } catch (e) {}
  });
  setInterval(() => {
    if (!pts.length || !maPos) badge.hidden = true;
    else {
      const e = ecart(pts, maPos), hors = e.d > 60;
      badge.hidden = false; badge.style.background = hors ? '#b91c1c' : '#166534';
      badge.textContent = hors ? '⚠️ Hors parcours ' + fm(e.d) + ' · reste ' + fm(e.reste) : '🛣️ Reste ' + fm(e.reste);
      if (!estAdmin()) {
        if (hors && !horsM) { horsM = true; toast('⚠️ Tu es hors du parcours (' + fm(e.d) + ')', true); }
        if (e.d < 40) horsM = false;
        if (e.reste < 30 && e.d < 40 && !finiM) { finiM = true; toast('🏁 Parcours terminé !'); }
      }
    }
    if (pts.length && estAdmin() && window.gensG) for (const [id, x] of window.gensG) {
      if (!x.p) continue;
      if (x.verP !== ver) { x.verP = ver; x.horsP = false; x.finiP = false; }
      const e = ecart(pts, x.p); x.parc = e;
      if (e.d > 60 && !x.horsP) { x.horsP = true; toast('⚠️ ' + x.p.nom + ' est hors parcours (' + fm(e.d) + ')', true); }
      if (e.d < 40 && x.horsP) { x.horsP = false; toast('✅ ' + x.p.nom + ' est revenu sur le parcours'); }
      if (e.reste < 30 && e.d < 40 && !x.finiP) { x.finiP = true; toast('🏁 ' + x.p.nom + ' a terminé le parcours'); }
    }
  }, 2000);

  // ---- Itinéraire à la carte (admin) ----
  el('itinMulti').onclick = () => {
    const cand = [];
    if (maPos) cand.push({ nom: '🙋 Moi', pos: [maPos.lat, maPos.lng] });
    const r = window.getRdv && window.getRdv(); if (r) cand.push({ nom: '📍 RDV', pos: [r.getLatLng().lat, r.getLatLng().lng] });
    const g = window.getRass && window.getRass(); if (g) cand.push({ nom: '🚩 Rassemblement', pos: [g.getLatLng().lat, g.getLatLng().lng] });
    window.ptsPartages.forEach(q => cand.push({ nom: '📌 ' + q.n, pos: [q.lat, q.lng] }));
    if (window.gensG) for (const [id, x] of window.gensG) if (x.p) cand.push({ nom: '👤 ' + x.p.nom, pos: [x.p.lat, x.p.lng] });
    if (cand.length < 2) return toast('Il faut au moins 2 points disponibles.');
    const ordre = [];
    el('modalTitre').textContent = '🧭 Itinéraire à la carte';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const note = document.createElement('div'); note.style.cssText = 'font-size:12px;color:#666;margin-bottom:6px';
    note.textContent = 'Touche les points dans l’ordre du trajet. Touche à nouveau pour retirer.';
    c.appendChild(note);
    const maj = () => bs.forEach((b, i) => { const k = ordre.indexOf(cand[i]); b.textContent = (k >= 0 ? (k + 1) + '. ' : '') + cand[i].nom; b.style.background = k >= 0 ? '#2563eb' : ''; });
    const bs = cand.map(o => { const b = btn(o.nom, () => { const i = ordre.indexOf(o); if (i >= 0) ordre.splice(i, 1); else if (ordre.length < 25) ordre.push(o); maj(); }); c.appendChild(b); return b; });
    const ok2 = () => ordre.length >= 2 || (toast('Choisis au moins 2 points.'), false);
    c.appendChild(btn('🧭 Tracer pour moi', async () => {
      if (!ok2()) return;
      el('modalGenerique').hidden = true;
      const P = ordre.map(o => o.pos), r = await calculParcours(P);
      if (window.itinLayer) window.itinLayer.remove();
      const fg = L.featureGroup([L.polyline(r.line, { color: '#2563eb', weight: 5, dashArray: r.route ? null : '6 8' })]);
      P.forEach((p, i) => fg.addLayer(L.circleMarker(p, { radius: 11, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip(String(i + 1), { permanent: true, direction: 'top' })));
      window.itinLayer = fg.addTo(carte); carte.fitBounds(fg.getBounds(), { padding: [40, 40] });
      const t = (r.route ? '🛣️ ' : '➖ ') + r.km.toFixed(1) + ' km' + (r.min ? ' · ~' + r.min + ' min' : '') + ' · ' + P.length + ' points';
      toast(t); el('info').textContent = t;
    }));
    c.appendChild(btn('📡 Tracer et envoyer aux membres', async () => {
      if (!ok2()) return;
      if (!mq.connected) return toast('Pas de connexion', true);
      el('modalGenerique').hidden = true;
      const P = ordre.map(o => o.pos), r = await calculParcours(P);
      mq.publish(G + 'parcours', JSON.stringify({ pts: alleger(r.line), wp: P.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]), km: r.km, min: r.min }), { retain: true });
      toast('📡 Itinéraire envoyé aux membres : ' + r.km.toFixed(1) + ' km');
    }));
    c.appendChild(btn('↺ Réinitialiser', () => { ordre.length = 0; maj(); }, true));
    el('modalGenerique').hidden = false;
  };

  // ---- Effacer les pas ----
  const effacerMes = () => { if (monTrace) monTrace.setLatLngs([]); if (anciens) anciens.setLatLngs([]); saved = []; try { localStorage.removeItem('mespas'); } catch (e) {} };
  const effacerMembre = id => { const x = window.gensG.get(id); if (!x) return; x.trace.setLatLngs([]); x.histo = []; x.dist = 0; };
  const effacerGardees = () => { window.tracesGardees.forEach(t => t.remove()); window.tracesGardees = []; };
  el('effacerMesPas').onclick = () => { if (confirm('Effacer tous tes pas ?')) { effacerMes(); toast('🧹 Tes pas sont effacés'); } };
  el('effacerPas').onclick = () => {
    el('modalTitre').textContent = '🧹 Effacer les pas';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const f = () => { el('modalGenerique').hidden = true; };
    c.appendChild(btn('🧹 Mes pas (admin)', () => { effacerMes(); f(); toast('🧹 Tes pas sont effacés'); }));
    for (const [id, x] of window.gensG) if (x.p) c.appendChild(btn('🧹 ' + x.p.nom, () => { effacerMembre(id); f(); toast('🧹 Pas de ' + x.p.nom + ' effacés'); }));
    c.appendChild(btn('🧹 Anciennes traces (membres partis)', () => { effacerGardees(); f(); toast('🧹 Anciennes traces effacées'); }));
    c.appendChild(btn('🗑 TOUT effacer', () => { if (!confirm('Effacer les pas de tout le monde ?')) return; effacerMes(); effacerGardees(); for (const id of window.gensG.keys()) effacerMembre(id); f(); toast('🗑 Tous les pas sont effacés'); }, true));
    el('modalGenerique').hidden = false;
  };

  // ---- Historique 7 jours ----
  setInterval(() => {
    if (!estAdmin()) return;
    for (const [id, x] of window.gensG) {
      if (!x.p || !x.histo.length) continue;
      try {
        const k = 'arch_' + id, a = JSON.parse(localStorage.getItem(k) || 'null') || { nom: x.p.nom, pts: [] };
        a.nom = x.p.nom; let last = a.pts[a.pts.length - 1];
        for (const p of x.histo) {
          if (last && p.t <= last.t) continue;
          if (last && carte.distance([last.lat, last.lng], [p.lat, p.lng]) < 10) continue;
          last = { lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), t: p.t }; a.pts.push(last);
        }
        a.pts = a.pts.filter(p => p.t >= Date.now() - 7 * 864e5).slice(-3000);
        localStorage.setItem(k, JSON.stringify(a));
      } catch (e) {}
    }
  }, 10000);
  const masquer = () => { if (window.histLayer) { window.histLayer.remove(); window.histLayer = null; } };
  el('histo').onclick = function ouvrir() {
    el('modalTitre').textContent = '💾 Historique (7 jours)';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const liste = Object.keys(localStorage).filter(k => k.startsWith('arch_')).map(k => { try { const a = JSON.parse(localStorage.getItem(k)); return { k, id: k.slice(5), nom: a.nom, pts: a.pts || [] }; } catch (e) { return null; } }).filter(a => a && a.pts.length);
    if (!liste.length) { c.textContent = 'Aucun historique enregistré pour le moment.'; el('modalGenerique').hidden = false; return; }
    c.appendChild(btn('🙈 Masquer les traces affichées', () => { masquer(); toast('Traces masquées'); }));
    liste.forEach(a => {
      const d = document.createElement('div'); d.style.cssText = 'border-top:1px solid #ddd;margin-top:10px;padding-top:8px';
      const t = document.createElement('div'); t.textContent = a.nom + ' · ' + a.pts.length + ' pts · ' + new Date(a.pts[0].t).toLocaleString();
      const r = document.createElement('div'); r.className = 'grille';
      r.append(
        btn('👁 Voir', () => { masquer(); window.histLayer = L.polyline(a.pts.map(p => [p.lat, p.lng]), { color: couleur(a.id), weight: 3 }).addTo(carte); carte.fitBounds(window.histLayer.getBounds(), { padding: [40, 40] }); el('modalGenerique').hidden = true; }),
        btn('📤 GPX', () => {
          const x = '<?xml version="1.0"?><gpx version="1.1" creator="localisation"><trk><trkseg>' + a.pts.map(p => '<trkpt lat="' + p.lat + '" lon="' + p.lng + '"><time>' + new Date(p.t).toISOString() + '</time></trkpt>').join('') + '</trkseg></trk></gpx>';
          const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([x])); l.download = 'trajet_' + String(a.nom).replace(/\W+/g, '_') + '.gpx'; l.click();
        }),
        btn('🗑 Effacer', () => { if (!confirm('Effacer la trace de ' + a.nom + ' ?')) return; localStorage.removeItem(a.k); effacerMembre(a.id); masquer(); toast('🗑 Trace de ' + a.nom + ' effacée'); el('histo').onclick(); }, true)
      );
      d.append(t, r); c.appendChild(d);
    });
    el('modalGenerique').hidden = false;
  };
}

// ═══ AFFICHAGES : vitesse, marqueurs, départ, anti-gel ═══
function affichages() {
  const b = document.createElement('div'); b.id = 'badgeCarte'; b.textContent = '⏳ GPS...';
  carte.getContainer().appendChild(b);
  let dern = null, v = 0, moiDep = null;
  const flag = () => L.divIcon({ className: '', html: '<div style="font-size:22px;line-height:22px">🚩</div>', iconSize: [22, 22], iconAnchor: [4, 20] });
  const dep = {};
  setInterval(() => {
    if (maPos) {
      const now = Date.now();
      if (!dern || dern.lat !== maPos.lat || dern.lng !== maPos.lng) {
        if (dern) { const dt = (now - dern.t) / 1000; if (dt > 0 && dt < 30) v = 0.5 * v + 0.5 * ((maPos.vit != null && maPos.vit >= 0) ? maPos.vit : carte.distance([dern.lat, dern.lng], [maPos.lat, maPos.lng]) / dt); }
        dern = { lat: maPos.lat, lng: maPos.lng, t: now };
      } else if (now - dern.t > 8000) v = 0;
      const k = v * 3.6, txt = modeVit(k) + ' ' + Math.round(k) + ' km/h';
      b.textContent = txt;
      try { if (monPoint) monPoint.setTooltipContent('<b>Moi</b><i>' + txt + '</i>'); } catch (e) {}
      if (!moiDep) moiDep = L.marker([maPos.lat, maPos.lng], { icon: flag(), zIndexOffset: -100 }).addTo(carte).bindTooltip('Départ · Moi · ' + new Date().toLocaleTimeString());
    }
    const g = window.gensG; if (!g) return;
    const now = Date.now();
    for (const [id, x] of g) {
      if (!x.p) continue;
      const frais = now - x.p.t < 15000, k = frais ? (x.p.vit || 0) * 3.6 : null;
      const ic = k == null ? '📡' : modeVit(k);
      x.nom.textContent = '';
      const n = document.createElement('b'); n.textContent = String(x.p.nom).slice(0, 30);
      const i2 = document.createElement('i'); i2.textContent = k == null ? '📡 —' : ic + ' ' + Math.round(k) + ' km/h';
      x.nom.append(n, i2);
      const pin = x.point.getElement() && x.point.getElement().querySelector('.pin');
      if (pin) pin.style.borderColor = k == null ? '#9ca3af' : k < 1 ? '#fff' : k < 7 ? '#22c55e' : k < 20 ? '#f59e0b' : '#ef4444';
      const h = x.histo[0];
      if (h && !dep[id]) dep[id] = L.marker([h.lat, h.lng], { icon: flag(), zIndexOffset: -100 }).addTo(carte).bindTooltip('Départ · ' + x.p.nom + ' · ' + new Date(h.t).toLocaleTimeString());
      if (!h && dep[id]) { dep[id].remove(); delete dep[id]; }
    }
    for (const id of Object.keys(dep)) if (!g.has(id)) { dep[id].remove(); delete dep[id]; }
  }, 1000);

  // anti-gel
  let verrou = null;
  const verrouiller = async () => { if (verrou || document.hidden || !estAdmin()) return; try { verrou = await navigator.wakeLock.request('screen'); verrou.onrelease = () => { verrou = null; }; } catch (e) {} };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (window.mqG && !window.mqG.connected) window.mqG.reconnect();
    verrouiller(); if (window.afficherG) window.afficherG();
    try { carte.invalidateSize(); } catch (e) {}
  });
  setInterval(verrouiller, 10000);
  setInterval(() => { if (window.afficherG && !document.hidden) window.afficherG(); }, 2000);
  setInterval(() => {
    if (veille !== undefined && !document.hidden && Date.now() - (window.gpsTs || 0) > 30000) {
      try { navigator.geolocation.clearWatch(veille); } catch (e) {}
      veille = undefined; suivreMoi();
    }
  }, 15000);
}


// ═══ RÉGLAGES DES FILTRES (curseurs) ═══
function reglagesUI(cfg, mq) {
  const G = 'suivi-groupe/' + cfg.g + '/';
  try { window.regL = JSON.parse(localStorage.getItem('regL') || '{}'); } catch (e) { window.regL = {}; }
  window.regEnv = { g: {}, i: {} };
  recalcReg(); setInterval(recalcReg, 2000);
  const DEFS = [
    ['prec', 'Seuil de précision (m)', 10, 150, 5],
    ['derive', 'Anti-dérive à l’arrêt (m)', 0, 30, 1],
    ['sens', 'Sensibilité dérive (× précision)', 0, 2, 0.1],
    ['conf', 'Positions pour confirmer un pas', 1, 5, 1],
    ['iMouv', 'Envoi en mouvement (s)', 1, 10, 1],
    ['iArret', 'Envoi à l’arrêt (s)', 2, 30, 1],
    ['kq', 'Réactivité du lissage', 1, 10, 0.5],
    ['saut', 'Anti-saut (m/s)', 10, 200, 5]
  ];
  const FAIBLE = { prec: 100, derive: 6, sens: 0.5, conf: 2, iMouv: 4, iArret: 8, kq: 4, lisse: true, saut: 80 };
  let aboFait = false;
  const abo = () => { mq.subscribe(G + 'reglages'); mq.subscribe(G + 'reglages/+'); };
  setInterval(() => { if (estAdmin() && !aboFait) { aboFait = true; abo(); } }, 1000);
  mq.on('connect', () => { if (aboFait) abo(); });
  mq.on('message', (suj, m) => {
    if (!estAdmin() || !suj.startsWith(G + 'reglages')) return;
    let r = {}; try { const t = m.toString(); r = t ? JSON.parse(t) : {}; } catch (e) { return; }
    if (suj === G + 'reglages') window.regEnv.g = r; else window.regEnv.i[suj.slice((G + 'reglages/').length)] = r;
  });
  const envoyer = (cible, obj) => {
    if (cible === 'moi') {
      window.regL = obj || {};
      try { localStorage.setItem('regL', JSON.stringify(window.regL)); } catch (e) {}
      recalcReg(); toast('⚙️ Réglages appliqués à ton téléphone'); return;
    }
    if (!window.sigPriv) return toast('❌ Reconnecte-toi en admin', true);
    mq.publish(cible === 'g' ? G + 'reglages' : G + 'reglages/' + cible, obj ? JSON.stringify(obj) : '', { retain: true });
    if (cible === 'g') window.regEnv.g = obj || {}; else window.regEnv.i[cible] = obj || {};
    toast('⚙️ Réglages envoyés');
  };
  el('reglages').onclick = () => {
    el('modalTitre').textContent = '⚙️ Réglages des filtres';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const sel = document.createElement('select');
    sel.style.cssText = 'width:100%;padding:10px;font-size:16px;margin-bottom:8px';
    const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
    opt('g', '👥 Tout le groupe'); opt('moi', '🙋 Moi (admin)');
    for (const [id, x] of (window.gensG || [])) if (x.p) opt(id, '👤 ' + x.p.nom);
    c.appendChild(sel);
    const lignes = document.createElement('div'); c.appendChild(lignes);
    const champs = {};
    const valeurs = () => { const v = sel.value; return Object.assign({}, REG_DEF, v === 'g' ? window.regEnv.g : v === 'moi' ? window.regL : (window.regEnv.i[v] || {})); };
    const remplir = v => {
      lignes.textContent = '';
      for (const d of DEFS) {
        const row = document.createElement('div'); row.style.marginTop = '8px';
        const lab = document.createElement('div'); lab.style.cssText = 'display:flex;justify-content:space-between;font-size:13px';
        const t = document.createElement('span'); t.textContent = d[1];
        const val = document.createElement('b'); val.textContent = v[d[0]];
        lab.append(t, val);
        const inp = document.createElement('input'); inp.type = 'range';
        inp.min = d[2]; inp.max = d[3]; inp.step = d[4]; inp.value = v[d[0]]; inp.style.cssText = 'padding:0;margin-top:2px';
        inp.oninput = () => { val.textContent = inp.value; };
        champs[d[0]] = inp; row.append(lab, inp); lignes.appendChild(row);
      }
      const lr = document.createElement('label'); lr.style.cssText = 'display:block;margin-top:10px;font-size:14px';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = v.lisse !== false; cb.style.cssText = 'width:auto;margin-right:8px';
      lr.append(cb, 'Lissage activé'); champs.lisse = cb; lignes.appendChild(lr);
    };
    const lire = () => { const o = {}; for (const d of DEFS) o[d[0]] = parseFloat(champs[d[0]].value); o.lisse = champs.lisse.checked; return o; };
    sel.onchange = () => remplir(valeurs()); remplir(valeurs());
    c.appendChild(btn('✔ Appliquer', () => envoyer(sel.value, lire())));
    c.appendChild(btn('📱 Téléphone faible', () => { remplir(Object.assign({}, REG_DEF, FAIBLE)); envoyer(sel.value, FAIBLE); }));
    c.appendChild(btn('↺ Valeurs par défaut', () => { envoyer(sel.value, null); remplir(REG_DEF); }, true));
    el('modalGenerique').hidden = false;
  };
}


// ═══ AUTOUR-UI : météo, lieux proches, fonds de carte (sans clé) ═══
(function () {
  const OT = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: 'OpenTopoMap' });
  const CY = L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', { maxZoom: 20, attribution: 'CyclOSM' });
  const FONDS = [['🗺 Plan', plan], ['🛰 Satellite', satellite], ['⛰ Relief', OT], ['🚲 Pistes et chemins', CY]];
  el('fond').onclick = () => {
    el('modalTitre').textContent = '🗺 Fond de carte';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    FONDS.forEach(f => c.appendChild(btn(f[0], () => {
      FONDS.forEach(g => g[1].remove()); f[1].addTo(carte);
      el('modalGenerique').hidden = true;
    })));
    el('modalGenerique').hidden = false;
  };

  const lay = L.layerGroup().addTo(carte);
  const cache = {};
  const CODES = [[0, '☀️ Ciel dégagé'], [3, '⛅ Nuageux'], [48, '🌫 Brouillard'], [67, '🌧 Pluie'], [77, '❄️ Neige'], [82, '🌦 Averses'], [99, '⛈ Orage']];
  const ciel = c => (CODES.find(x => c <= x[0]) || [0, '—'])[1];
  const TYPES = { hospital: '🏥 Hôpital', clinic: '🏥 Clinique', pharmacy: '💊 Pharmacie', police: '🚓 Police', fuel: '⛽ Station' };
  const hm = t => String(t || '').slice(11, 16);

  async function meteo(p) {
    const r = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lng +
      '&current=temperature_2m,precipitation,wind_speed_10m,weather_code&daily=sunrise,sunset&timezone=auto&forecast_days=1')).json();
    const c = r.current;
    return ciel(c.weather_code) + ' · ' + Math.round(c.temperature_2m) + ' °C · pluie ' + c.precipitation + ' mm · vent ' + Math.round(c.wind_speed_10m) + ' km/h'
      + ' · ☀️ ' + hm(r.daily.sunrise[0]) + ' → ' + hm(r.daily.sunset[0]);
  }
  async function lieux(p) {
    const q = '[out:json][timeout:20];(nwr["amenity"~"^(hospital|clinic|pharmacy|police)$"](around:3000,' + p.lat + ',' + p.lng + ');nwr["amenity"="fuel"](around:3000,' + p.lat + ',' + p.lng + '););out center tags 80;';
    const r = await (await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) })).json();
    return (r.elements || []).map(e => {
      const la = e.lat != null ? e.lat : e.center && e.center.lat, ln = e.lon != null ? e.lon : e.center && e.center.lon;
      if (la == null || ln == null) return null;
      const ty = TYPES[e.tags && e.tags.amenity] || '📍 Lieu';
      return { nom: (e.tags && e.tags.name) || ty, ty, lat: la, lng: ln, d: carte.distance([p.lat, p.lng], [la, ln]) };
    }).filter(Boolean).sort((a, b) => a.d - b.d).slice(0, 15);
  }

  function cibles() {
    const o = [];
    if (maPos) o.push({ nom: '🙋 Moi', lat: maPos.lat, lng: maPos.lng });
    if (window.gensG) for (const [id, x] of window.gensG) if (x.p) o.push({ nom: '👤 ' + x.p.nom, lat: x.p.lat, lng: x.p.lng });
    const c = carte.getCenter(); o.push({ nom: '🎯 Centre de la carte', lat: c.lat, lng: c.lng });
    return o;
  }
  async function analyser(p) {
    el('modalTitre').textContent = '🔎 Autour de ' + p.nom.replace(/^\S+\s/, '');
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const m = document.createElement('div'); m.textContent = '⏳ Météo...'; m.style.fontWeight = '700';
    const l = document.createElement('div'); l.textContent = '⏳ Lieux proches...'; l.style.marginTop = '8px';
    c.append(m, l);
    c.appendChild(btn('🧹 Effacer les marqueurs', () => { lay.clearLayers(); el('modalGenerique').hidden = true; }, true));
    el('modalGenerique').hidden = false;
    const cle = p.lat.toFixed(3) + ',' + p.lng.toFixed(3);
    const k = cache[cle];
    try { m.textContent = k && Date.now() - k.t < 120000 && k.m ? k.m : await meteo(p); } catch (e) { m.textContent = 'Météo indisponible.'; }
    let L2 = null;
    try { L2 = k && Date.now() - k.t < 120000 && k.l ? k.l : await lieux(p); } catch (e) { l.textContent = 'Lieux indisponibles (service saturé, réessaie dans une minute).'; }
    cache[cle] = { t: Date.now(), m: m.textContent.startsWith('Météo indisp') ? null : m.textContent, l: L2 };
    if (!L2) return;
    lay.clearLayers();
    l.textContent = '';
    if (!L2.length) { l.textContent = 'Aucun lieu répertorié dans 3 km (la carte OpenStreetMap est parfois incomplète ici).'; return; }
    L2.forEach(x => {
      const row = document.createElement('div'); row.style.cssText = 'padding:6px 0;border-top:1px solid #ddd';
      row.textContent = x.ty + ' · ' + x.nom + ' · ' + fm(x.d); l.appendChild(row);
      const t = document.createElement('span'); t.textContent = x.nom;
      L.circleMarker([x.lat, x.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#0ea5e9', fillOpacity: 1 }).bindTooltip(t).addTo(lay);
    });
  }
  el('autour').onclick = () => {
    el('modalTitre').textContent = '🔎 Autour de...';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    cibles().forEach(p => c.appendChild(btn(p.nom, () => analyser(p))));
    el('modalGenerique').hidden = false;
  };
})();


// ═══ ZONES-LOT1 : tracé libre, zones qualifiées, alertes, éloignement ═══
(function () {
  const COL = { interdite: '#dc2626', sure: '#16a34a', surveillee: '#f59e0b' };
  const LIB = { interdite: '🔴 Interdite', sure: '🟢 Sûre', surveillee: '🟠 Surveillée' };
  let zones = [], charge = false, seuil = 20, elo = 0;
  try { zones = JSON.parse(localStorage.getItem('zones') || '[]'); } catch (e) { zones = []; }
  try { seuil = parseInt(localStorage.getItem('zseuil') || '20', 10) || 20; elo = parseInt(localStorage.getItem('eloign') || '0', 10) || 0; } catch (e) {}
  const lay = L.layerGroup().addTo(carte);
  const sauver = () => { try { localStorage.setItem('zones', JSON.stringify(zones)); } catch (e) { toast('⚠️ Zones non sauvegardées (stockage plein)'); } };
  const dedans = (p, ring) => {
    let d = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if (((a[1] > p[1]) !== (b[1] > p[1])) && (p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0])) d = !d;
    }
    return d;
  };
  const fermer = () => { el('modalGenerique').hidden = true; };

  function dessinerZone(z) {
    const t = document.createElement('span'); t.textContent = z.nom + ' (' + (LIB[z.type] || z.type) + ')';
    const poly = L.polygon(z.pts, { color: COL[z.type] || '#555', weight: 3, fillOpacity: 0.15 }).bindTooltip(t, { sticky: true }).addTo(lay);
    poly.on('click', () => {
      if (mode) return;
      el('modalTitre').textContent = '🛡 ' + z.nom;
      const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
      const i = document.createElement('div'); i.textContent = (LIB[z.type] || z.type) + ' · ' + z.pts.length + ' points'; c.appendChild(i);
      c.appendChild(btn('🎯 Voir', () => { fermer(); carte.fitBounds(poly.getBounds(), { padding: [40, 40] }); }));
      c.appendChild(btn('🗑 Supprimer', () => { if (!confirm('Supprimer « ' + z.nom + ' » ?')) return; zones = zones.filter(q => q !== z); sauver(); redessiner(); fermer(); toast('🗑 Zone supprimée'); }, true));
      el('modalGenerique').hidden = false;
    });
  }
  function redessiner() { lay.clearLayers(); zones.forEach(dessinerZone); }

  // ---- Tracé libre au doigt ----
  let mode = false, trace = false, pts = [], live = null, lastPx = null;
  const cont = carte.getContainer();
  function ajouter(e) {
    const ll = carte.mouseEventToLatLng(e), px = carte.latLngToContainerPoint(ll);
    if (lastPx && px.distanceTo(lastPx) < 8) return;
    lastPx = px; pts.push(ll);
    if (!live) live = L.polyline([], { color: '#f59e0b', weight: 4 }).addTo(carte);
    live.setLatLngs(pts);
  }
  function sortirMode() {
    mode = false; trace = false;
    carte.dragging.enable(); carte.touchZoom.enable(); carte.doubleClickZoom.enable();
    cont.style.touchAction = '';
    el('zoneDessin').textContent = '✏️ Dessiner une zone';
  }
  cont.addEventListener('pointerdown', e => { if (!mode) return; e.preventDefault(); trace = true; pts = []; lastPx = null; if (live) { live.remove(); live = null; } ajouter(e); }, { passive: false });
  cont.addEventListener('pointermove', e => { if (mode && trace) { e.preventDefault(); ajouter(e); } }, { passive: false });
  const fin = () => {
    if (!mode || !trace) return;
    trace = false;
    const p = pts.slice(); pts = [];
    if (live) { live.remove(); live = null; }
    if (p.length < 4) { toast('Trace trop courte : dessine une boucle.'); return; }
    sortirMode();
    let r = p.map(q => [+q.lat.toFixed(6), +q.lng.toFixed(6)]);
    if (r.length > 300) { const n = r.length; r = Array.from({ length: 300 }, (_, i) => r[Math.floor(i * (n - 1) / 299)]); }
    const apercu = L.polygon(r, { color: '#f59e0b', weight: 3, dashArray: '4 6' }).addTo(carte);
    const nom = (prompt('Nom de la zone :') || '').trim().slice(0, 30);
    if (!nom) { apercu.remove(); return; }
    el('modalTitre').textContent = 'Qualité de « ' + nom + ' »';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const n2 = document.createElement('div'); n2.style.fontSize = '12px'; n2.textContent = 'Interdite : alerte à l’entrée · Sûre : alerte à la sortie · Surveillée : entrée, sortie et mouvement'; c.appendChild(n2);
    ['interdite', 'sure', 'surveillee'].forEach(t => c.appendChild(btn(LIB[t], () => {
      apercu.remove(); zones.push({ id: Date.now() + '', nom, type: t, pts: r }); sauver(); redessiner(); fermer(); toast('🛡 Zone « ' + nom + ' » créée');
    })));
    c.appendChild(btn('Annuler', () => { apercu.remove(); fermer(); }, true));
    el('modalGenerique').hidden = false;
  };
  cont.addEventListener('pointerup', fin);
  cont.addEventListener('pointercancel', fin);
  el('zoneDessin').onclick = () => {
    if (mode) { sortirMode(); return; }
    mode = true;
    carte.dragging.disable(); carte.touchZoom.disable(); carte.doubleClickZoom.disable();
    cont.style.touchAction = 'none';
    el('zoneDessin').textContent = '✖ Annuler le dessin';
    toast('✏️ Pose le doigt sur la carte et trace une boucle, puis relâche.');
  };

  // ---- Liste des zones et seuil de mouvement ----
  el('zonesListe').onclick = () => {
    el('modalTitre').textContent = '🛡 Zones (' + zones.length + ')';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const info = document.createElement('div'); info.style.marginBottom = '6px'; info.textContent = 'Seuil de mouvement dans une zone : ' + seuil + ' m'; c.appendChild(info);
    const g = document.createElement('div'); g.className = 'grille';
    [10, 20, 30].forEach(v => g.appendChild(btn(v + ' m', () => { seuil = v; try { localStorage.setItem('zseuil', String(v)); } catch (e) {} toast('Seuil de mouvement : ' + v + ' m'); fermer(); })));
    c.appendChild(g);
    zones.forEach(z => c.appendChild(btn((LIB[z.type] || '') + ' · ' + z.nom, () => { fermer(); const b = L.polygon(z.pts).getBounds(); carte.fitBounds(b, { padding: [40, 40] }); })));
    if (!zones.length) { const v = document.createElement('div'); v.textContent = 'Aucune zone. Touche « ✏️ Dessiner une zone ».'; c.appendChild(v); }
    el('modalGenerique').hidden = false;
  };

  // ---- Éloignement du groupe ----
  el('groupeAlerte').onclick = () => {
    el('modalTitre').textContent = '👥 Éloignement du groupe';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const info = document.createElement('div'); info.style.marginBottom = '6px';
    info.textContent = elo ? 'Actif : alerte au-delà de ' + elo + ' m du reste du groupe' : 'Désactivé'; c.appendChild(info);
    const g = document.createElement('div'); g.className = 'grille';
    [50, 100, 200, 500].forEach(v => g.appendChild(btn(v + ' m', () => { elo = v; try { localStorage.setItem('eloign', String(v)); } catch (e) {} toast('👥 Alerte d’éloignement : ' + v + ' m'); fermer(); })));
    c.appendChild(g);
    c.appendChild(btn('Désactiver', () => { elo = 0; try { localStorage.setItem('eloign', '0'); } catch (e) {} toast('👥 Éloignement désactivé'); fermer(); }, true));
    el('modalGenerique').hidden = false;
  };

  // ---- Surveillance (toutes les 2 s) ----
  setInterval(() => {
    if (!estAdmin()) return;
    if (!charge) { charge = true; redessiner(); }
    const g = window.gensG; if (!g) return;
    const now = Date.now();
    const vivants = [];
    for (const [id, x] of g) {
      if (!x.p || now - x.p.t > 60000) continue;
      vivants.push(x);
      const nom = String(x.p.nom), pos = [x.p.lat, x.p.lng];
      x.zst = x.zst || {}; x.zanc = x.zanc || {}; x.zlast = x.zlast || {};
      for (const z of zones) {
        const d = dedans(pos, z.pts), avait = x.zst[z.id];
        if (avait === undefined) {
          x.zst[z.id] = d;
          if (d) x.zanc[z.id] = pos;
          if (d && z.type === 'interdite') toast('⛔ ' + nom + ' est dans la zone interdite « ' + z.nom + ' »', true);
          continue;
        }
        if (d && !avait) {
          x.zanc[z.id] = pos;
          if (z.type === 'interdite') toast('⛔ ' + nom + ' est ENTRÉ en zone interdite « ' + z.nom + ' »', true);
          else toast('📍 ' + nom + ' est entré dans « ' + z.nom + ' »');
        }
        if (!d && avait) {
          if (z.type === 'sure') toast('⚠️ ' + nom + ' a QUITTÉ la zone sûre « ' + z.nom + ' »', true);
          else toast('🚪 ' + nom + ' a quitté « ' + z.nom + ' »');
        }
        x.zst[z.id] = d;
        if (d && z.type !== 'sure') {
          const a = x.zanc[z.id];
          if (!a) x.zanc[z.id] = pos;
          else {
            const dist = carte.distance(a, pos);
            if (dist > Math.max(seuil, x.p.acc || 0) && now - (x.zlast[z.id] || 0) > 60000) {
              x.zlast[z.id] = now; x.zanc[z.id] = pos;
              toast('🏃 ' + nom + ' bouge dans « ' + z.nom + ' » (' + Math.round(dist) + ' m)', z.type === 'interdite');
            }
          }
        }
      }
    }
    if (elo && vivants.length >= 3 || elo && vivants.length === 2) {
      for (const x of vivants) {
        const autres = vivants.filter(q => q !== x);
        const cx = autres.reduce((s, q) => s + q.p.lat, 0) / autres.length, cy = autres.reduce((s, q) => s + q.p.lng, 0) / autres.length;
        const d = carte.distance([x.p.lat, x.p.lng], [cx, cy]);
        if (d > elo && !x.eloigne) { x.eloigne = true; toast('👥 ' + x.p.nom + ' s’éloigne du groupe (' + Math.round(d) + ' m)', true); }
        if (d < elo * 0.8 && x.eloigne) { x.eloigne = false; toast('👥 ' + x.p.nom + ' a rejoint le groupe'); }
      }
    }
  }, 2000);
})();


// ═══ LOT2 : arrêts, reconstitution, anomalies, interception, réponse ═══
(function () {
  const lay = L.layerGroup().addTo(carte);
  const fermer = () => { el('modalGenerique').hidden = true; };
  const hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dur = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  function modal(titre) { el('modalTitre').textContent = titre; const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = ''; return c; }
  function ligne(c, txt) { const d = document.createElement('div'); d.style.cssText = 'padding:6px 0;border-top:1px solid #ddd'; d.textContent = txt; c.appendChild(d); return d; }
  const membres = () => [...(window.gensG || [])].filter(([id, x]) => x.p && x.histo && x.histo.length > 1);

  function arrets(h) {
    const out = []; let i = 0;
    while (i < h.length) {
      let j = i;
      while (j + 1 < h.length && carte.distance([h[i].lat, h[i].lng], [h[j + 1].lat, h[j + 1].lng]) <= 30) j++;
      if (h[j].t - h[i].t >= 300000) { out.push({ lat: h[i].lat, lng: h[i].lng, t0: h[i].t, t1: h[j].t }); i = j + 1; } else i++;
    }
    return out;
  }

  // ---- Arrêts ----
  el('arrets').onclick = () => {
    const c = modal('🛑 Arrêts de plus de 5 min'); lay.clearLayers();
    const m = membres(); let n = 0;
    m.forEach(([id, x]) => arrets(x.histo).forEach(a => {
      n++;
      const d = ligne(c, x.p.nom + ' · ' + hm(a.t0) + ' → ' + hm(a.t1) + ' (' + dur(a.t1 - a.t0) + ')');
      d.onclick = () => { fermer(); carte.setView([a.lat, a.lng], 18); };
      const t = document.createElement('span'); t.textContent = x.p.nom + ' · ' + dur(a.t1 - a.t0);
      L.marker([a.lat, a.lng], { icon: L.divIcon({ className: '', html: '<div style="font-size:22px">🛑</div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).bindTooltip(t).addTo(lay);
    }));
    if (!n) ligne(c, m.length ? 'Aucun arrêt de plus de 5 min depuis l’ouverture de l’appli.' : 'Pas assez de données.');
    c.appendChild(btn('🧹 Effacer les marqueurs', () => { lay.clearLayers(); fermer(); }, true));
    el('modalGenerique').hidden = false;
  };

  // ---- Reconstitution multi-membres ----
  let rec = null;
  function fermerRec() {
    if (!rec) return;
    clearInterval(rec.i); rec.panel.remove();
    Object.values(rec.marks).forEach(m => m.remove()); Object.values(rec.lines).forEach(l => l.remove());
    rec = null;
  }
  el('reconst').onclick = () => {
    fermerRec();
    const mem = membres();
    if (!mem.length) return toast('Pas assez de données à rejouer.');
    let t0 = Infinity, t1 = 0;
    mem.forEach(([id, x]) => { t0 = Math.min(t0, x.histo[0].t); t1 = Math.max(t1, x.histo[x.histo.length - 1].t); });
    if (t1 - t0 < 5000) return toast('Pas assez de durée à rejouer.');
    const marks = {}, lines = {}, idx = {};
    mem.forEach(([id, x]) => {
      const nom = document.createElement('span'); nom.textContent = x.p.nom;
      marks[id] = L.circleMarker([x.histo[0].lat, x.histo[0].lng], { radius: 9, color: '#fff', weight: 2, fillColor: couleur(id), fillOpacity: 1 }).bindTooltip(nom, { permanent: true, direction: 'top' }).addTo(carte);
      lines[id] = L.polyline([], { color: couleur(id), weight: 3 }).addTo(carte);
      idx[id] = -2;
    });
    const panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;left:10px;right:10px;bottom:70px;background:#111;color:#fff;padding:10px;border-radius:12px;z-index:9998;font-size:14px';
    const lab = document.createElement('div'); lab.style.cssText = 'text-align:center;font-weight:700';
    const sl = document.createElement('input'); sl.type = 'range'; sl.min = 0; sl.max = 1000; sl.value = 0; sl.style.cssText = 'padding:0;margin:6px 0';
    const rw = document.createElement('div'); rw.style.cssText = 'display:flex;gap:6px';
    const bP = btn('▶', () => {}); const bV = btn('×1', () => {}); const bF = btn('✖', () => fermerRec(), true);
    [bP, bV, bF].forEach(b => { b.style.marginTop = '0'; rw.appendChild(b); });
    panel.append(lab, sl, rw); document.body.appendChild(panel);
    let vit = 1, joue = false;
    const aller = T => {
      lab.textContent = '⏪ ' + new Date(T).toLocaleTimeString();
      mem.forEach(([id, x]) => {
        const hh = x.histo; let k = -1;
        for (let i = 0; i < hh.length && hh[i].t <= T; i++) k = i;
        const m = marks[id];
        if (k < 0) { m.setStyle({ opacity: 0, fillOpacity: 0 }); lines[id].setLatLngs([]); idx[id] = -1; return; }
        m.setStyle({ opacity: 1, fillOpacity: 1 }); m.setLatLng([hh[k].lat, hh[k].lng]);
        if (idx[id] !== k) { idx[id] = k; lines[id].setLatLngs(hh.slice(0, k + 1).map(p => [p.lat, p.lng])); }
      });
    };
    sl.oninput = () => aller(t0 + (t1 - t0) * sl.value / 1000);
    bP.onclick = () => { joue = !joue; bP.textContent = joue ? '⏸' : '▶'; };
    bV.onclick = () => { vit = vit === 1 ? 2 : vit === 2 ? 4 : 1; bV.textContent = '×' + vit; };
    rec = { panel, marks, lines, i: setInterval(() => {
      if (!joue) return;
      let v = parseFloat(sl.value) + 3.3 * vit;
      if (v >= 1000) { v = 1000; joue = false; bP.textContent = '▶'; }
      sl.value = v; aller(t0 + (t1 - t0) * v / 1000);
    }, 100) };
    aller(t0);
    carte.fitBounds(L.latLngBounds(mem.flatMap(([id, x]) => x.histo.map(p => [p.lat, p.lng]))), { padding: [40, 40] });
  };

  // ---- Anomalies ----
  function analyse(x) {
    const h = x.histo, r = { demi: 0, sauts: 0, vmax: 0 };
    let ref = h[0], prevB = null;
    for (let i = 1; i < h.length; i++) {
      const d = carte.distance([h[i - 1].lat, h[i - 1].lng], [h[i].lat, h[i].lng]), dt = (h[i].t - h[i - 1].t) / 1000;
      if (dt > 0) { const v = d / dt; if (v > 40) r.sauts++; else r.vmax = Math.max(r.vmax, v); }
      if (carte.distance([ref.lat, ref.lng], [h[i].lat, h[i].lng]) >= 25) {
        const b = relevement([ref.lat, ref.lng], [h[i].lat, h[i].lng]);
        if (prevB != null) { let a = Math.abs(b - prevB); if (a > 180) a = 360 - a; if (a > 150) r.demi++; }
        prevB = b; ref = h[i];
      }
    }
    r.arrets = arrets(h).length; return r;
  }
  el('anomal').onclick = () => {
    const c = modal('⚠️ Anomalies'); const m = membres();
    if (!m.length) ligne(c, 'Pas assez de données.');
    m.forEach(([id, x]) => {
      const r = analyse(x), flags = [];
      if (r.demi >= 2) flags.push('⚠️ ' + r.demi + ' demi-tours');
      if (r.sauts) flags.push('⚠️ ' + r.sauts + ' saut(s) de position impossibles');
      ligne(c, x.p.nom + ' · vmax ' + Math.round(r.vmax * 3.6) + ' km/h · ' + r.arrets + ' arrêt(s) · ' + (flags.length ? flags.join(' · ') : '✅ rien d’anormal'));
    });
    el('modalGenerique').hidden = false;
  };

  // ---- Interception (où sera-t-il dans 5 et 10 min) ----
  let intL = null;
  el('intercept').onclick = () => {
    if (intL) { intL.remove(); intL = null; return toast('🎯 Projection effacée'); }
    const x = window.adminCtl && window.adminCtl.vise(); if (!x || !x.p) return;
    const v = x.p.vit || 0;
    if (v < 0.5) return toast('🎯 ' + x.p.nom + ' est quasi immobile : pas de projection.');
    let cap = x.p.cap;
    if (cap == null) { const h = x.histo; for (let i = h.length - 2; i >= 0; i--) if (carte.distance([h[i].lat, h[i].lng], [x.p.lat, x.p.lng]) >= 10) { cap = relevement([h[i].lat, h[i].lng], [x.p.lat, x.p.lng]); break; } }
    if (cap == null) return toast('Cap inconnu : pas assez de déplacement.');
    const g = L.layerGroup();
    [[5, '#f59e0b'], [10, '#dc2626']].forEach(([mn, col]) => {
      const d = v * 60 * mn, q = destination(x.p.lat, x.p.lng, cap, d);
      g.addLayer(L.polyline([[x.p.lat, x.p.lng], q], { color: col, weight: 3, dashArray: '6 8' }));
      g.addLayer(L.circle(q, { radius: Math.max(30, d * 0.25 + (x.p.acc || 0)), color: col, weight: 2, fillOpacity: 0.1 }).bindTooltip('Dans ' + mn + ' min'));
    });
    intL = g.addTo(carte);
    toast('🎯 ' + x.p.nom + ' : projection à 5 et 10 min (cap ' + Math.round(cap) + '°, ' + Math.round(v * 3.6) + ' km/h). Touche à nouveau pour effacer.');
  };

  // ---- Temps de réponse vers un membre ----
  el('reponse').onclick = () => {
    const x = window.adminCtl && window.adminCtl.vise(); if (!x || !x.p) return;
    const c = modal('🆘 Réponse vers ' + x.p.nom);
    const eta = (d, kmh) => { const m = d * 1.3 / (kmh / 3.6) / 60; return m < 1 ? '< 1 min' : Math.round(m) + ' min'; };
    const lignes = [];
    if (maPos) lignes.push(['🙋 Toi', carte.distance([maPos.lat, maPos.lng], [x.p.lat, x.p.lng])]);
    for (const [id, y] of window.gensG) if (y !== x && y.p && Date.now() - y.p.t < 60000) lignes.push(['👤 ' + y.p.nom, carte.distance([y.p.lat, y.p.lng], [x.p.lat, x.p.lng])]);
    lignes.sort((a, b) => a[1] - b[1]);
    if (!lignes.length) ligne(c, 'Aucun autre membre actif.');
    lignes.forEach(l => ligne(c, l[0] + ' · ' + fm(l[1]) + ' · à pied ' + eta(l[1], 5) + ' · à moto ' + eta(l[1], 30)));
    const n = document.createElement('div'); n.style.cssText = 'font-size:12px;color:#666;margin-top:8px'; n.textContent = 'Estimation : distance × 1,3 pour tenir compte des routes.'; c.appendChild(n);
    el('modalGenerique').hidden = false;
  };
})();


// ═══ LOT3 : ordres préparés, export journal, accusés de réception ═══
(function () {
  const DEF = [['Repli immédiat', 'alerte'], ['Rassemblement au point de ralliement', 'msg'], ['Attente : ne bougez plus', 'msg'], ['Avancer', 'msg'], ['Rendez compte de votre situation', 'msg']];
  let ord = DEF;
  try { const o = JSON.parse(localStorage.getItem('ordres') || 'null'); if (Array.isArray(o) && o.length) ord = o; } catch (e) {}
  const sauver = () => { try { localStorage.setItem('ordres', JSON.stringify(ord)); } catch (e) {} };
  const fermer = () => { el('modalGenerique').hidden = true; };
  const acks = {};
  window.surMmsg = (d, id) => { if (typeof d.txt === 'string' && d.txt.startsWith('✅ J')) acks[id] = { nom: String(d.nom || '?'), t: Date.now() }; };

  function lune() {
    const S = 29.530588853, j = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5, p = ((j % S) + S) % S;
    const e = ['🌑 Nouvelle lune', '🌒 Premier croissant', '🌓 Premier quartier', '🌔 Gibbeuse croissante', '🌕 Pleine lune', '🌖 Gibbeuse décroissante', '🌗 Dernier quartier', '🌘 Dernier croissant'];
    return e[Math.floor(p / S * 8 + 0.5) % 8] + ' (' + Math.round((1 - Math.cos(2 * Math.PI * p / S)) / 2 * 100) + ' % éclairée)';
  }

  // ---- Ordres préparés ----
  el('ordres').onclick = function ouvrir() {
    el('modalTitre').textContent = '⚡ Ordres préparés';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const P = 'suivi-groupe/' + window.cfgG.g + '/';
    ord.forEach(o => c.appendChild(btn((o[1] === 'alerte' ? '🚨 ' : '✉️ ') + o[0], () => {
      if (!confirm('Envoyer à tout le groupe : « ' + o[0] + ' » ?')) return;
      window.mqG.publish(P + (o[1] === 'alerte' ? 'alerte' : 'msg'), o[0], { retain: false });
      toast((o[1] === 'alerte' ? '🚨 Alerte envoyée : ' : '✉️ Message envoyé : ') + o[0]); fermer();
    }, o[1] === 'alerte')));
    c.appendChild(btn('➕ Ajouter un ordre', () => {
      const t = (prompt('Texte de l’ordre :') || '').trim().slice(0, 120); if (!t) return;
      const al = confirm('Alerte rouge (plein écran) ?\nOK = alerte rouge, Annuler = simple message');
      ord = ord.concat([[t, al ? 'alerte' : 'msg']]); sauver(); ouvrir();
    }));
    c.appendChild(btn('↺ Ordres par défaut', () => { ord = DEF; sauver(); ouvrir(); }, true));
    el('modalGenerique').hidden = false;
  };

  // ---- Export du journal ----
  el('jExport').onclick = () => {
    const l = journal.map(e => new Date(e.t).toLocaleString() + ' — ' + e.txt);
    const txt = 'JOURNAL DE MISSION — ' + new Date().toLocaleString() + '\nLune : ' + lune() + '\nMembres suivis : ' + (window.gensG ? window.gensG.size : 0) + '\n\n' + (l.join('\n') || 'Aucun événement.');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
    a.download = 'journal_' + Date.now() + '.txt'; a.click();
    toast('📄 Journal exporté (' + l.length + ' lignes)');
  };

  // ---- Accusés de réception ----
  el('accuses').onclick = function ouvrir() {
    el('modalTitre').textContent = '✅ Accusés de lecture';
    const c = el('modalContenu'); c.textContent = ''; c.style.whiteSpace = '';
    const al = window.derAlerte;
    if (!al) { c.textContent = 'Aucune alerte envoyée depuis l’ouverture de l’appli.'; el('modalGenerique').hidden = false; return; }
    const t = document.createElement('div'); t.style.cssText = 'font-weight:700;margin-bottom:6px';
    t.textContent = '🚨 « ' + al.txt + ' » à ' + new Date(al.t).toLocaleTimeString(); c.appendChild(t);
    const non = [];
    for (const [id, x] of (window.gensG || [])) {
      if (!x.p) continue;
      const a = acks[id], lu = a && a.t >= al.t;
      const d = document.createElement('div'); d.style.cssText = 'padding:6px 0;border-top:1px solid #ddd';
      d.textContent = (lu ? '✅ ' : '⏳ ') + x.p.nom + (lu ? ' · lu à ' + new Date(a.t).toLocaleTimeString() : ' · pas encore lu'); c.appendChild(d);
      if (!lu) non.push(id);
    }
    if (non.length) c.appendChild(btn('🔔 Relancer les non-lus (' + non.length + ')', () => {
      const P = 'suivi-groupe/' + window.cfgG.g + '/';
      non.forEach(id => window.mqG.publish(P + 'priv/' + id, 'Merci de confirmer la lecture de l’alerte : ' + al.txt, { retain: false }));
      toast('🔔 Relance envoyée à ' + non.length + ' membre(s)'); fermer();
    }));
    c.appendChild(btn('↻ Actualiser', ouvrir));
    el('modalGenerique').hidden = false;
  };

  // ---- Branchement (attend que la connexion existe) ----
  const init = setInterval(() => {
    const mq = window.mqG, M = window.MC;
    if (!mq || !window.cfgG || !M) return;
    clearInterval(init);
    const P = 'suivi-groupe/' + window.cfgG.g + '/', p0 = mq.publish;
    mq.publish = (t, m, o, cb) => { if (t === P + 'alerte' && m) window.derAlerte = { t: Date.now(), txt: String(m) }; return p0(t, m, o, cb); };
    el('alerteOk').addEventListener('click', async () => {
      try {
        if (!mq.connected) return;
        const nom = el('nom').value.trim() || localStorage.getItem('nom') || 'Membre';
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, M.k, new TextEncoder().encode(JSON.stringify({ nom, txt: '✅ J’ai lu l’alerte', t: Date.now() }))));
        mq.publish(P + 'mmsg/' + M.moi, b64(new Uint8Array([...M.ephPub, ...iv, ...c])), { retain: false });
      } catch (e) {}
    });
  }, 500);
})();
