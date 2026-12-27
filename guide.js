'use strict';
const HERE_M = 150;      // この距離以内なら「いまここ」として案内
const PAGE = 30;
let spots = [], byId = new Map(), me = null, watching = null, follow = false;
let kind = 'place', shown = PAGE, current = null, listScroll = 0;

const map = baseMap('map', { zoomControl: false, preferCanvas: true }).setView([34.93, 138.98], 10);
L.control.zoom({ position: 'bottomright', zoomInTitle: '拡大', zoomOutTitle: '縮小' }).addTo(map);
const dots = L.canvas({ tolerance: 8, padding: 0.3 });
const labels = L.layerGroup().addTo(map);
let meDot = null, meRing = null;

const dist = (a, s) => L.latLng(a).distanceTo([s.lat, s.lng]);
const fmt = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}km`;
const cover = s => s.media.find(m => m.kind === 'image');
const icon = (d, cls) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  if (cls) s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d); s.append(p); return s;
};

/* ---------- 一覧 ---------- */
function matches() {
  const words = $('q').value.trim().split(/\s+/).map(norm).filter(Boolean);
  const area = $('area').value;
  return spots.filter(s => (!area || s.area === area) && words.every(w => s.key.includes(w)))
    .map(s => ({ s, rank: words.length && words.every(w => s.nameKey.includes(w)) ? 0 : 1 }));
}

function card(s, from, big) {
  const img = cover(s);
  const meta = [s.area, from && s.lat !== null ? fmt(dist(from, s)) : ''].filter(Boolean).join('　');
  return el('a', { href: `#/spot/${s.id}`, className: big ? 'card big' : 'card' },
    img ? el('img', { src: `media/${big ? img.file : img.thumb}`, alt: '', loading: 'lazy' }) : el('span', { className: 'noimg' }),
    el('span', { className: 'txt' },
      big && el('span', { className: 'tag' }, 'いまここ'),
      el('strong', {}, s.name),
      meta && el('span', { className: 'meta' }, meta),
      el('span', { className: 'ex' }, s.description.replace(/\s+/g, ' ').slice(0, 70))));
}

function render() {
  const all = matches(), q = $('q').value.trim();
  const near0 = me && me.izu;   // 伊豆の外にいる間は、地図の中心を基準にする
  const from = near0 ? [me.lat, me.lng] : map.getCenter();
  const place = all.filter(x => x.s.lat !== null), read = all.filter(x => x.s.lat === null);
  $('tabPlace').textContent = `スポット ${place.length}`;
  $('tabRead').textContent = `読みもの ${read.length}`;
  $('tabPlace').setAttribute('aria-pressed', kind === 'place');
  $('tabRead').setAttribute('aria-pressed', kind === 'read');
  let rows;
  if (kind === 'place') {
    for (const x of place) x.d = dist(from, x.s);
    rows = place.sort((a, b) => a.rank - b.rank || a.d - b.d);
  } else {
    rows = read.sort((a, b) => a.rank - b.rank || a.s.kana.localeCompare(b.s.kana, 'ja'));
  }
  $('order').textContent = !rows.length ? '見つかりませんでした。ことばや市町を変えてお試しください。'
    : kind === 'read' ? '人物・歴史・特産などの解説（五十音順）'
    : (q ? '名前が合うものを先に、' : '') + (near0 ? '現在地から近い順' : '地図の中心から近い順');
  let near = null;
  if (near0 && me.acc <= 300 && !q) {
    for (const s of spots) {
      if (s.lat === null) continue;
      const d = dist(from, s);
      if (d <= HERE_M && (!near || d < near.d)) near = { s, d };
    }
  }
  if (near) rows = rows.filter(x => x.s !== near.s);
  $('list').replaceChildren(...rows.slice(0, shown).map(x => el('li', {}, card(x.s, near0 && from))));
  $('more').hidden = rows.length <= shown;
  $('here').replaceChildren(...(near ? [card(near.s, from, true)] : []));
  drawDots(new Set(all.map(x => x.s.id)));
}

/* ---------- 地図 ---------- */
function drawDots(ids) {
  const z = map.getZoom(), r = z < 11 ? 4 : z < 14 ? 6 : 8;
  for (const s of spots) {
    if (!s.dot) continue;
    const sel = current === s;
    if (ids && !ids.has(s.id) && !sel) { s.dot.remove(); continue; }
    s.dot.setStyle({ fillColor: sel ? '#d2452d' : '#1d6b58', radius: sel ? r + 4 : r });
    if (!map.hasLayer(s.dot)) s.dot.addTo(map);
    if (sel) s.dot.bringToFront();
  }
  drawLabels();
}

function drawLabels() {
  labels.clearLayers();
  const b = map.getBounds(), z = map.getZoom(), boxes = [];
  const list = z >= 14 ? spots.filter(s => s.dot && map.hasLayer(s.dot) && b.contains([s.lat, s.lng])) : [];
  if (current && current.dot) { list.splice(0, 0, current); }
  const done = new Set();
  for (const s of list) {
    if (done.has(s.id)) continue;
    done.add(s.id);
    // 文字どうしが重なる場合は後のものを省く
    const p = map.latLngToContainerPoint([s.lat, s.lng]);
    const text = s.name.length > 14 ? s.name.slice(0, 13) + '…' : s.name;
    const box = [p.x + 8, p.y - 11, p.x + 16 + text.length * 13, p.y + 11];
    if (boxes.some(o => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
    boxes.push(box);
    labels.addLayer(L.marker([s.lat, s.lng], {
      interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'lbl' + (s === current ? ' sel' : ''), html: el('span', {}, text), iconSize: [0, 0] }),
    }));
  }
}

/* ---------- 現在地 ---------- */
function say(text) { $('status').textContent = text; $('status').hidden = !text; }

function startLocation() {
  if (!navigator.geolocation) return say(geoError());
  follow = true;
  if (me) { map.setView([me.lat, me.lng], Math.max(map.getZoom(), 15)); return; }
  $('locate').textContent = '現在地を確認中…';
  if (watching !== null) navigator.geolocation.clearWatch(watching);
  watching = navigator.geolocation.watchPosition(onPosition, e => {
    if (me) return;            // 一時的に途切れただけなら前の位置を使い続ける
    navigator.geolocation.clearWatch(watching); watching = null;
    $('locate').textContent = '現在地を表示';
    say(geoError(e));
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
}

function onPosition(p) {
  const first = !me, before = me;
  me = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
  const at = [me.lat, me.lng];
  if (first) {
    meRing = L.circle(at, { radius: me.acc, weight: 1, color: '#1a6fd6', fillOpacity: .12, interactive: false }).addTo(map);
    meDot = L.marker(at, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: 'me', iconSize: [20, 20] }) }).addTo(map);
    $('locate').textContent = '現在地へ戻る';
  }
  meDot.setLatLng(at); meRing.setLatLng(at).setRadius(me.acc);
  const izu = me.izu = L.latLng(at).distanceTo([34.93, 138.98]) < 60000;
  say(izu ? (me.acc > 300 ? `現在地の誤差が約${fmt(me.acc)}あります。` : '')
    : 'いまは伊豆の外にいるようです。伊豆に着くと、近くのガイドが自動で表示されます。');
  if (follow && !current && izu) map.setView(at, first ? 15 : map.getZoom());
  // 数mのふらつきでは並べ直さない
  if (first || L.latLng(at).distanceTo([before.lat, before.lng]) > 5 || before.acc > 300) {
    render();
    if (current) showDistance();
  } else { me.lat = before.lat; me.lng = before.lng; }
}

/* ---------- 詳細 ---------- */
// 本文中のURLだけをリンクにする
function rich(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(/https?:\/\/[\w\-.~:/?#@!$&'*+,;=%]+/g)) {
    out.push(text.slice(at, m.index), el('a', { href: m[0], target: '_blank', rel: 'noopener' }, m[0]));
    at = m.index + m[0].length;
  }
  out.push(text.slice(at));
  return out;
}

function showDistance() {
  const d = $('dist');
  if (d && me && current.lat !== null) d.textContent = `現在地から直線で約${fmt(dist([me.lat, me.lng], current))}`;
}

function showDetail(s) {
  if (!current) listScroll = $('panel').scrollTop;
  current = s;
  const imgs = s.media.filter(m => m.kind === 'image'), vids = s.media.filter(m => m.kind === 'video');
  const tel = s.tel.normalize('NFKC').match(/0\d{1,4}[-(]?\d{1,4}[-)]?\d{3,4}/);
  const facts = [['住所', [s.zip && `〒${s.zip}`, s.address].filter(Boolean).join(' ')], ['電話', s.tel], ['FAX', s.fax],
    ['メール', s.email], ['営業時間', s.hours], ['休業日', s.closed], ['料金', s.price], ['駐車場', s.parking],
    ['ホームページ', s.url], ['備考', s.note]].filter(f => f[1]);
  const [y, mo] = s.updated_at.split('-');
  $('detail').replaceChildren(...[
    el('a', { href: '#/', className: 'btn backlink' }, '一覧へ戻る'),
    imgs.length > 0 && el('div', { className: imgs.length > 1 ? 'photosrow' : 'photosrow one', tabIndex: 0, ariaLabel: `写真 ${imgs.length}枚` },
      ...imgs.map((m, i) => el('figure', {},
        el('button', { type: 'button', onclick: () => view(m), ariaLabel: `写真${i + 1}を大きく表示` },
          el('img', { src: `media/${m.file}`, alt: m.caption || `${s.name}の写真`, loading: i ? 'lazy' : 'eager' })),
        m.caption && el('figcaption', {}, m.caption)))),
    el('h2', {}, s.name),
    s.kana && el('p', { className: 'kana' }, s.kana),
    el('p', { className: 'meta' }, s.area, ' ', el('span', { id: 'dist' })),
    el('div', { className: 'actions' },
      s.lat !== null && el('a', { className: 'btn main', target: '_blank', rel: 'noopener',
        href: `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}` }, icon('M12 2 4 21l8-4 8 4z'), 'ここへ行く'),
      tel && el('a', { className: 'btn', href: `tel:${tel[0].replace(/\D/g, '')}` }, '電話する')),
    s.description && el('div', { className: 'body' }, ...rich(s.description)),
    ...vids.map(m => el('figure', { className: 'video' },
      el('video', { src: `media/${m.file}`, controls: true, preload: 'metadata', playsInline: true }),
      m.caption && el('figcaption', {}, m.caption))),
    facts.length > 0 && el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, ...rich(v))])),
    y && el('p', { className: 'asof' }, `${y}年${Number(mo)}月時点の情報です。営業時間や料金は変わっている場合があります。`),
  ].filter(Boolean));
  $('home').hidden = true; $('detail').hidden = false;
  document.body.classList.add('reading');
  document.title = `${s.name}｜伊豆っぽ`;
  $('panel').scrollTop = 0;
  showDistance();
  map.invalidateSize({ animate: false });
  if (s.lat !== null) map.setView([s.lat, s.lng], Math.max(map.getZoom(), 15), { animate: false });
  render();
}

function showHome() {
  current = null;
  $('detail').hidden = true; $('home').hidden = false;
  document.body.classList.remove('reading');
  document.title = '伊豆っぽ｜伊豆の観光ガイド';
  map.invalidateSize({ animate: false });
  render();
  $('panel').scrollTop = listScroll;
}

function view(m) {
  const d = $('viewer'), i = d.querySelector('img');
  i.src = `media/${m.file}`; i.alt = m.caption; d.showModal();
}
$('viewer').addEventListener('click', () => $('viewer').close());

function go() {
  const m = location.hash.match(/^#\/spot\/(\d+)$/), s = m && byId.get(Number(m[1]));
  if (s) return showDetail(s);
  showHome();
  if (m) say('このスポットは現在公開されていません。');
}

/* ---------- 開始 ---------- */
const reset = () => { shown = PAGE; render(); };
$('q').addEventListener('input', () => {
  if (current) { history.pushState(null, '', '#/'); showHome(); }
  shown = PAGE;
  // 片方にしか無いときは、見つかる方を開く
  const r = matches(), p = r.filter(x => x.s.lat !== null).length;
  const word = norm($('q').value);
  const exact = r.find(x => norm(x.s.name) === word);
  if (exact) kind = exact.s.lat === null ? 'read' : 'place';
  else if (r.length && word) { if (kind === 'place' && !p) kind = 'read'; else if (kind === 'read' && p === r.length) kind = 'place'; }
  $('panel').scrollTop = 0;
  render();
});
$('area').append(...AREAS.map(a => el('option', { value: a }, a)));
$('area').addEventListener('change', () => {
  reset();
  const pts = matches().filter(x => x.s.lat !== null).map(x => [x.s.lat, x.s.lng]);
  if ($('area').value && pts.length) { follow = false; map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 }); }
});
$('tabPlace').onclick = () => { kind = 'place'; reset(); };
$('tabRead').onclick = () => { kind = 'read'; reset(); };
$('more').onclick = () => { shown += PAGE; render(); };
$('locate').onclick = startLocation;
map.on('dragstart', () => { follow = false; });
map.on('moveend', () => { if (!spots.length) return; if (!(me && me.izu) && !current && kind === 'place') render(); else drawDots(null); });
window.addEventListener('hashchange', go);

(async () => {
  try {
    const r = await fetch('data/spots.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    spots = (await r.json()).spots;
  } catch {
    say('ガイドを読み込めませんでした。通信状況を確認して、ページを開き直してください。');
    return;
  }
  for (const s of spots) {
    s.nameKey = norm(s.name + ' ' + s.kana);
    s.key = s.nameKey + norm([s.area, s.address, s.description, s.note].join(' '));
    byId.set(s.id, s);
    if (s.lat !== null) {
      s.dot = L.circleMarker([s.lat, s.lng], { renderer: dots, weight: 1.5, color: '#fff', fillOpacity: 1, radius: 4 })
        .on('click', () => { location.hash = `#/spot/${s.id}`; });
    }
  }
  go();
  // 以前に許可済みなら、開いただけで現在地を表示する
  try {
    const p = await navigator.permissions.query({ name: 'geolocation' });
    if (p.state === 'granted') startLocation();
  } catch { /* 未対応のブラウザではボタンから開始 */ }
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});