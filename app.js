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

// ═══ ADMIN ═══
function admin(cfg, mq) {
  const gens = window.gensG = new Map(), groupe = 'suivi-groupe/' + cfg.g + '/';
  const trajet = L.polyline([], { color: '#2563eb', weight: 5 }).addTo(carte);
  let suivi = false, priv, choisi, guide = false, zone, dehors = false, proj = false, traces = true, prox = true;
  let rdv = null, attendreRdv = false, rejeu = null, lieux = [], rassemb = null, chronoStart = null, chronoTimer = null;
  let poly = null, attendrePoly = false, polyPts = [], connexions = [], attente = false;
  const LIMITE = 120;
  const RESERVE = ['msg', 'alerte', 'priv', 'rdv', 'admin', 'chrono', 'vocal', 'retirer', 'role', 'points', 'parcours', 'rassemblement', 'dem', 'photo', 'photoAdmin', 'mmsg'];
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

  const abonner = () => ['+', 'photo/+', 'mmsg/+'].forEach(t => mq.subscribe(groupe + t));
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
        if (typeof d.txt === 'string') { toast('💬 ' + String(d.nom || 'Membre').slice(0, 30) + ' : ' + d.txt.slice(0, 200), true); journaliser('💬 ' + d.nom + ' : ' + d.txt); }
      } catch (e) {}
      return;
    }
    if (parts.length !== 1) return;
    if (RESERVE.includes(nom0)) {
      if (nom0 === 'rassemblement' && txt && !rassemb) {
        try { const r = JSON.parse(txt); rassemb = L.circleMarker([r.lat, r.lng], { radius: 14, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).addTo(carte).bindTooltip('Rassemblement', { permanent: true }); } catch (e) {}
      } else if (nom0 === 'rdv' && txt && !rdv) {
        try { const r = JSON.parse(txt); rdv = L.circleMarker([r.lat, r.lng], { radius: 12, color: '#fff', weight: 3, fillColor: '#f59e0b', fillOpacity: 1 }).addTo(carte).bindTooltip('RDV', { permanent: true }); el('rdv').textContent = 'RDV ✖'; } catch (e) {}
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
