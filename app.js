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
