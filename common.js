'use strict';
const $ = id => document.getElementById(id);
const AREAS = ['熱海市', '伊東市', '伊豆市', '伊豆の国市', '沼津市', '三島市', '函南町', '清水町', '長泉町',
  '東伊豆町', '河津町', '下田市', '南伊豆町', '松崎町', '西伊豆町'];

// 文字は必ずテキストとして入れる（HTMLとして解釈させない）
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
}

function baseMap(id, options) {
  const map = L.map(id, options);
  L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
    minZoom: 8, maxZoom: 18,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
  }).addTo(map);
  return map;
}

// 検索用：全角半角・カタカナひらがな・空白の違いをなくす
const norm = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

function geoError(e) {
  if (!window.isSecureContext) return '現在地は、https:// で始まるアドレスで開いたときだけ使えます。';
  if (e && e.code === 1) return '位置情報が許可されていません。端末とブラウザの設定で、このサイトの位置情報を許可してください。';
  return '現在地を取得できませんでした。空が見える場所で、もう一度お試しください。';
}