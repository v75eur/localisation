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
    if (nv.acc > 50) { if (maPos) maPos.acc = nv.acc; return; }
    if (pr) {
      const d = carte.distance([pr.lat, pr.lng], [nv.lat, nv.lng]);
      const dt = Math.max(1, (p.timestamp - pr.ts) / 1000);
      const bouge = (nv.vit != null && nv.vit >= 1) || d / dt >= 1;
      window.cptMouv = bouge ? (window.cptMouv || 0) + 1 : 0;
      window.mouvConfirme = window.cptMouv >= 2;
      if (d / dt > 60 || (!window.mouvConfirme && d < Math.max(10, nv.acc * 0.8))) { if (maPos) maPos.acc = nv.acc; return; }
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
  affichages();
})();

// ═══ ORDRES ADMIN SIGNÉS (ECDSA) ═══
function securiser(cfg, mq) {
  const P = 'suivi-groupe/' + cfg.g + '/';
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, HASH = { name: 'ECDSA', hash: 'SHA-256' };
  const LISTE = ['alerte', 'msg', 'rassemblement', 'chrono', 'vocal', 'rdv', 'admin', 'role', 'retirer', 'points', 'parcours'];
  const signe = s => LISTE.includes(s) || s.startsWith('priv/') || s.startsWith('photoAdmin/');
  const retenu = s => ['rassemblement', 'chrono', 'rdv', 'role', 'points', 'parcours', 'admin'].includes(s);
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

  const abo = () => ['msg', 'priv/' + moi, 'alerte', 'vocal', 'chrono', 'rassemblement', 'rdv', 'admin', 'retirer', 'photoAdmin/' + cfg.g].forEach(t => mq.subscribe(G + t));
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
    if (maPos.acc > 50) { el('etat').textContent = '🔍 Recherche GPS précis (±' + Math.round(maPos.acc) + ' m) — sors à l\'extérieur'; return; }
    const accM = Math.max(maPos.acc, 3), tNow = Date.now();
    let kf = window.kf;
    if (!kf || tNow - kf.t > 120000) {
      kf = window.kf = { lat: maPos.lat, lng: maPos.lng, v: accM * accM, t: tNow, ts: window.dernierOK && window.dernierOK.ts };
    } else {
      const q = window.mouvConfirme ? 4 : 0.3, dt = (tNow - kf.t) / 1000;
      kf.v += dt * q * q; kf.t = tNow;
      if (!window.dernierOK || kf.ts !== window.dernierOK.ts) {
        const K = kf.v / (kf.v + accM * accM);
        kf.lat += K * (maPos.lat - kf.lat); kf.lng += K * (maPos.lng - kf.lng);
        kf.v = (1 - K) * kf.v; kf.ts = window.dernierOK && window.dernierOK.ts;
      }
    }
    const lisse = { lat: kf.lat, lng: kf.lng, acc: Math.max(3, Math.min(maPos.acc, Math.sqrt(kf.v))), vit: maPos.vit, cap: maPos.cap, alt: maPos.alt };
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
    const boucle = () => { if (!actif) return; envoyer(); minuteur = setTimeout(boucle, window.mouvConfirme ? 3000 : 6000); };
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
