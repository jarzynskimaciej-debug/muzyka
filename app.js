import * as K from './crypto.js?v=1.9.6';
import { createTV, castable } from './tv.js?v=1.9.6';
import { createLyrics } from './teksty.js?v=1.9.6';
import { createRazem, NEED as RZ_APK } from './razem.js?v=1.9.6';
import { createZdalnie } from './zdalnie.js?v=1.9.6';
import { APKI, DOMYSLNY, KOLEJNOSC, kroki, kodQR, wyslij } from './pobierz.js?v=1.9.6';

const VERSION = '1.9.6';
const REPO = { owner: 'jarzynskimaciej-debug', name: 'muzyka', branch: 'main' };
const API = 'https://api.github.com';
const BASE = new URL('./', location.href);
const td = new TextDecoder();
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_BIG = /FBControlTV/.test(navigator.userAgent) || new URLSearchParams(location.search).has('tv');   // aplikacja na telewizorze
let EK = null;   // ekran telewizora (ekran.js)
const IS_ANDROID = /Android/.test(navigator.userAgent);
// Aplikacja Muzyka na Androidzie: sama trzyma telewizor (most.js). Wybór telewizora to jej okno.
const IN_APK = (() => { try { if (/^android-app:\/\/pl\.fbcontrol\.muzyka/.test(document.referrer)) sessionStorage.setItem('mzk.apk', '1'); return sessionStorage.getItem('mzk.apk') === '1'; } catch { return false; } })();
// Program Muzyka na Windows (windows/Muzyka.cs): jego przyciski na podglądzie z paska zadań przysyłają prev, toggle, next.
const PROG = (window.chrome && window.chrome.webview) || null;
const WIN = !PROG && /Windows NT/.test(navigator.userAgent);   // przeglądarka na Windows: można zainstalować program
const progTv = (o) => PROG.postMessage('tv ' + JSON.stringify(o));
if (PROG) window.__port = { postMessage: (m) => PROG.postMessage('tv ' + m), onmessage: null };   // telewizor: ten sam port co w aplikacji na Androidzie (most.js)
const openPicker = (what) => {
  if (PROG) return progTv({ t: 'wybierz', co: what }); location.href = 'intent://tv/' + what + '#Intent;scheme=fbcmuzyka;package=pl.fbcontrol.muzyka;end';
};
const ACCENTS = [
  ['zloty', 'Złoty', '#dcb766'],
  ['zielony', 'Zielony', '#1ed760'],
  ['blekit', 'Błękitny', '#4cc2ff'],
  ['fiolet', 'Fioletowy', '#b38cff'],
  ['koral', 'Koralowy', '#ff7a66'],
];

// ---------------------------------------------------------------- ikony
const P = {
  play: 'M8 5.14v13.72c0 .79.87 1.27 1.54.84l10.8-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14z',
  pause: 'M6.5 4h3.2c.4 0 .8.4.8.8v14.4c0 .4-.4.8-.8.8H6.5c-.4 0-.8-.4-.8-.8V4.8c0-.4.4-.8.8-.8zm7.8 0h3.2c.4 0 .8.4.8.8v14.4c0 .4-.4.8-.8.8h-3.2c-.4 0-.8-.4-.8-.8V4.8c0-.4.4-.8.8-.8z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  prev: 'M6 6h2v12H6zm3.5 6l8.5 6V6z',
  shuffle: 'M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  repeat1: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
  vol: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  volLow: 'M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z',
  mute: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  homeO: 'M12 5.69l5 4.5V18h-2v-6H9v6H7v-7.81l5-4.5M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z',
  search: 'M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  lib: 'M4 3h2.6v18H4zm5 0h2.6v18H9zm4.9.7l2.5-.7 5 17.3-2.5.7z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  dl: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 15-5-5h3V8h4v4h3l-5 5z',
  dlO: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm1-8V7h-2v5H8l4 4 4-4h-3z',
  down: 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  queue: 'M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z',
  note: 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z',
  upload: 'M5 20h14v-2H5v2zm0-10h4v6h6v-6h4l-7-7-7 7z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  up: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
  dn: 'M20 12l-1.41-1.41L13 16.17V4h-2v12.17l-5.58-5.59L4 12l8 8 8-8z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  offline: 'M19.35 10.04A7.49 7.49 0 0 0 12 4c-1.48 0-2.85.43-4.01 1.17l1.46 1.46a5.497 5.497 0 0 1 8.05 4.87v.5H19c1.66 0 3 1.34 3 3 0 1.13-.64 2.11-1.56 2.62l1.45 1.45C23.16 18.16 24 16.68 24 15c0-2.64-2.05-4.78-4.65-4.96zM3 5.27l2.75 2.74C2.56 8.15 0 10.77 0 14c0 3.31 2.69 6 6 6h11.73l2 2L21 20.73 4.27 4 3 5.27zM7.73 10l8 8H6c-2.21 0-4-1.79-4-4s1.79-4 4-4h1.73z',
  save: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  clock: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  plAdd: 'M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z',
  playNext: 'M3 6h11v2H3zm0 4h11v2H3zm0 4h7v2H3zm13-1v-3l5 4.5-5 4.5v-3h-3v-3z',
  cloud: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM10 17l-3.5-3.5 1.41-1.41L10 14.17 15.18 9l1.41 1.41L10 17z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  share: 'M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z',
  tv: 'M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z',
  tvOn: 'M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm18-7H5v1.63c3.96 1.28 7.09 4.41 8.37 8.37H19V7zM1 10v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z',
  mic: 'M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z',
  expand: 'M10 21v-2H6.41l4.5-4.5-1.41-1.41-4.5 4.5V14H3v7h7zm4.5-10.09l4.5-4.5V10h2V3h-7v2h3.59l-4.5 4.5 1.41 1.41z',
  people: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  sync: 'M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z',
  syncOff: 'M10 6.35V4.26c-.8.21-1.55.54-2.23.96l1.46 1.46c.25-.12.5-.24.77-.33zm-7.14-.94 2.36 2.36A7.925 7.925 0 0 0 4 12c0 2.21.91 4.2 2.36 5.64L4 20h6v-6l-2.24 2.24A6.003 6.003 0 0 1 6 12c0-1 .25-1.94.68-2.77l8.08 8.08c-.25.13-.5.25-.77.34v2.09c.8-.21 1.55-.54 2.23-.96l2.36 2.36 1.27-1.27L4.14 4.14 2.86 5.41zM20 4h-6v6l2.24-2.24A6.003 6.003 0 0 1 18 12c0 1-.25 1.94-.68 2.77l1.46 1.46A7.925 7.925 0 0 0 20 12c0-2.21-.91-4.2-2.36-5.64L20 4z',
  getapp: 'M17 18H7V6h7V1H7c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2v-5h-2v2zm1-4 5-5-1.41-1.41L19 10.17V3h-2v7.17l-2.59-2.58L13 9l5 5z',
  laptop: 'M20 18c1.1 0 1.99-.9 1.99-2L22 6c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2H0v2h24v-2h-4zM4 6h16v10H4V6z',
  phone: 'M17 1.01 7 1c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM17 19H7V5h10v14z',
};
function ic(name, size = 24, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'ic ' + cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', P[name] || P.note);
  s.append(p);
  return s;
}

// ---------------------------------------------------------------- pomocnicze
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : String(kid));
  }
  return el;
}
const fmt = (s) => {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
function fmtTotal(s) {
  const m = Math.round((s || 0) / 60);
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ' godz. ' + (m % 60) + ' min';
}
function plural(n, one, few, many) {
  if (n === 1) return one;
  const d = n % 10, t = n % 100;
  return d >= 2 && d <= 4 && !(t >= 12 && t <= 14) ? few : many;
}
const utw = (n) => n + ' ' + plural(n, 'utwór', 'utwory', 'utworów');
// Data i godzina powstania utworu (w index.json pole p; gdy go brak, czas dodania).
const bornAt = (m) => S.born[m.id] || m.born || m.added || '';
const byBorn = (a, b) => String(bornAt(b)).localeCompare(String(bornAt(a)));
function bornParts(m) {
  const d = new Date(bornAt(m) || NaN); if (isNaN(d)) return null;
  const z = (n) => String(n).padStart(2, '0');
  return [z(d.getDate()) + '.' + z(d.getMonth() + 1) + '.', String(d.getFullYear()), z(d.getHours()) + ':' + z(d.getMinutes())];
}
function bornCell(m) {
  const b = bornParts(m); if (!b) return h('span', { class: 'tr-added' });
  return h('span', { class: 'tr-added', title: 'Narodziny: ' + b[0] + b[1] + ', ' + b[2] }, h('span', {}, b[0], h('span', { class: 'yy' }, b[1].slice(0, 2)), b[1].slice(2)), h('span', { class: 'hh' }, b[2]));
}
const fmtMB = (b) => (b / 1048576).toFixed(b > 104857600 ? 0 : 1).replace('.', ',') + ' MB';
const newId = () => 't' + K.hex(K.rand(5));
const newPlId = () => 'p' + K.hex(K.rand(5));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function shuffled(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function hashStr(s) { let x = 2166136261; for (const c of String(s)) { x ^= c.codePointAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }

// ---------------------------------------------------------------- IndexedDB
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('muzyka', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of ['kv', 'audio', 'cover']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
        for (const s of ['meta', 'pl']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('Baza zablokowana — zamknij inne karty z odtwarzaczem.'));
    });
  },
  run(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let out;
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('abort'));
    });
  },
  get(s, k) { return this.run(s, 'readonly', (o) => o.get(k)); },
  put(s, v, k) { return this.run(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k))); },
  del(s, k) { return this.run(s, 'readwrite', (o) => o.delete(k)); },
  all(s) { return this.run(s, 'readonly', (o) => o.getAll()); },
  keys(s) { return this.run(s, 'readonly', (o) => o.getAllKeys()); },
  clear(s) { return this.run(s, 'readwrite', (o) => o.clear()); },
};
async function putBlob(store, id, blob) {
  try { await DB.put(store, blob, id); }
  catch (e) { await DB.put(store, { buf: await blob.arrayBuffer(), type: blob.type }, id); }
}
async function getBlob(store, id) {
  const v = await DB.get(store, id);
  if (!v) return null;
  if (v instanceof Blob) return v;
  if (v.buf) return new Blob([v.buf], { type: v.type });
  return null;
}

// ---------------------------------------------------------------- stan
const S = {
  priv: null, pub: null, pubB64: '', keyinfo: null, remember: true,
  token: null,
  tracks: new Map(), pls: new Map(), cached: new Set(),
  route: { name: 'home' },
  order: [], queue: [], qi: -1, ctx: null,
  shuffle: false, repeat: 'off',
  dl: { total: 0, done: 0, failed: 0, busy: false }, dlb: new Map(),
  settings: { accent: 'zloty', autoDl: true, autoUpload: true, volume: 0.8, tvWords: true },
  films: {},
  born: {},
  fale: {},
  canVolume: true, muted: false,
  covers: new Map(), colors: new Map(),
  lastRefresh: 0, refreshErr: null,
  installPrompt: null,
  overlays: [],
  query: '', editPl: false,
};
let curId = null, curUrl = null, pre = null, seeking = false;
const audio = document.getElementById('audio');
const root = document.getElementById('app');

// ---------------------------------------------------------------- gdzie gra: to urządzenie albo telewizor
const CAST = createTV({
  razem: (o) => RZ.receive(o), known: (v) => { if (!PROG) { RZ.start(v); renderRazem(); apkKnown(v); } },
  awaria: (o) => apkAwaria(o),
  // Aplikacja na telefonie zamilkła w czasie łączenia, a telewizor gra: przejmujemy go przez łącznik zamiast otwierać wszystko od nowa.
  sam: async () => { const x = await ZD.szukaj(8000).catch(() => null); if (x && !TV.on && !RZ.on) { if (!audio.paused) audio.pause(); ZD.wejdz(x); } },
  S, headOf, toast, hold: IS_ANDROID, phoneApp: IN_APK, openPicker, library: tvLibrary, onInstall: tvInstall,
  lacznik: () => ZD.forTv(), film: (id) => S.films[id] || 0, words: () => S.settings.tvWords !== false,   // tekst piosenki na telewizorze
  kvGet: (k) => DB.get('kv', k),
  kvPut: (k, v) => DB.put('kv', v, k),
  onChange() { if (TV.on) { setLoading(TV.loading); tvSession(); } renderPlayState(); renderVolume(); renderTV(); onTime(); },
  onTime,
  // Połączono: utwór przechodzi na telewizor w tym samym miejscu. Po odświeżeniu strony (resumed) telewizor gra dalej.
  // Po zerwanym połączeniu wracamy tam, gdzie telewizor jest teraz (Chrome na Androidzie uruchamia wtedy odbiornik od nowa).
  onStart({ resumed }) {
    if (RZ.on) RZ.leave(true);
    if (ZD.on) ZD.leave('cicho');
    if (S.settings.osobno) { S.settings.osobno = false; saveSettings(); ZD.toggleSetting(); }      // wybrał telewizor, więc już nie gra osobno
    const t = audio.currentTime || 0, was = !audio.paused || zdNaTv > Date.now(), back = lost && !was ? whereNow(lost) : null;
    audio.pause(); zdNaTv = 0;
    setLost(null);
    // Na telewizorze muzyka ma grać dalej: po końcu listy telewizor sam by się rozłączył. Powtarzanie widać na przycisku i można je wyłączyć.
    if (S.repeat === 'off') { S.repeat = 'all'; saveState(); renderAll(); if (resumed) TV.repeat(); }
    if (resumed && !was) return;      // telewizor już gra naszą kolejkę — tylko przejmujemy przyciski
    if (!curId) return toast('Połączono: ' + TV.name + '. Wybierz utwór.');
    if (back && !resumed) {
      S.qi = back.qi; curId = S.queue[S.qi];
      updateMediaSession(S.tracks.get(curId)); saveState(); renderAll();
      toast('Znowu połączono: ' + TV.name);
      TV.load({ at: back.time, autoplay: back.playing });
      return;
    }
    toast(was ? 'Gra na: ' + TV.name : 'Połączono: ' + TV.name + '. Naciśnij play.');
    TV.load({ at: t, autoplay: was });
  },
  // Telewizor sam przeszedł do innego utworu.
  onTrack(id) {
    if (S.queue[S.qi] !== id) {
      let i = S.queue.indexOf(id, S.qi + 1);
      if (i < 0) i = S.queue.indexOf(id);
      if (i < 0) { i = S.qi + 1; S.queue.splice(i, 0, id); }
      S.qi = i;
    }
    if (curId === id) return;
    curId = id;
    updateMediaSession(S.tracks.get(id)); saveState(); renderAll();
  },
  // Telewizor gra inną listę niż ta tutaj (uruchomioną pilotem albo z drugiego urządzenia): przejmujemy ją, żeby „następna” znaczyło to samo.
  onQueue(ids, i, key, name, mix) {
    const id = ids[i], q = ids.filter((x) => S.tracks.has(x)); if (!q.length || !S.tracks.has(id)) return;
    if (q.join() !== S.queue.join()) {
      S.queue = q; S.shuffle = mix;
      const pl = key && S.pls.get(key); S.ctx = pl ? { type: 'pl', id: key, name: pl.name } : { type: 'all', name: name || 'Wszystkie utwory' };
      S.order = mix ? (pl ? plIds(pl) : key === 'all' ? libIds() : q.slice()) : q.slice();
    }
    S.qi = Math.max(0, q.indexOf(id, Math.max(0, i - (ids.length - q.length)))); curId = id;
    updateMediaSession(S.tracks.get(id)); saveState(); renderAll();
  },
  onFinish() { S.qi = 0; curId = S.queue[0] || curId; saveState(); renderAll(); },
  // Telewizor nie wczytał utworu (np. chwilowy brak internetu): próbujemy następnego, najwyżej 3 razy pod rząd.
  onError() {
    const now = Date.now();
    tvErr = now - tvErrAt < 60000 ? tvErr + 1 : 1; tvErrAt = now;
    if (tvErr > 3 || !S.queue.length) return toast('Telewizor nie może wczytać muzyki. Sprawdź, czy ma internet.');
    toast('Telewizor nie wczytał utworu. Gram następny.');
    S.qi = (S.qi + 1) % S.queue.length; curId = S.queue[S.qi];
    updateMediaSession(S.tracks.get(curId)); saveState(); renderAll();
    TV.load({ at: 0, autoplay: true });
  },
  // Rozłączono. Gdy to Maciej wrócił przyciskiem — gra dalej tutaj. Gdy połączenie się zerwało, telewizor zwykle gra dalej sam:
  // zostajemy na pauzie i pokazujemy pasek „Połącz”.
  onEnd({ name, time, at, playing, idle, user }) {
    setLoading(false); setMSState('paused'); msKey = '';
    if (!S.priv) return setLost(null);
    updateMediaSession(S.tracks.get(curId));
    if (odlaczam) { odlaczam = false; setLost(null); if (curId) playAt(S.qi, { autoplay: false, at: time + (playing ? Math.max(0, (Date.now() - at) / 1000) : 0) }); return renderSync(); }
    const gone = !user && !idle && curId ? { name, qi: S.qi, time, at, playing } : null;
    setLost(gone);
    if (gone) setTimeout(() => { if (!TV.on) ZD.zapytaj(); }, 800);      // telewizor może grać dalej, tylko połączenie padło: wtedy pokazujemy go przez łącznik
    if (user) toast('Odtwarzanie wróciło na to urządzenie.');
    if (curId) playAt(S.qi, { autoplay: user && playing, at: time });
  },
});
// ---- teksty piosenek
// Czas dokładny co do klatki: telewizor podaje swój raz na sekundę, resztę doliczamy.
const lyTime = () => (TV.on ? TV.time + (TV.playing && !TV.loading && !TV.idle ? Math.min(3, (Date.now() - TV.at) / 1000) : 0) : audio.currentTime) || 0;
const LY = createLyrics({
  h, ic, seekTo, time: lyTime, curId: () => curId, playing: () => isPlaying(),
  kvGet: (k) => DB.get('kv', k), kvPut: (k, v) => DB.put('kv', v, k), kvDel: (k) => DB.del('kv', k),
  title: (id) => (S.tracks.get(id) || {}).title || '', sub: (id) => (S.tracks.get(id) ? subOf(S.tracks.get(id)) : ''),
  visible: () => { const f = $('#full'); return !!f && !f.hidden; },
  onOpen: () => { document.body.classList.add('noscroll'); pushOverlay('lyr'); },
  buttons: () => [
    h('div', { class: 'full-seek' }, seekRange(), h('div', { class: 'times' }, h('span', { class: 'js-cur' }, '0:00'), h('span', { class: 'js-dur' }, '0:00'))),
    h('div', { class: 'ly-btns' },
      h('button', { class: 'iconbtn', 'aria-label': 'Poprzedni', onclick: prev }, ic('prev', 32)),
      h('button', { class: 'playbtn js-play js-pp', 'aria-label': 'Odtwórz', onclick: toggle }, ic('play', 22)),
      h('button', { class: 'iconbtn', 'aria-label': 'Następny', onclick: () => next(true) }, ic('next', 32)))],
});
// ---- wspólne słuchanie w tym samym Wi-Fi (razem.js)
let mine = null, echoOn = false, unknownAt = 0;
const deviceId = (() => { try { let d = localStorage.getItem('mzk.dev'); if (!d) localStorage.setItem('mzk.dev', (d = K.toB64u(K.rand(9)))); return d; } catch { return K.toB64u(K.rand(9)); } })();
let deviceName = 'Telefon';
try { navigator.userAgentData.getHighEntropyValues(['model']).then((u) => { if (u.model) deviceName = 'Telefon ' + u.model; }); } catch {}
const RZ = createRazem({
  dev: deviceId, toast,
  send: (o) => CAST.send(o),
  key: async () => {
    const k = (await DB.get('kv', 'key')) || JSON.parse(sessionStorage.getItem('mzk.key') || 'null');
    return k && S.priv ? K.sha256(new TextEncoder().encode('muzyka-razem|' + k.d + '|' + k.pub)) : null;
  },
  name: () => S.settings.nick || deviceName,
  title: (id) => (S.tracks.get(id) || {}).title || '',
  now: () => ({ q: S.queue, o: S.order, qi: S.qi, ctx: S.ctx, sh: S.shuffle, rep: S.repeat, id: curId, play: isPlaying(), time: lyTime(), dur: curDur(), tv: CAST.on ? CAST.name : null }),
  onNear: () => renderRazem(),
  onAsk: askRazem,
  // Zostaję gościem: moja muzyka staje, a na ekranie jest to, co gra gospodarz.
  onJoin(c) {
    if (ZD.on) ZD.leave('cicho');
    mine = { order: S.order, queue: S.queue, qi: S.qi, ctx: S.ctx, shuffle: S.shuffle, repeat: S.repeat, id: curId };
    audio.pause(); setLost(null);
    if (CAST.on) CAST.stop();
    document.body.classList.add('gosc');
    closeSheet(); renderRazem();
    toast('Słuchacie razem. Gra: ' + c.name);
  },
  onLeave(c, why) {
    if (mine) { Object.assign(S, { order: mine.order, queue: mine.queue, qi: mine.qi, ctx: mine.ctx, shuffle: mine.shuffle, repeat: mine.repeat }); if (why !== 'cicho' || !CAST.on) curId = mine.id; mine = null; }
    document.body.classList.remove('gosc');
    echo(); setMSState('paused'); msKey = '';
    if (why !== 'cicho') { renderAll(); toast(why === 'zerwane' ? 'Połączenie z: ' + c.name + ' się urwało.' : why === 'koniec' ? c.name + ' kończy wspólne słuchanie.' : 'Koniec wspólnego słuchania.'); }
    renderRazem();
  },
  onGuests(c, came) { toast(came ? c.name + ' słucha razem z Tobą.' : c.name + ' już nie słucha.'); renderRazem(); },
  onState: showOther,
  onChange() { renderPlayState(); renderTV(); onTime(); echo(); },
  onTime: () => { onTime(); echo(); },
  run: runFor,
});
// Na ekranie jest to, co gra gdzie indziej: u gospodarza (razem.js) albo na moim drugim urządzeniu (zdalnie.js).
function showOther(s) {
    const has = (id) => S.tracks.has(id), q = (s.q || []).filter(has), same = q.length === S.queue.length && q.every((x, i) => x === S.queue[i]) && curId === s.id && S.shuffle === !!s.sh && S.repeat === s.rep;
    S.queue = q; S.order = (s.o || []).filter(has); S.ctx = s.ctx || null; S.shuffle = !!s.sh; S.repeat = s.rep || 'off';
    S.qi = S.queue[s.qi] === s.id ? s.qi : Math.max(0, S.queue.indexOf(s.id));
    if (s.id && !has(s.id)) { if (Date.now() - unknownAt > 20000) { unknownAt = Date.now(); refresh(); } }
    else curId = s.id;
    if (same) { renderPlayState(); renderTV(); onTime(); } else renderAll();
    echo();
}
// ---- moje pozostałe urządzenia (zdalnie.js): laptop gra, telefon po otwarciu pokazuje ten sam utwór i nim steruje
let zdMine = null, zdTu = false, zdNaTv = 0;      // co było tutaj; wybrano już „graj tam”; przejście na telewizor
const zdName = () => (S.settings.devName || '').trim() || (PC ? 'Komputer' : IS_IOS ? 'iPhone' : 'Telefon');
let zdLast = null;
function zdFill(s, brak, n) { if (brak > 0 && n < 240) setTimeout(() => { if (!ZD.on || zdLast !== s) return; const jest = s.q.filter((x) => S.tracks.has(x)).length; if (jest > S.queue.length) showOther(s); zdFill(s, s.q.length - jest, n + 1); }, n < 40 ? 400 : 3000); }
const zdHidden = (d) => (S.settings.obce || []).includes(d);
const ZD = createZdalnie({
  dev: deviceId, name: zdName, hidden: zdHidden, person: () => (S.settings.nick || '').trim().toLowerCase(),
  key: async () => {
    const k = (await DB.get('kv', 'key')) || JSON.parse(sessionStorage.getItem('mzk.key') || 'null');
    return k && S.priv ? K.sha256(new TextEncoder().encode('muzyka-zdalnie|' + k.d + '|' + k.pub)) : null;
  },
  on: () => !!S.priv && !IS_BIG && !S.pendingCode && S.settings.zdalnie !== false && !S.settings.osobno,
  mine: () => !RZ.on,
  onNear: () => renderSync(),
  busy: () => !audio.paused || CAST.on || RZ.on || RZ.guests.size > 0,
  now: () => ({ q: S.queue, o: S.order, qi: S.qi, ctx: S.ctx, sh: S.shuffle, rep: S.repeat, id: curId, play: isPlaying(), time: lyTime(), dur: curDur(), tv: CAST.on ? CAST.name : null, kind: PC ? 'pc' : 'tel' }),
  onJoin(c) {
    zdMine = { order: S.order, queue: S.queue, qi: S.qi, ctx: S.ctx, shuffle: S.shuffle, repeat: S.repeat, id: curId };
    zdTu = false; setLost(null);
    document.body.classList.add('gosc');
    toast('Zsynchronizowano z: ' + (ZD.tv || c.name));
  },
  onSwitch() { zdTu = false; renderSync(); },
  onLeave(c, why) {
    document.body.classList.remove('gosc'); zdTu = false;
    const m = zdMine; zdMine = null; setTimeout(renderSync, 0);
    if (why === 'biore' || !m) return;
    const { id, ...rest } = m; Object.assign(S, rest); curId = id;
    if (!$('#main')) return;
    renderAll();
    if (why === 'zerwane') toast('Brak odpowiedzi z: ' + c.name + '.');
  },
  // Świeżo zalogowany telefon dopiero wczytuje listę utworów: dorysowujemy, gdy się pojawią.
  onState(s) { zdLast = s; showOther(s); zdFill(s, s.q.length - S.queue.length, 0); },
  onChange() { renderPlayState(); renderTV(); onTime(); },
  onTime: () => onTime(),
  opis: () => (IN_APK ? apkOpis() : 'Muzyka ' + VERSION),
  onAlien(d) { S.settings.obce = [...new Set([...(S.settings.obce || []), d])]; saveSettings(); },
  run(m, c) { if (m.c === 'graj' && !m.v && isPlaying()) toast((c.name || 'Inne urządzenie') + ': muzyka zatrzymana'); runFor(m, c); },
});
// „Graj tutaj”: tam cisza, a tu gra dalej ten sam utwór od tego samego miejsca.
async function zdTake(autoplay = true) {
  const id = curId, t = ZD.time;
  if (ZD.playing) ZD.play(false);
  ZD.leave('biore');
  if (!id) return renderAll();
  await playAt(S.qi, { autoplay, at: t });
}
const zdIcon = () => (ZD.tv || ZD.kind() === 'tv' ? 'tvOn' : ZD.kind() === 'pc' ? 'laptop' : 'phone');
const zdHere = () => (PC ? 'na tym komputerze' : 'na tym telefonie');
function zdSheet() {
  sheet('Gra na: ' + (ZD.tv || ZD.name), h('div', { class: 'acts' },
    act(ZD.playing ? 'pause' : 'play', ZD.playing ? 'Zatrzymaj' : 'Graj dalej', () => toggle()),
    act(PC ? 'laptop' : 'phone', 'Przenieś muzykę tutaj, graj ' + zdHere(), () => zdTake()),
    act('sync', 'Odłącz, graj osobno ' + zdHere() + ' (tam gra dalej)', odlacz),
    ZD.tv || ZD.kind() === 'tv' ? null : act('tv', 'Przenieś na telewizor', async () => { await zdTake(false); zdNaTv = Date.now() + 90000; openTV(); }),
    act('close', 'To nie moje urządzenie, nie pokazuj', () => { ZD.alien(); toast('Ukryte. Przywrócisz je w Ustawieniach.'); }),
    h('p', { class: 'sheet-note' }, (ZD.tv ? 'Telewizorem steruje: ' + ZD.name + '. ' : '') + 'Przyciski w odtwarzaczu działają teraz na tamtym urządzeniu.')));
}
// Nowa piosenka wybrana, gdy gra inne urządzenie: raz pytamy, gdzie ma zagrać.
function zdWhere(go) {
  sheet('Gdzie zagrać?', h('div', { class: 'acts' },
    act(zdIcon(), 'Tam, gdzie teraz: ' + (ZD.tv || ZD.name), () => { zdTu = true; go(); }),
    act(PC ? 'laptop' : 'phone', (PC ? 'Na tym komputerze' : 'Na tym telefonie') + ' (tam gra dalej)', () => { odlacz(true); go(); })));
}
// ---- „Synchronizuj” i „Odłącz” (30.12.2026: „jeśli będę jechał autem i chciał posłuchać muzyki w telefonie, gdy żona będzie chciała w domu”)
// Odłączone urządzenie (S.settings.osobno) nikogo nie śledzi, nikt nie śledzi jego, a tamto gra dalej bez przerwy.
let odlaczam = false;
async function odlacz(cicho) {
  const gdzie = ZD.on ? ZD.tv || ZD.name : TV.on ? TV.name : '';
  S.settings.osobno = true; saveSettings();
  if (RZ.on) RZ.leave();
  else if (ZD.on) {
    const id = curId, t = ZD.time;
    ZD.leave('biore'); if (id && cicho !== true) await playAt(S.qi, { autoplay: false, at: t }); else if (!id) renderAll();
  } else if (CAST.on) { odlaczam = true; CAST.odlacz(); }
  setLost(null); ZD.toggleSetting(); renderSync();
  toast(gdzie ? 'Odłączono. ' + (PC ? 'Ten komputer' : 'Ten telefon') + ' gra osobno, a ' + gdzie + ' gra dalej.' : (PC ? 'Ten komputer' : 'Ten telefon') + ' gra teraz osobno.');
}
let syncTrwa = false;
async function synchronizuj() {
  if (syncTrwa) return;
  if (!navigator.onLine) return toast('Do synchronizacji potrzebny jest internet.');
  if (S.settings.osobno || S.settings.zdalnie === false) { S.settings.osobno = false; S.settings.zdalnie = true; saveSettings(); }
  syncTrwa = true; renderSync();
  const x = await ZD.szukaj().catch((e) => { console.warn('synchronizacja', e); return null; });
  syncTrwa = false;
  if (x && !CAST.on && !RZ.on) { if (!audio.paused) audio.pause(); if (!ZD.on) ZD.wejdz(x); return renderSync(); }
  renderSync();
  if (TV.on) return;
  sheet('Nic innego teraz nie gra', h('div', { class: 'prompt' },
    h('p', {}, 'Nie słyszę żadnego innego urządzenia z Muzyką. Gdy tylko coś zagra, pojawi się tutaj samo.'),
    h('p', {}, 'Telewizor gra, a tu go nie ma? Połącz się z nim raz w domowym Wi-Fi. Potem sam będzie mówił, co gra.'),
    h('div', { class: 'row-btns end' }, h('button', { class: 'pill ghost sm', onclick: () => closeSheet() }, 'Zamknij'), h('button', { class: 'pill sm', onclick: () => { closeSheet(); setTimeout(openTV, 60); } }, ic('tv', 18), 'Połącz z telewizorem'))));
}
// Pasek nad odtwarzaczem w telefonie, przycisk na laptopie i w pełnym ekranie.
function renderSync() {
  const el = $('#sync'); if (!el || EK) return;
  const on = TV.on, obok = !on && !S.settings.osobno ? (ZD.others()[0] || {}).m : null, gra = obok && obok.s.play ? obok : null;
  const t = gra ? (S.tracks.get(gra.s.id) || {}).title : '', nazwa = gra ? gra.s.tv || gra.n : '';
  const key = [on, on && tvLabel(), S.settings.osobno, t, nazwa, syncTrwa, !!lost, !!curId].join('|');
  if (key !== renderSync.k) {
    renderSync.k = key;
    const widac = !lost && !!curId && (on || S.settings.osobno || !!gra || syncTrwa);
    el.hidden = !widac; document.body.classList.toggle('z-sync', widac);
    el.classList.toggle('on', on);
    el.replaceChildren(ic(on ? 'sync' : 'syncOff', 18), h('span', {}, on ? tvLabel() : syncTrwa ? 'Szukam, co gra…' : S.settings.osobno ? (PC ? 'Ten komputer gra osobno' : 'Ten telefon gra osobno') : [h('b', {}, nazwa), ' gra: ' + (t || 'inny utwór')]),
      h('button', { class: 'pill sm' + (on ? ' ghost' : ''), disabled: syncTrwa, onclick: on ? () => odlacz() : synchronizuj }, on ? 'Odłącz' : 'Synchronizuj'));
  }
  for (const b of $$('.js-sync')) { b.classList.toggle('acc', on); b.disabled = syncTrwa; const x = on ? 'Odłącz, graj osobno' : 'Synchronizuj z innym urządzeniem'; b.title = x; b.setAttribute('aria-label', x); b.replaceChildren(ic(on ? 'sync' : 'syncOff', 20), h('span', {}, on ? 'Odłącz' : syncTrwa ? 'Szukam…' : 'Synchronizuj')); }
}
const syncKlik = (e) => { e.stopPropagation(); if (TV.on) odlacz(); else synchronizuj(); };
// Ruch gościa wykonany u gospodarza.
function runFor(m, c) {
  const has = (id) => typeof id === 'string' && S.tracks.has(id);
  if (m.c === 'graj') { if (isPlaying() !== !!m.v) toggle(); }
  else if (m.c === 'przewin') seekTo(Number(m.v) || 0);
  else if (m.c === 'skocz') { const i = S.queue[m.qi] === m.id ? m.qi : S.queue.indexOf(m.id); if (i >= 0) playAt(i); }
  else if (m.c === 'lista' || m.c === 'kolejka') {
    const q = (m.q || []).filter(has), id = (m.q || [])[m.qi];
    if (!q.length) return;
    const fresh = q.filter((x) => !S.queue.includes(x));
    S.queue = q; S.order = (m.o || []).filter(has); S.shuffle = !!m.sh; if (['off', 'all', 'one'].includes(m.rep)) S.repeat = m.rep;
    if (pre) { URL.revokeObjectURL(pre.url); pre = null; }
    if (m.c === 'lista') {
      S.ctx = m.ctx && typeof m.ctx.name === 'string' ? { type: String(m.ctx.type), id: m.ctx.id, name: m.ctx.name.slice(0, 80) } : null;
      toast(c.name + ' włącza: „' + (S.tracks.get(id) || {}).title + '”');
      playAt(Math.max(0, q.indexOf(id)), { autoplay: m.autoplay !== false, at: Number(m.at) || 0, fresh: true });
    } else {
      S.qi = q[m.qi] === curId ? m.qi : Math.max(0, q.indexOf(curId));
      if (CAST.on) { CAST.sync(); CAST.repeat(); }
      if (fresh.length === 1) toast(c.name + ' dodaje: „' + S.tracks.get(fresh[0]).title + '”');
      prepareNext(); saveState(); renderAll();
    }
  }
}
// „Graj też na tym telefonie”: gość odtwarza u siebie to samo, równo z gospodarzem.
const echoEl = new Audio(); let echoId = null, echoBusy = false;
async function echo() {
  if (!RZ.on || !echoOn || !curId) { if (echoId || !echoEl.paused) { echoEl.pause(); echoId = null; } return; }
  if (echoBusy) return;
  echoBusy = true;
  try {
    const id = curId;
    if (echoId !== id) {
      const blob = (await getBlob('audio', id)) || (await fetchAudio(id).catch(() => null));
      if (!blob || id !== curId || !RZ.on) return;
      if (echoEl.src) URL.revokeObjectURL(echoEl.src);
      echoId = id; echoEl.src = URL.createObjectURL(blob);
    }
    if (!RZ.playing) return void echoEl.pause();
    if (echoEl.paused) { echoEl.currentTime = RZ.now(); await echoEl.play(); }
    const d = echoEl.currentTime - RZ.now();
    if (Math.abs(d) > 0.35) { echoEl.currentTime = RZ.now() + 0.06; echoEl.playbackRate = 1; }
    else echoEl.playbackRate = Math.abs(d) > 0.025 ? 1 - Math.max(-0.04, Math.min(0.04, d / 2)) : 1;
  } catch (e) { console.warn('razem dźwięk', e); }
  finally { echoBusy = false; }
}
// Dla reszty kodu „telewizor” to albo prawdziwy telewizor, albo telefon gospodarza, u którego gra muzyka.
const RZ_AS_TV = new Set(['on', 'playing', 'loading', 'time', 'at', 'idle', 'name', 'duration', 'volume', 'muted', 'canVolume', 'linking', 'load', 'sync', 'repeat', 'hasMedia', 'play', 'seek', 'jump', 'setVolume', 'mute', 'stop']);
const TV = new Proxy(CAST, { get: (t, k) => (!RZ_AS_TV.has(k) ? t : RZ.on ? RZ : ZD.on ? ZD : t)[k] });
// ---- zerwane połączenie z telewizorem
const LOST_MAX = 3 * 3600e3;
let lost = null, msKey = '', tvErr = 0, tvErrAt = 0, oldAsked = false;
function setLost(x) {
  lost = x;
  tvNote(x);
  renderLost();
}
// Notatka na dysku: gdy system zamknie aplikację w tle, po otwarciu wiemy, że telewizor gra.
function tvNote(x) { try { if (x) localStorage.setItem('mzk.tv', JSON.stringify(x)); else localStorage.removeItem('mzk.tv'); } catch {} }
function tvNow() { return !RZ.on && !ZD.on && TV.on && !TV.idle && curId ? { name: TV.name, qi: S.qi, time: TV.time, at: TV.at, playing: TV.playing } : null; }
// Gdzie telewizor powinien być teraz: liczymy od ostatniej znanej chwili przez kolejne utwory.
function whereNow(x) {
  let qi = Math.max(0, Math.min(x.qi, S.queue.length - 1)), t = x.time || 0;
  if (!x.playing) return { qi, time: t, playing: false };
  t += Math.max(0, (Date.now() - x.at) / 1000);
  for (let i = 0; i < 5000; i++) {
    const m = S.tracks.get(S.queue[qi]), d = m && m.duration;
    if (!d) return { qi, time: 0, playing: true };
    if (t < d - 1) return { qi, time: t, playing: true };
    t = Math.max(0, t - d);
    if (S.repeat === 'one') continue;
    if (qi + 1 < S.queue.length) qi += 1; else if (S.repeat === 'all') qi = 0; else return null;   // kolejka się skończyła
  }
  return null;
}
function renderLost() {
  const el = $('#tvlost');
  if (!el) return;
  el.hidden = !lost;
  if (lost) el.replaceChildren(
    h('span', {}, 'Brak połączenia z: ', h('b', {}, lost.name || 'telewizor')),
    h('button', { class: 'pill sm', onclick: openTV }, 'Połącz'),
    h('button', { class: 'iconbtn', 'aria-label': 'Zamknij', onclick: () => setLost(null) }, ic('close', 20)));
  renderTV();
}
// Po otwarciu aplikacji: Chrome próbuje wrócić sam; gdy się nie uda, pokazujemy pasek.
async function tvReturn() {
  if (S.settings.osobno) { tvNote(null); return void setTimeout(() => { if (S.priv) TV.boot(); }, 2500); }      // gra osobno: telewizora sam nie szuka
  let x = null;
  try { x = JSON.parse(localStorage.getItem('mzk.tv') || 'null'); } catch {}
  if (!x || Date.now() - x.at > LOST_MAX || !S.queue.length || !whereNow(x)) { tvNote(null); return void setTimeout(() => { if (S.priv) TV.boot(); }, 2500); }
  await TV.boot();
  for (let i = 0; i < 25 && !TV.on; i++) await sleep(200);
  if (!TV.on && S.priv && audio.paused) setLost(x);
}
// Ekran blokady, gdy gra telewizor
function tvSession() {
  const k = [curId, TV.playing, TV.name].join('|');
  if (k === msKey) return;
  msKey = k;
  updateMediaSession(S.tracks.get(curId));
  setMSState(TV.playing ? 'playing' : 'paused');
  tvNote(tvNow());
}
const isPlaying = () => (TV.on ? TV.playing : !audio.paused && !!audio.src);
const curTime = () => (TV.on ? TV.time : audio.currentTime) || 0;
const curDur = () => { const d = TV.on ? TV.duration : audio.duration; return d && isFinite(d) ? d : (S.tracks.get(curId) || {}).duration || 0; };
function seekTo(t) {
  setTimeout(() => { RZ.changed(); ZD.changed(); }, 0);
  t = Math.max(0, Math.min(t, curDur() || t));
  if (TV.on) TV.seek(t); else { try { audio.currentTime = t; } catch {} }
  onTime();
}

function loadSettings() {
  try { Object.assign(S.settings, JSON.parse(localStorage.getItem('mzk.settings') || '{}')); } catch {}
}
function saveSettings() { try { localStorage.setItem('mzk.settings', JSON.stringify(S.settings)); } catch {} }
function accentHex() { return (ACCENTS.find((a) => a[0] === S.settings.accent) || ACCENTS[0])[2]; }
function applyAccent() {
  document.documentElement.style.setProperty('--accent', accentHex());
}
function saveState() {
  if (RZ.on || ZD.on) return;      // na ekranie jest kolejka z innego urządzenia
  try {
    localStorage.setItem('mzk.player', JSON.stringify({ order: S.order, queue: S.queue, qi: S.qi, ctx: S.ctx, shuffle: S.shuffle, repeat: S.repeat, t: curTime() }));
  } catch {}
}
function loadState() {
  try {
    const p = JSON.parse(localStorage.getItem('mzk.player') || 'null');
    if (!p) return null;
    S.order = (p.order || []).filter((id) => S.tracks.has(id));
    S.queue = (p.queue || []).filter((id) => S.tracks.has(id));
    S.qi = Math.min(Math.max(0, p.qi | 0), S.queue.length - 1);
    S.ctx = p.ctx || null; S.shuffle = !!p.shuffle; S.repeat = p.repeat || 'off';
    return p;
  } catch { return null; }
}

// ---------------------------------------------------------------- serwer (GitHub Pages + API)
const dataUrl = (path) => new URL('data/' + path, BASE).href;
async function getPages(path, { fresh = false, bin = false, prog = null } = {}) {
  const r = await fetch(dataUrl(path) + (fresh ? '?t=' + Date.now() : ''), { cache: fresh ? 'no-store' : 'default' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Serwer odpowiedział ' + r.status);
  if (bin && prog && r.body) {   // duży plik: licz bajty, żeby pasek szedł płynnie
    const rd = r.body.getReader(), cz = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; cz.push(value); n += value.length; prog(n); }
    const u = new Uint8Array(n); let o = 0; for (const c of cz) { u.set(c, o); o += c.length; }
    return u;
  }
  return bin ? new Uint8Array(await r.arrayBuffer()) : r.json();
}
const rp = (p) => `/repos/${REPO.owner}/${REPO.name}${p}`;
async function gh(method, path, body, { raw = false, ok = [], token = S.token } = {}) {
  const r = await fetch(API + path, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok && !ok.includes(r.status)) {
    let msg = '';
    try { msg = (await r.json()).message || ''; } catch {}
    const e = new Error('GitHub ' + r.status + (msg ? ': ' + msg : ''));
    e.status = r.status;
    throw e;
  }
  return r;
}
async function ghFile(path, ref = REPO.branch) {
  const r = await gh('GET', rp(`/contents/${path}?ref=${ref}`), null, { raw: true, ok: [404] });
  if (r.status === 404) return null;
  return new Uint8Array(await r.arrayBuffer());
}
async function readIndex() {
  if (S.token) {
    try { const u = await ghFile('data/index.json'); if (u) return normIndex(JSON.parse(td.decode(u))); } catch (e) { console.warn('index api', e); }
  }
  return normIndex(await getPages('index.json', { fresh: true }));
}
function normIndex(i) { i = i || {}; return { v: 1, tracks: i.tracks || [], playlists: i.playlists || [], queue: i.queue || [] }; }
async function readData(path, { fresh = false, prog = null } = {}) {
  let err = null;
  try { const u = await getPages(path, { fresh, bin: true, prog }); if (u) return u; } catch (e) { err = e; }
  if (S.token) { const u = await ghFile('data/' + path); if (u) return u; }
  if (err) throw err;
  return null;
}
// Pierwsze 81 B zaszyfrowanego pliku — tyle wystarczy, żeby policzyć klucz do tego jednego pliku (dla telewizora).
async function headOf(path) {
  // no-store: Chrome potrafi oddać z pamięci ucięty kawałek (66 B zamiast 81), a wtedy nie da się policzyć klucza
  const r = await fetch(dataUrl(path), { headers: { Range: 'bytes=0-80' }, cache: 'no-store' });
  if (!r.ok) throw new Error('Serwer odpowiedział ' + r.status);
  const rd = r.body.getReader();
  let u = new Uint8Array(0);
  while (u.length < 81) { const { done, value } = await rd.read(); if (done) break; u = K.concat(u, value); }
  rd.cancel().catch(() => {});
  return u.slice(0, 81);
}
// Jeden commit z wieloma plikami (Git Data API); index.json zmieniany funkcją `mut` na świeżej wersji.
async function commitFiles(files, mut, message) {
  const blobs = [];
  for (const f of files) {
    if (!f.data) continue;
    const r = await gh('POST', rp('/git/blobs'), { content: K.toB64(f.data), encoding: 'base64' });
    blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: (await r.json()).sha });
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const head = (await (await gh('GET', rp(`/git/ref/heads/${REPO.branch}`))).json()).object.sha;
    const base = (await (await gh('GET', rp(`/git/commits/${head}`))).json()).tree.sha;
    const tree = [...blobs, ...files.filter((f) => !f.data).map((f) => ({ path: f.path, mode: '100644', type: 'blob', sha: null }))];
    if (mut) {
      const cur = await ghFile('data/index.json', head);
      const idx = mut(normIndex(cur ? JSON.parse(td.decode(cur)) : null));
      const r = await gh('POST', rp('/git/blobs'), { content: JSON.stringify(idx, null, 1), encoding: 'utf-8' });
      tree.push({ path: 'data/index.json', mode: '100644', type: 'blob', sha: (await r.json()).sha });
    }
    const t = await (await gh('POST', rp('/git/trees'), { base_tree: base, tree })).json();
    const c = await (await gh('POST', rp('/git/commits'), { message, tree: t.sha, parents: [head] })).json();
    const u = await gh('PATCH', rp(`/git/refs/heads/${REPO.branch}`), { sha: c.sha, force: false }, { ok: [409, 422] });
    if (u.ok) return c.sha;
    await sleep(600 + attempt * 700);
  }
  throw new Error('Nie udało się zapisać zmian (konflikt). Spróbuj ponownie.');
}

// ---------------------------------------------------------------- klucze
async function useKey(saved) {
  S.pub = K.fromB64(saved.pub);
  S.pubB64 = saved.pub;
  S.priv = await K.importPrivate(K.fromB64(saved.d), S.pub);
}
async function wipeLocal() {
  for (const s of ['meta', 'audio', 'cover', 'pl']) await DB.clear(s);
  for (const k of ['key', 'pending', 'keyinfo', 'qdone', 'tvkeys']) await DB.del('kv', k);
  TV.forget();
  try { sessionStorage.removeItem('mzk.key'); localStorage.removeItem('mzk.player'); } catch {}
  for (const u of S.covers.values()) URL.revokeObjectURL(u);
  S.covers.clear(); S.colors.clear(); S.tracks.clear(); S.pls.clear(); S.cached.clear();
}

// ---------------------------------------------------------------- start
boot().catch(fatal);

async function bigScreen() {
  const { createEkran } = await import('./ekran.js?v=' + VERSION);
  EK = createEkran({ S, h, ic, fmt, toast, base: BASE, coverUrl, colorOf, subOf, libIds, playlists, plIds, startList, toggle, next, prev, seekTo, curTime, curDur, isPlaying, curId: () => curId,
    gateError: (t) => { const e = $('.gate-err'); if (e) e.textContent = t; } });
}
async function boot() {
  loadSettings();
  if (IS_BIG) { await bigScreen(); }
  applyAccent();
  S.canVolume = detectVolume();
  try { await DB.open(); } catch (e) { return fatal(new Error('Ta przeglądarka nie pozwala zapisywać danych (może tryb prywatny). ' + (e.message || ''))); }
  registerSW();
  addEventListener('online', () => { renderStatus(); if (S.priv) { refresh(); queueDownloads(); } });
  addEventListener('offline', renderStatus);
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installPrompt = e; });
  document.addEventListener('visibilitychange', () => {
    RZ.setVisible(document.visibilityState === 'visible' && S.settings.razem !== false);
    ZD.setVisible(document.visibilityState === 'visible');
    if (document.visibilityState === 'visible' && S.priv && !S.pendingCode && Date.now() - S.lastRefresh > 90000) refresh();
  });
  // Okno otwarte cały wieczór też ma dostać nowe utwory (dawniej dopiero po powrocie do niego).
  setInterval(() => { if (navigator.onLine && S.priv && !S.pendingCode && Date.now() - S.lastRefresh > 170000) refresh(); }, 60000);
  addEventListener('popstate', onPop);
  addEventListener('hashchange', () => { if (S.priv && !S.pendingCode) route(); });

  let saved = await DB.get('kv', 'key');
  if (!saved) {
    try { const ss = sessionStorage.getItem('mzk.key'); if (ss) { saved = JSON.parse(ss); S.remember = false; } } catch {}
  }
  if (!saved) { await wipeLocal(); return showGate(); }
  await useKey(saved);
  const pending = await DB.get('kv', 'pending');
  if (pending) return showPending(pending.code);
  await enterApp();
}

async function znaneTv() {
  const l = PROG && await DB.get('kv', 'tvznane'); if (!l || !l.tv) return;
  progTv({ t: 'znane', l: l.tv });
  setTimeout(() => { if (!S.progV && !S.progStary) { S.progStary = true; renderAll(); } }, 6000);   // program do 1.4 nie odpowiada i sam się nie zaktualizuje
}
async function enterApp() {
  await loadLocal();
  znaneTv();
  showApp();
  RZ.setVisible(document.visibilityState === 'visible' && S.settings.razem !== false);
  ZD.setVisible(document.visibilityState === 'visible'); ZD.start();
  refresh();
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
}

function fatal(e) {
  console.error(e);
  root.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'gate-box' },
    logo(), h('h1', { class: 'gate-title' }, 'Coś poszło nie tak'),
    h('p', { class: 'gate-text' }, String(e && e.message || e)),
    h('button', { class: 'pill', onclick: () => location.reload() }, 'Spróbuj ponownie'))));
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('sw', e));
}

function detectVolume() {
  if (IS_IOS) return false;
  try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; } catch { return false; }
}

function logo() {
  return h('div', { class: 'brand' }, h('img', { class: 'brand-logo', src: 'icons/fbc.svg', alt: '' }), h('img', { class: 'brand-wm', src: 'icons/muzyka.svg', alt: 'MUZYKA' }));
}

// Wejście: logo FBC z animacją + MUZYKA. Dotknięcie pomija.
(function intro() {
  const el = document.getElementById('intro');
  if (!el) return;
  const gone = () => el.isConnected && el.remove();
  el.addEventListener('click', () => { el.classList.add('skip'); setTimeout(gone, 320); });
  el.addEventListener('animationend', (e) => { if (e.animationName === 'introOut') gone(); });
  setTimeout(gone, 4200);
})();

// ---------------------------------------------------------------- bramka: ustawienie hasła / logowanie
async function showGate(msg) {
  root.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'gate-box' }, logo(), h('div', { class: 'spinner' }))));
  let ki = null, err = null;
  try { ki = await getPages('keyinfo.json', { fresh: true }); } catch (e) { err = e; }
  if (!ki && err) ki = await DB.get('kv', 'keyinfo');
  if (ki) { S.keyinfo = ki; await DB.put('kv', ki, 'keyinfo'); return showLogin(msg); }
  if (err) {
    return root.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'gate-box' },
      logo(), h('h1', { class: 'gate-title' }, 'Brak internetu'),
      h('p', { class: 'gate-text' }, 'Pierwsze logowanie na tym urządzeniu wymaga internetu. Później muzyka gra też bez sieci.'),
      h('button', { class: 'pill', onclick: () => showGate() }, 'Spróbuj ponownie'))));
  }
  showSetup();
}

// „Daj opcję, bym pobrał muzykę na nowego lapka” (29.12.2026): program sam się instaluje po otwarciu pobranego pliku
const winSteps = () => kroki('windows');
function winButton(cls, onDone) { return h('a', { class: cls, href: 'Muzyka.exe', download: 'Muzyka.exe', onclick: () => setTimeout(onDone, 300) }, ic('dl', 18), 'Zainstaluj na tym komputerze'); }

// „Pobierz aplikację”: zawsze pod ręką, na każde urządzenie, z linkiem do wysłania (pobierz.js, strona /pobierz/)
async function appSend(k) {
  const w = await wyslij(k, copyText);
  if (w === 'skopiowano') toast('Skopiowano link' + (k ? ' do wersji ' + APKI[k].na : '') + '. Wklej go w wiadomości.');
  else if (w === 'nie') promptSheet('Link do pobrania', 'https://muzyka.fbcontrol.pl/pobierz/' + (k ? '#' + k : ''), 'Gotowe', () => {});
}
function appGet(k) {
  const a = APKI[k], tu = k === DOMYSLNY;
  sheet(k === 'iphone' ? a.start : 'Pobieram ' + a.plik, h('div', { class: 'app-kroki' },
    tu ? null : h('p', { class: 'sheet-note' }, k === 'iphone' ? 'Zrób to na iPhonie:' : 'Plik zapisał się na tym urządzeniu. Wygodniej wyślij link i pobierz aplikację od razu na tamtym.'),
    kroki(k),
    h('div', { class: 'row-btns' }, tu ? null : h('button', { class: 'pill sm', onclick: () => appSend(k) }, ic('share', 18), 'Wyślij link'), h('button', { class: 'pill ghost sm', onclick: appSheet }, 'Wróć'))));
}
function appSheet() {
  const mam = IN_APK || !!PROG, qr = h('div', { class: 'app-qr' });
  sheet('Pobierz Muzykę', h('div', { class: 'apps' },
    KOLEJNOSC().map((k) => {
      const a = APKI[k], tu = k === DOMYSLNY, cls = 'pill sm' + (tu ? '' : ' ghost');
      return h('section', { class: 'app-row' },
        ic(k === 'windows' ? 'laptop' : 'phone', 26),
        h('div', { class: 'app-t' }, h('b', {}, a.nazwa), h('small', {}, tu ? (k === 'windows' ? 'Ten komputer' : 'Ten telefon') + (mam ? ', już zainstalowana' : '') : a.dla)),
        h('div', { class: 'app-b' },
          a.plik ? h('a', { class: cls, href: a.plik, download: a.plik, onclick: () => setTimeout(() => appGet(k), 300) }, a.przycisk) : h('button', { class: cls, onclick: () => appGet(k) }, a.przycisk),
          h('button', { class: 'pill ghost sm', onclick: () => appSend(k), 'aria-label': 'Wyślij link do wersji ' + a.na }, ic('share', 18), 'Wyślij link')));
    }),
    h('section', { class: 'app-all' }, qr, h('div', {}, h('b', {}, 'Jeden link na każde urządzenie'), h('p', {}, 'Zeskanuj kod drugim telefonem albo wyślij link. Strona sama pokaże właściwą wersję.'),
      h('button', { class: 'pill ghost sm', onclick: () => appSend('') }, ic('share', 18), 'Wyślij link'))),
    h('p', { class: 'sheet-note' }, 'Link daje samą aplikację. Muzyka otworzy się dopiero po wpisaniu hasła.')));
  kodQR().then((svg) => qr.replaceChildren(svg)).catch(() => qr.remove());
}

function pwField(id, label, auto) {
  return h('label', { class: 'field' }, h('span', {}, label),
    h('input', { id, type: 'password', autocomplete: auto, required: true, minlength: 6, enterkeyhint: 'go' }));
}

function showLogin(msg) {
  const err = h('p', { class: 'gate-err', role: 'alert' }, msg || '');
  const btn = h('button', { class: 'pill', type: 'submit' }, 'Wejdź');
  const remember = h('input', { type: 'checkbox', checked: true, id: 'remember' });
  const form = h('form', { class: 'gate-box', onsubmit: async (e) => {
    e.preventDefault();
    const pw = $('#pw').value;
    if (!pw) return;
    btn.disabled = true; btn.textContent = 'Sprawdzam…'; err.textContent = '';
    try {
      const { d, pub } = await K.unlock(S.keyinfo, pw);
      const saved = { d: K.toB64(d), pub: K.toB64(pub) };
      S.remember = remember.checked;
      if (S.remember) await DB.put('kv', saved, 'key');
      else sessionStorage.setItem('mzk.key', JSON.stringify(saved));
      await useKey(saved);
      await enterApp();
    } catch (e2) {
      console.warn(e2);
      err.textContent = 'To nie jest właściwe hasło. Spróbuj jeszcze raz.';
      btn.disabled = false; btn.textContent = 'Wejdź';
      $('#pw').select();
    }
  } },
    logo(), h('h1', { class: 'gate-title' }, 'Zaloguj się'),
    pwField('pw', 'Hasło', 'current-password'),
    h('label', { class: 'check' }, remember, h('span', {}, 'Zapamiętaj na tym urządzeniu')),
    err, btn,
    h('p', { class: 'gate-note' }, 'Po zalogowaniu utwory pobierają się na to urządzenie i grają też bez internetu.'),
    WIN ? h('div', { class: 'gate-win' }, winButton('pill ghost sm', () => { const b = $('.gate-win'); if (b) b.replaceChildren(h('p', {}, 'Pobieram program. Potem:'), winSteps()); })) : null,
    IS_BIG || IN_APK || PROG ? null : h('a', { class: 'gate-app', href: 'pobierz/' }, WIN ? 'Aplikacja na telefon' : 'Pobierz aplikację na telefon albo komputer'));
  root.replaceChildren(h('div', { class: 'gate' }, form));
  if (EK) EK.gate(form, async (saved) => {
    if (saved.pub !== S.keyinfo.pub) throw new Error('inna biblioteka');
    S.remember = true;
    await DB.put('kv', saved, 'key'); await useKey(saved); await enterApp();
  }).catch((e) => console.warn('ekran logowania', e));
  setTimeout(() => $('#pw') && $('#pw').focus(), 50);
}

function showSetup() {
  const err = h('p', { class: 'gate-err', role: 'alert' });
  const btn = h('button', { class: 'pill', type: 'submit' }, 'Ustaw hasło');
  const form = h('form', { class: 'gate-box', onsubmit: async (e) => {
    e.preventDefault();
    const a = $('#pw1').value, b = $('#pw2').value;
    if (a.length < 6) { err.textContent = 'Hasło musi mieć co najmniej 6 znaków.'; return; }
    if (a !== b) { err.textContent = 'Hasła się różnią. Wpisz je jeszcze raz.'; return; }
    btn.disabled = true; btn.textContent = 'Tworzę klucz…'; err.textContent = '';
    try {
      const res = await K.createKeys(a);
      const saved = { d: K.toB64(res.d), pub: K.toB64(res.pub) };
      await DB.put('kv', saved, 'key');
      await DB.put('kv', { code: res.code, at: Date.now() }, 'pending');
      await useKey(saved);
      showPending(res.code);
    } catch (e2) {
      console.error(e2);
      err.textContent = 'Nie udało się utworzyć klucza: ' + e2.message;
      btn.disabled = false; btn.textContent = 'Ustaw hasło';
    }
  } },
    logo(), h('h1', { class: 'gate-title' }, 'Ustaw hasło'),
    h('p', { class: 'gate-text' }, 'To jednorazowe. Tym hasłem wejdziesz potem na każdym urządzeniu.'),
    pwField('pw1', 'Hasło', 'new-password'), pwField('pw2', 'Powtórz hasło', 'new-password'),
    err, btn,
    h('p', { class: 'gate-note' }, 'Hasła nie da się odzyskać — zapisz je w bezpiecznym miejscu.'));
  root.replaceChildren(h('div', { class: 'gate' }, form));
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

function showPending(code) {
  S.pendingCode = code;
  const status = h('p', { class: 'gate-wait' }, h('span', { class: 'spinner sm' }), 'Czekam, aż Claude zapisze kod…');
  const copyBtn = h('button', { class: 'pill', type: 'button', onclick: async () => {
    const ok = await copyText(code);
    copyBtn.textContent = ok ? 'Skopiowano ✓' : 'Zaznacz kod i skopiuj ręcznie';
  } }, 'Kopiuj kod');
  root.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'gate-box wide' },
    logo(), h('h1', { class: 'gate-title' }, 'Hasło ustawione'),
    h('p', { class: 'gate-text' }, 'Skopiuj ten kod i wklej go Claude\'owi w czacie. Gdy go zapisze, utwory pojawią się tutaj same.'),
    h('textarea', { class: 'code', readonly: true, rows: 4, onclick: (e) => e.target.select() }, code),
    copyBtn, status,
    h('p', { class: 'gate-note' }, 'Kod nie zawiera hasła — jest bezpieczny do wysłania.'),
    h('button', { class: 'linkbtn', type: 'button', onclick: async () => {
      await DB.del('kv', 'pending'); await DB.del('kv', 'key'); S.pendingCode = null; showGate();
    } }, 'Zacznij od nowa'))));
  pollPending();
}

async function pollPending() {
  while (S.pendingCode) {
    await sleep(8000);
    if (!S.pendingCode) return;
    let ki = null;
    try { ki = await getPages('keyinfo.json', { fresh: true }); } catch { continue; }
    if (!ki) continue;
    S.pendingCode = null;
    await DB.del('kv', 'pending');
    if (ki.pub === S.pubB64) {
      S.keyinfo = ki; await DB.put('kv', ki, 'keyinfo');
      await enterApp();
    } else {
      await DB.del('kv', 'key');
      S.priv = null;
      showGate('Hasło ustawiono na innym urządzeniu — wpisz je tutaj.');
    }
    return;
  }
}

// ---------------------------------------------------------------- dane lokalne
async function loadLocal() {
  for (const m of await DB.all('meta')) S.tracks.set(m.id, m);
  for (const p of await DB.all('pl')) S.pls.set(p.id, p);
  for (const id of await DB.keys('audio')) S.cached.add(id);
  for (const id of await DB.keys('cover')) await loadCover(id);
  S.keyinfo = S.keyinfo || (await DB.get('kv', 'keyinfo'));
  const t = await DB.get('kv', 'token');
  if (t) S.token = t;
  await LY.init();
  S.films = (await DB.get('kv', 'films')) || {};
  S.born = (await DB.get('kv', 'born')) || {};
  S.fale = (await DB.get('kv', 'fale')) || {};
}
async function loadCover(id) {
  const b = await getBlob('cover', id);
  if (!b) return;
  const old = S.covers.get(id);
  if (old && !old.startsWith('data:')) URL.revokeObjectURL(old);
  S.covers.set(id, URL.createObjectURL(b));
  S.colors.delete(id);
}
function coverUrl(id) {
  if (S.covers.has(id)) return S.covers.get(id);
  const m = S.tracks.get(id);
  if (!m) return '';
  const url = makeCover(m);
  S.covers.set(id, url);
  return url;
}
const PALETTES = [['#4b2a6b', '#c76a8a'], ['#1e3a5f', '#4cc2ff'], ['#5b2333', '#e3b341'], ['#1f4d3a', '#8fd18c'], ['#3d2d1e', '#e8a85c'], ['#26265c', '#9a8cff'], ['#4a1f1f', '#ff7a66']];
function makeCover(m) {
  const [a, b] = PALETTES[hashStr(m.title) % PALETTES.length];
  const c = document.createElement('canvas');
  c.width = c.height = 480;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 480, 480);
  g.addColorStop(0, a); g.addColorStop(1, b);
  x.fillStyle = g; x.fillRect(0, 0, 480, 480);
  x.globalAlpha = 0.18; x.fillStyle = '#fff';
  x.translate(250, 40); x.scale(11, 11);
  x.fill(new Path2D(P.note));
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
  x.fillStyle = '#fff'; x.font = '800 44px Figtree, system-ui, sans-serif';
  const words = String(m.title).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 400 && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  lines.slice(-4).forEach((l, i, arr) => x.fillText(l, 36, 440 - (arr.length - 1 - i) * 50));
  S.colors.set(m.id, a);
  return c.toDataURL('image/jpeg', 0.86);
}
function colorOf(id) {
  if (S.colors.has(id)) return S.colors.get(id);
  S.colors.set(id, '#3a3a3a');
  const img = new Image();
  img.onload = () => {
    try { S.colors.set(id, tame(...mainColor(img))); paintColors(); } catch (e) { console.warn(e); }
  };
  img.src = coverUrl(id);
  return S.colors.get(id);
}
function mainColor(img) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data;
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const wt = 0.1 + (mx ? (mx - mn) / mx : 0) * (mx > 25 && mn < 235 ? 1.4 : 0.1);
    r += R * wt; g += G * wt; b += B * wt; w += wt;
  }
  return [r / w, g / w, b / w];
}
// Biblioteka dla aplikacji na telewizorze: list = [{ m: utwór, k: klucze do jego plików }].
async function tvLibrary(list) {
  const cols = (await DB.get('kv', 'tvcolors')) || {}, had = Object.keys(cols).length, l = {}, t = [];
  list.sort((a, b) => byBorn(a.m, b.m));
  for (const { m, k } of list) {
    if (!cols[m.id]) {
      const img = new Image(); img.src = coverUrl(m.id);
      const c = await img.decode().then(() => mainColor(img)).catch(() => [90, 90, 90]), top = Math.max(...c, 1);
      cols[m.id] = '#' + c.map((x) => Math.round(Math.min(255, x * 150 / top)).toString(16).padStart(2, '0')).join('');
    }
    t.push({ i: m.id, t: m.title, s: subOf(m), d: Math.round((m.duration || 0) * 10) / 10, k: k.a, c: k.c || '', col: cols[m.id], ad: String(bornAt(m)).slice(0, 19), po: ((b) => b ? [b[0] + b[1], b[2]] : null)(bornParts(m)), ...(m.mime === 'audio/mpeg' ? { m: 'mp3' } : {}) });
    const fa = S.fale[m.id] && await DB.get('kv', 'f:' + m.id); if (fa && fa.k) Object.assign(t[t.length - 1], { f: fa.k, fv: fa.v });
    const w = LY.has(m.id) && await DB.get('kv', 'l:' + m.id);
    if (w && w.l) l[m.id] = { l: w.l };
  }
  if (Object.keys(cols).length !== had) DB.put('kv', cols, 'tvcolors').catch(() => {});
  return { kt: S.lastRefresh, acc: accentHex(), t, p: playlists().map((p) => ({ i: p.id, n: p.name, ids: plIds(p) })).filter((p) => p.ids.length), l };
}
let libT = 0;
const tvLibSoon = () => { clearTimeout(libT); libT = setTimeout(() => CAST.sendLibrary(), 2500); };
// Pierwszy raz: telewizor musi raz zgodzić się przyjąć aplikację spoza sklepu Samsunga. Potem wszystko dzieje się samo.
function tvInstall(o) {
  if (o.krok === 'budzenie') return sheet('Telewizor się nie obudził', h('div', { class: 'prompt' },
    h('p', {}, 'Wysłałem sygnał włączenia przez prawie minutę, a telewizor nie odpowiedział. Zwykle ma wyłączoną zgodę na włączanie przez sieć. Ustawia się ją raz:'),
    h('ol', { class: 'win-steps' },
      h('li', {}, 'Włącz telewizor pilotem i wejdź w Ustawienia → Ogólne → Sieć → Ustawienia zaawansowane.'),
      h('li', {}, 'Włącz „Włączanie urządzeniem mobilnym” (nazwa może się trochę różnić, po angielsku „Power On with Mobile”).'),
      h('li', {}, 'Wyłącz telewizor pilotem, nie z gniazdka, i kliknij w Muzyce ikonkę telewizora.')),
    h('p', { class: 'tv-info' }, 'Telewizor: ' + (o.nazwa || '') + ' (' + (o.txt || '') + '), ten komputer: ' + (o.ip || 'brak adresu') + '. Oba muszą być w tej samej sieci.')));
  if (o.krok === 'gotowe') return closeSheet();
  const inny = o.jest && o.ip && o.jest !== o.ip;      // w telewizorze jest wpisany adres innego komputera
  if (o.krok === 'blad' && !inny) return sheet('Telewizor nie przyjął aplikacji', h('div', { class: 'prompt' }, h('p', {}, 'Kliknij ikonkę telewizora jeszcze raz. Jeśli to się powtórzy, pokaż mi to zdanie:'), h('p', { class: 'tv-info' }, o.txt)));
  sheet('Muzyka na Twój telewizor', h('div', { class: 'prompt' },
    h('p', {}, 'Ten jeden raz potrzebny jest pilot, potem wystarczy jedno kliknięcie.'),
    h('ol', { class: 'win-steps' },
      h('li', {}, 'Naciśnij na pilocie domek i wejdź w „Apps” (Aplikacje).'),
      h('li', {}, 'Wpisz tam 1 2 3 4 5. Cyfry pokazuje przycisk „123”.'),
      h('li', {}, inny ? '„Developer mode” zostaw na On, a w „Host PC IP” zamiast ' + o.jest + ' wpisz:' : 'Włącz „Developer mode” (On), a w „Host PC IP” wpisz:', h('b', { class: 'tv-ip' }, o.ip), 'i naciśnij OK.'),
      h('li', {}, 'Przytrzymaj przycisk wyłączania na pilocie, aż telewizor zgaśnie i sam włączy się znowu.')),
    h('p', {}, 'Zostaw Muzykę otwartą na laptopie. Gdy telewizor wstanie, program sam wgra aplikację i ją włączy.')));
}
function tame(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, s = 0, l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  s = Math.min(0.7, Math.max(0.15, s));
  l = Math.min(0.4, Math.max(0.24, l));
  return `hsl(${Math.round(hh * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}
function paintColors() {
  for (const el of $$('[data-tint]')) el.style.setProperty('--tint', colorOf(el.dataset.tint));
}
function img(id, cls) {
  return h('img', { class: cls, src: coverUrl(id), alt: '', loading: 'lazy', decoding: 'async' });
}

// ---------------------------------------------------------------- synchronizacja z serwerem
let refreshing = null;
function refresh() {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}
async function doRefresh() {
  if (!navigator.onLine) { renderStatus(); return; }
  S.refreshErr = null;
  renderStatus();
  try {
    const ki = await getPages('keyinfo.json', { fresh: true });
    if (ki) {
      if (ki.pub !== S.pubB64) return logout('Klucz biblioteki się zmienił — zaloguj się ponownie.');
      S.keyinfo = ki; await DB.put('kv', ki, 'keyinfo');
    }
    const se = await getPages('sync.enc', { fresh: true, bin: true });
    if (se) {
      try { const t = await K.openJSON(se, S.priv, S.pub); S.token = t.token; await DB.put('kv', t.token, 'token'); }
      catch (e) { console.warn('sync token', e); }
    } else if (S.token) { S.token = null; await DB.del('kv', 'token'); }
    const zt = await getPages('tv.enc', { fresh: true, bin: true }).catch(() => null);   // telewizory w domu: dzięki temu nowy komputer umie je obudzić
    if (zt) { try { await DB.put('kv', await K.openJSON(zt, S.priv, S.pub), 'tvznane'); await znaneTv(); } catch (e) { console.warn('telewizory', e); } }
    const idx = await readIndex();
    await syncTracks(idx);
    await syncPlaylists(idx);
    await applyQueue(idx);
    S.lastRefresh = Date.now(); tvLibSoon();
  } catch (e) {
    console.warn('refresh', e);
    S.refreshErr = e.message;
  }
  renderAll();
  queueDownloads();
  uploadPending();
}

async function rownolegle(lista, ile, fn) {
  const q = lista.slice();
  await Promise.all(Array.from({ length: ile }, async () => { while (q.length) await fn(q.shift()); }));
}
async function syncTracks(idx) {
  const remote = new Map(idx.tracks.map((t) => [t.id, t]));
  const films = Object.fromEntries(idx.tracks.filter((t) => t.v).map((t) => [t.id, t.v]));
  if (JSON.stringify(films) !== JSON.stringify(S.films)) { S.films = films; await DB.put('kv', films, 'films'); }
  const born = Object.fromEntries(idx.tracks.filter((t) => t.p).map((t) => [t.id, t.p]));
  if (JSON.stringify(born) !== JSON.stringify(S.born)) { S.born = born; await DB.put('kv', born, 'born'); }
  const fale = Object.fromEntries(idx.tracks.filter((t) => t.f).map((t) => [t.id, t.f]));
  if (JSON.stringify(fale) !== JSON.stringify(S.fale)) { S.fale = fale; await DB.put('kv', fale, 'fale'); faDla = '-'; }
  // Nowe urządzenie wczytuje wszystko od zera (29.12.2026: „moja apka nie ma muzyki całej, czemu?”): po osiem naraz, od najnowszych, i widać, ile już jest.
  const nowe = idx.tracks.filter((t) => { const l = S.tracks.get(t.id); return !(l && l.source === 'lib' && (l.u || 0) >= (t.u || 0)); }).sort((a, b) => String(b.p || b.added).localeCompare(String(a.p || a.added)));
  if (nowe.length > 5) S.lib = { total: nowe.length, done: 0 };
  let mal = Date.now();
  await rownolegle(nowe, 8, async (t) => {
    await jeden(t);
    if (!S.lib) return;
    S.lib.done++; renderStatus();
    if (Date.now() - mal > 1500) { mal = Date.now(); renderAll(); }
  });
  S.lib = null;
  async function jeden(t) {
    const local = S.tracks.get(t.id);
    if (local && local.source === 'local') { local.source = 'lib'; local.u = t.u || 0; await DB.put('meta', local); return; }
    try {
      const enc = await readData(`t/${t.id}.m`, { fresh: !!local });
      if (!enc) return;
      const m = await K.openJSON(enc, S.priv, S.pub);
      const meta = { ...m, id: t.id, source: 'lib', added: m.added || t.added, u: t.u || m.u || 0 };
      if (m.cover && !(await DB.get('cover', t.id))) {
        const c = await readData(`t/${t.id}.c`);
        if (c) { await putBlob('cover', t.id, new Blob([await K.open(c, S.priv, S.pub)], { type: m.cover })); await loadCover(t.id); }
      }
      await DB.put('meta', meta);
      S.tracks.set(t.id, meta);
    } catch (e) { console.warn('meta', t.id, e); }
  }
  FL.pobierz();
  for (const t of idx.tracks) {
    if (!t.l) { if (LY.has(t.id)) await LY.drop(t.id); continue; }
    if (LY.ver(t.id) >= t.l) continue;
    try { const enc = await readData(`t/${t.id}.l`, { fresh: LY.has(t.id) }); if (enc) await LY.put(t.id, t.l, await K.openJSON(enc, S.priv, S.pub)); }
    catch (e) { console.warn('tekst', t.id, e); }
  }
  for (const [id, m] of [...S.tracks]) {
    if (m.source === 'lib' && !remote.has(id)) await forgetTrack(id);
  }
}

// Zlecenia od Claude'a (np. „dodaj utwór do playlisty Rock and Roll”) — zaszyfrowane pliki data/q/*.q.
// Każde urządzenie wykonuje je raz na swoich playlistach; brakującą playlistę zakłada.
const normName = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&|['’]n['’]|\bn\b/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
async function applyQueue(idx) {
  if (!idx.queue.length) return;
  const done = new Set((await DB.get('kv', 'qdone')) || []);
  const before = done.size, added = new Map(), pliki = new Map(), czeka = idx.queue.filter((q) => !done.has(q.id));
  if (!czeka.length) return;
  await rownolegle(czeka, 8, async (q) => { try { pliki.set(q.id, await readData(`q/${q.id}.q`)); } catch (e) { console.warn('queue', q.id, e); } });
  for (const q of idx.queue) {
    if (done.has(q.id)) continue;
    try {
      const enc = pliki.get(q.id);
      if (!enc) continue;
      const op = await K.openJSON(enc, S.priv, S.pub);
      if (op.op === 'add' && op.playlist && op.track) {
        if (!S.tracks.has(op.track)) continue; // utwór jeszcze się nie wczytał — spróbuje następnym razem
        let pl = playlists().find((p) => normName(p.name) === normName(op.playlist));
        if (!pl) pl = { id: newPlId(), name: op.playlist, tracks: [], created: Date.now() };
        if (!pl.tracks.includes(op.track)) {
          pl.tracks.push(op.track);
          await savePl(pl, { quiet: true });
          added.set(pl.name, [...(added.get(pl.name) || []), S.tracks.get(op.track).title]);
        }
      }
      done.add(q.id);
    } catch (e) { console.warn('queue', q.id, e); }
  }
  if (done.size !== before) await DB.put('kv', [...done], 'qdone');
  // jeden komunikat na playlistę, żeby kilkanaście naraz nie zasłaniało ekranu
  for (const [name, t] of added) toast(t.length === 1 ? 'Dodano „' + t[0] + '” do playlisty „' + name + '”' : 'Dodano do playlisty „' + name + '” utwory: ' + t.length);
}

async function syncPlaylists(idx) {
  const remote = new Map(idx.playlists.map((p) => [p.id, p]));
  for (const p of idx.playlists) {
    const local = S.pls.get(p.id);
    if (local && (local.deleted || (local.dirty && (local.updated || 0) >= (p.u || 0)))) continue;
    if (!local || (p.u || 0) > (local.updated || 0)) {
      try {
        const enc = await readData(`p/${p.id}.p`, { fresh: true });
        if (!enc) continue;
        const r = await K.openJSON(enc, S.priv, S.pub);
        const pl = { id: p.id, name: r.name, tracks: r.tracks || [], created: r.created, updated: p.u || r.updated || 0, synced: true, dirty: false };
        await DB.put('pl', pl);
        S.pls.set(p.id, pl);
      } catch (e) { console.warn('pl', p.id, e); }
    }
  }
  for (const [id, pl] of [...S.pls]) {
    if (remote.has(id)) continue;
    if (pl.deleted || (pl.synced && !pl.dirty)) { await DB.del('pl', id); S.pls.delete(id); }
  }
  if (S.token) await pushPlaylists(remote);
}

let pushing = null;
function pushSoon() {
  clearTimeout(pushSoon.t);
  pushSoon.t = setTimeout(() => { if (S.token && navigator.onLine) pushPlaylists().catch((e) => toast('Nie udało się zapisać playlist: ' + e.message)); }, 1200);
}
async function pushPlaylists(remote) {
  if (pushing) return pushing;
  pushing = (async () => {
    if (!remote) remote = new Map((await readIndex()).playlists.map((p) => [p.id, p]));
    const push = [...S.pls.values()].filter((p) => p.dirty && !p.deleted);
    const del = [...S.pls.values()].filter((p) => p.deleted);
    if (!push.length && !del.length) return;
    const files = [];
    for (const p of push) files.push({ path: `data/p/${p.id}.p`, data: await K.sealJSON({ name: p.name, tracks: p.tracks, created: p.created, updated: p.updated }, S.pub) });
    for (const p of del) if (remote.has(p.id)) files.push({ path: `data/p/${p.id}.p`, data: null });
    const snap = new Map(push.map((p) => [p.id, p.updated]));
    await commitFiles(files, (idx) => {
      const m = new Map(idx.playlists.map((x) => [x.id, x]));
      for (const p of push) m.set(p.id, { id: p.id, u: p.updated });
      for (const p of del) m.delete(p.id);
      idx.playlists = [...m.values()];
      return idx;
    }, 'Playlisty: ' + [...push.map((p) => p.name), ...del.map((p) => '−' + p.name)].join(', ').slice(0, 120));
    for (const p of push) if (S.pls.get(p.id) === p && p.updated === snap.get(p.id)) { p.dirty = false; p.synced = true; await DB.put('pl', p); }
    for (const p of del) { await DB.del('pl', p.id); S.pls.delete(p.id); }
  })().finally(() => { pushing = null; });
  return pushing;
}

async function forgetTrack(id) {
  await DB.del('meta', id); await DB.del('audio', id); await DB.del('cover', id); await DB.del('kv', 'f:' + id); await LY.drop(id);
  S.tracks.delete(id); S.cached.delete(id);
  const u = S.covers.get(id);
  if (u && !u.startsWith('data:')) URL.revokeObjectURL(u);
  S.covers.delete(id); S.colors.delete(id);
}

// ---------------------------------------------------------------- pobieranie na urządzenie
const inflight = new Map();
function fetchAudio(id) {
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    const m = S.tracks.get(id);
    if (!m) throw new Error('Nie ma takiego utworu');
    const enc = await readData(`t/${id}.a`, { prog: (n) => { S.dlb.set(id, n); renderWgr(); } });
    if (!enc) throw new Error('Utwór jeszcze się publikuje — spróbuj za minutę.');
    const blob = new Blob([await K.open(enc, S.priv, S.pub)], { type: m.mime || 'audio/mp4' });
    await putBlob('audio', id, blob);
    S.cached.add(id);
    return blob;
  })().finally(() => { inflight.delete(id); S.dlb.delete(id); });
  inflight.set(id, p);
  return p;
}
async function queueDownloads() {
  if (S.dl.busy || !S.settings.autoDl || !S.priv) return;
  const todo = [...S.tracks.values()].filter((m) => m.source === 'lib' && !S.cached.has(m.id));
  if (!todo.length) { S.dl = { total: 0, done: 0, failed: 0, busy: false }; renderStatus(); return; }
  const upNext = new Set(S.queue.slice(S.qi, S.qi + 3));
  todo.sort((a, b) => (upNext.has(b.id) - upNext.has(a.id)) || String(b.added).localeCompare(String(a.added)));
  S.dl = { total: todo.length, done: 0, failed: 0, busy: true, duzo: todo.length > 2 };
  renderStatus();
  const work = todo.slice();
  const worker = async () => {
    while (work.length && navigator.onLine && S.priv) {
      const m = work.shift();
      S.dl.teraz = m.title;
      try { await fetchAudio(m.id); S.dl.done++; } catch (e) { S.dl.failed++; console.warn('dl', m.id, e); }
      renderStatus();
      markCached(m.id);
    }
  };
  await Promise.all([worker(), worker()]);
  S.dl.busy = false;
  if (S.dl.duzo && !S.dl.failed && !work.length) { S.dl.koniec = Date.now(); setTimeout(() => renderWgr(true), 8200); }
  renderStatus(); renderWgr(true);
  if (S.dl.failed && navigator.onLine) setTimeout(queueDownloads, 60000);
}
function markCached(id) {
  for (const el of $$(`[data-id="${id}"] .tr-sub`)) {
    if (S.cached.has(id) && !el.querySelector('.dl-ic')) el.prepend(ic('dl', 14, 'dl-ic'));
  }
  for (const el of $$(`[data-id="${id}"]`)) el.classList.toggle('off', !available(id));
}
const available = (id) => S.cached.has(id) || navigator.onLine;

// ---------------------------------------------------------------- odtwarzanie
function startList(ids, startId, ctx, { shuffle } = {}) {
  ids = ids.filter((id) => S.tracks.has(id));
  if (!ids.length) return;
  if (ZD.on && !zdTu) return zdWhere(() => startList(ids, startId, ctx, { shuffle }));
  if (TV.on && startId && onlyHere(startId)) return;
  if (TV.on && !startId) { const k = ids.findIndex((id) => S.tracks.get(id).source !== 'local'); if (k > 0 && !(shuffle || S.shuffle)) startId = ids[k]; }
  if (shuffle !== undefined) S.shuffle = shuffle;
  S.order = ids.slice();
  S.ctx = ctx || null;
  if (S.shuffle) {
    const first = startId || ids[Math.floor(Math.random() * ids.length)];
    S.queue = [first, ...shuffled(ids.filter((x) => x !== first))];
    S.qi = 0;
  } else {
    S.queue = ids.slice();
    S.qi = Math.max(0, ids.indexOf(startId));
  }
  playAt(S.qi, { fresh: true });
}

async function playAt(qi, { autoplay = true, at = 0, fresh = false } = {}) {
  if (!S.queue.length) return;
  qi = Math.max(0, Math.min(qi, S.queue.length - 1));
  if (TV.on && !fresh && onlyHere(S.queue[qi])) return;
  S.qi = qi;
  const id = S.queue[S.qi];
  const m = S.tracks.get(id);
  if (!m) return;
  curId = id;
  if (TV.on) {
    updateMediaSession(m); saveState(); renderAll();
    if (fresh || at || !autoplay || !(await TV.jump(id))) await TV.load({ at, autoplay });
    return;
  }
  renderNow();
  let url = null;
  if (pre && pre.id === id) { url = pre.url; pre = null; }
  else {
    let blob = await getBlob('audio', id);
    if (!blob) {
      if (!navigator.onLine) { toast('„' + m.title + '” nie jest jeszcze na tym urządzeniu, a nie ma internetu.'); return; }
      setLoading(true);
      try { blob = await fetchAudio(id); } catch (e) { setLoading(false); toast('Nie udało się wczytać „' + m.title + '”: ' + e.message); return; }
      setLoading(false);
      markCached(id);
    }
    if (curId !== id) return;
    url = URL.createObjectURL(blob);
  }
  const old = curUrl;
  curUrl = url;
  audio.src = url;
  if (old && old !== url) setTimeout(() => URL.revokeObjectURL(old), 2000);
  if (at) {
    const seek = () => { try { audio.currentTime = at; } catch {} };
    if (audio.readyState >= 1) seek(); else audio.addEventListener('loadedmetadata', seek, { once: true });
  }
  if (autoplay) { try { await audio.play(); } catch (e) { console.warn('play', e); } }
  updateMediaSession(m);
  saveState();
  renderAll();
  prepareNext();
}

async function prepareNext() {
  const nid = S.queue[S.qi + 1] || (S.repeat === 'all' ? S.queue[0] : null);
  if (!nid || (pre && pre.id === nid)) return;
  if (pre) { URL.revokeObjectURL(pre.url); pre = null; }
  const blob = await getBlob('audio', nid);
  if (blob && S.queue[S.qi + 1] === nid || (blob && S.repeat === 'all')) pre = { id: nid, url: URL.createObjectURL(blob) };
}

function toggle() {
  if (!curId) {
    const ids = currentListIds();
    if (ids.length) startList(ids, null, currentCtx());
    return;
  }
  if (TV.on) { if (TV.loading) return; if (TV.hasMedia()) TV.play(!TV.playing); else TV.load(); return; }
  if (!audio.src) return playAt(S.qi);
  if (audio.paused) audio.play().catch((e) => console.warn(e)); else audio.pause();
}
function next(user = false) {
  if (!S.queue.length) return;
  if (!user && S.repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return; }
  if (TV.on) return TV.step(1) || playAt(tvStep(1));
  let n = S.qi + 1;
  if (n >= S.queue.length) {
    if (S.repeat === 'all' || user) n = 0;
    else { S.qi = 0; playAt(0, { autoplay: false }); return; }
  }
  playAt(n);
}
function prev() {
  if (!S.queue.length) return;
  if (curTime() > 3) return seekTo(0);
  if (TV.on) return TV.step(-1) || playAt(S.qi > 0 || S.repeat === 'all' ? tvStep(-1) : 0);
  playAt(S.qi > 0 ? S.qi - 1 : (S.repeat === 'all' ? S.queue.length - 1 : 0));
}
// Telewizor nie ma plików dodanych tylko na tym urządzeniu — nie zagra ich, a przy „następny” omijamy je.
function onlyHere(id) {
  const m = S.tracks.get(id);
  if (!m || m.source !== 'local') return false;
  toast('„' + m.title + '” jest tylko na tym urządzeniu, ' + (ZD.on ? 'tamto' : 'telewizor') + ' go nie zagra.');
  return true;
}
function tvStep(dir) {
  const L = S.queue.length;
  for (let i = 1; i <= L; i++) { const k = (S.qi + dir * i + L * i) % L, m = S.tracks.get(S.queue[k]); if (m && m.source !== 'local') return k; }
  return S.qi;
}
function setShuffle(on) {
  S.shuffle = on;
  const cur = S.queue[S.qi];
  if (on) { S.queue = cur ? [cur, ...shuffled(S.order.filter((x) => x !== cur))] : shuffled(S.order); S.qi = 0; }
  else { S.queue = S.order.slice(); S.qi = Math.max(0, S.queue.indexOf(cur)); }
  if (pre) { URL.revokeObjectURL(pre.url); pre = null; }
  if (TV.on) TV.sync();
  prepareNext(); saveState(); renderAll();
}
function cycleRepeat() {
  S.repeat = S.repeat === 'off' ? 'all' : S.repeat === 'all' ? 'one' : 'off';
  if (TV.on) TV.repeat();
  prepareNext(); saveState(); renderAll();
}
function playNext(id) {
  if (!curId) return startList([id], id, null);
  S.queue.splice(S.qi + 1, 0, id);
  const oi = S.order.indexOf(curId);
  S.order.splice(oi + 1, 0, id);
  if (pre) { URL.revokeObjectURL(pre.url); pre = null; }
  if (TV.on) TV.sync();
  prepareNext(); saveState();
  toast('Zagra jako następny');
}
function addToQueue(id) {
  if (!curId) return startList([id], id, null);
  S.queue.push(id); S.order.push(id);
  if (TV.on) TV.sync();
  saveState();
  toast('Dodano do kolejki');
}

audio.addEventListener('ended', () => {
  const nid = S.queue[S.qi + 1];
  if (S.repeat !== 'one' && pre && nid === pre.id) {
    // ustawiamy od razu (ważne dla iPhone'a z wygaszonym ekranem)
    S.qi += 1; curId = nid;
    const old = curUrl; curUrl = pre.url; pre = null;
    audio.src = curUrl;
    audio.play().catch(() => {});
    if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
    updateMediaSession(S.tracks.get(nid)); saveState(); renderAll(); prepareNext();
    return;
  }
  next(false);
});
audio.addEventListener('play', () => { if (lost) setLost(null); renderPlayState(); setMSState('playing'); });
audio.addEventListener('pause', () => { renderPlayState(); if (!TV.on) setMSState('paused'); saveState(); });
audio.addEventListener('timeupdate', onTime);
audio.addEventListener('loadedmetadata', onTime);
audio.addEventListener('waiting', () => setLoading(true));
audio.addEventListener('playing', () => setLoading(false));
audio.addEventListener('canplay', () => setLoading(false));
audio.addEventListener('error', () => {
  if (!audio.src) return;
  const m = S.tracks.get(curId);
  toast('Ten plik nie chce się odtworzyć' + (m ? ': „' + m.title + '”' : '') + '.');
});
setInterval(() => { if (isPlaying()) { saveState(); if (TV.on) tvNote(tvNow()); } }, 5000);

function setLoading(on) { for (const el of $$('.js-play')) el.classList.toggle('loading', on); }

function onTime() {
  if (seeking) return;
  const d = curDur(), t = curTime();
  for (const el of $$('.js-cur')) el.textContent = fmt(t);
  for (const el of $$('.js-dur')) el.textContent = fmt(d);
  for (const el of $$('.js-seek')) { el.value = d ? Math.round((t / d) * 1000) : 0; el.style.setProperty('--p', (d ? (t / d) * 100 : 0) + '%'); }
  for (const el of $$('.js-line')) el.style.setProperty('--p', (d ? (t / d) * 100 : 0) + '%');
  if (EK) EK.time();
  LY.kick();
  if ('mediaSession' in navigator && d && isFinite(d) && navigator.mediaSession.setPositionState) {
    try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: audio.playbackRate || 1 }); } catch {}
  }
}

function setVolume(v) {
  if (TV.on) { TV.setVolume(Math.max(0, Math.min(1, v))); renderVolume(); return; }
  S.settings.volume = Math.max(0, Math.min(1, v));
  S.muted = S.settings.volume === 0;
  audio.volume = S.settings.volume;
  audio.muted = false;
  saveSettings();
  renderVolume();
}
function toggleMute() {
  if (TV.on) return TV.mute();
  if (audio.muted || S.settings.volume === 0) { audio.muted = false; if (S.settings.volume === 0) setVolume(0.6); }
  else audio.muted = true;
  renderVolume();
}

// Ekran blokady / słuchawki / samochód
function updateMediaSession(m) {
  if (!('mediaSession' in navigator) || !m) return;
  let art = coverUrl(m.id);
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: m.title, artist: TV.on ? (TV.playing ? 'Gra na: ' : 'Pauza na: ') + TV.name : m.artist || m.album || 'Muzyka', album: m.album || '',
      artwork: art ? [{ src: art, sizes: '512x512', type: art.startsWith('data:') ? 'image/jpeg' : (m.cover || 'image/jpeg') }] : [],
    });
  } catch (e) { console.warn(e); }
}
function setMSState(s) { try { navigator.mediaSession.playbackState = s; } catch {} }
function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
  set('play', () => { if (TV.on || !audio.src) toggle(); else audio.play(); });
  // na pauzie telewizora telefon nadal trzyma połączenie i system pokazuje „pauza” — wtedy przycisk wznawia
  set('pause', () => { if (TV.on) toggle(); else audio.pause(); });
  set('previoustrack', prev);
  set('nexttrack', () => next(true));
  set('seekto', (d) => { if (!TV.on && d.fastSeek && audio.fastSeek) { audio.fastSeek(d.seekTime); onTime(); } else seekTo(d.seekTime); });
}

// ---------------------------------------------------------------- powłoka aplikacji
function showApp() {
  renderSync.k = '';
  root.replaceChildren(
    h('div', { class: 'shell' },
      h('aside', { class: 'side' },
        h('nav', { class: 'panel nav' },
          navLink('home', 'Główna', 'homeO', 'home'),
          navLink('search', 'Szukaj', 'search', 'search')),
        h('section', { class: 'panel lib' },
          h('header', { class: 'lib-head' },
            h('a', { href: '#/biblioteka', class: 'lib-title' }, ic('lib'), h('span', {}, 'Twoja biblioteka')),
            h('button', { class: 'iconbtn', 'aria-label': 'Utwórz playlistę lub dodaj pliki', title: 'Utwórz', onclick: openCreateMenu }, ic('add', 20))),
          h('div', { class: 'lib-list', id: 'libList' })),
        wgrBox('panel w-side')),
      h('main', { class: 'panel main', id: 'main' }),
      h('footer', { class: 'bar', id: 'bar' }),
      h('nav', { class: 'tabs', id: 'tabs' },
        tabLink('home', 'Główna', 'homeO', 'home'),
        tabLink('search', 'Szukaj', 'search', 'search'),
        tabLink('library', 'Biblioteka', 'lib', 'lib'))),
    h('div', { class: 'full', id: 'full', hidden: true }),
    LY.el,
    h('div', { class: 'sheet-wrap', id: 'sheet', hidden: true }),
    h('div', { class: 'tvlost', id: 'tvlost', role: 'status', hidden: true }),
    h('div', { class: 'sync', id: 'sync', role: 'status', hidden: true }),
    h('div', { class: 'toasts', id: 'toasts', 'aria-live': 'polite' }),
    h('input', { type: 'file', id: 'file', hidden: true, multiple: true, accept: 'audio/*,video/mp4,.mp3,.m4a,.mp4,.aac,.wav,.ogg,.opus,.flac', onchange: (e) => { importFiles([...e.target.files]); e.target.value = ''; } }));
  if (S.canVolume) { audio.volume = S.settings.volume; }
  setupMediaSession();
  const st = loadState();
  buildBar();
  route();
  if (st && S.queue.length) { curId = S.queue[S.qi]; restoreTrack(st.t || 0); }
  if (EK) { audio.volume = 1; if (S.repeat === 'off') S.repeat = 'all'; EK.mount(); return; }
  document.addEventListener('keydown', onKey);
  tvReturn();
}
async function restoreTrack(t) {
  const id = curId;
  const blob = await getBlob('audio', id);
  if (!blob || curId !== id) { renderAll(); return; }
  curUrl = URL.createObjectURL(blob);
  audio.src = curUrl;
  audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = t; } catch {} onTime(); }, { once: true });
  updateMediaSession(S.tracks.get(id));
  renderAll();
  prepareNext();
}
const ROUTES = { home: '#/', search: '#/szukaj', library: '#/biblioteka', all: '#/wszystkie', local: '#/na-urzadzeniu', settings: '#/ustawienia' };
function navLink(name, label, icon, iconOn) {
  return h('a', { class: 'nav-a', href: ROUTES[name], 'data-route': name, 'data-ic': icon, 'data-icon': iconOn }, ic(icon), h('span', {}, label));
}
function tabLink(name, label, icon, iconOn) {
  return h('a', { class: 'tab', href: ROUTES[name], 'data-route': name }, ic(icon, 24), h('span', {}, label));
}
function parseRoute() {
  const hsh = location.hash.replace(/^#\/?/, '');
  if (!hsh) return { name: 'home' };
  const [a, b] = hsh.split('/');
  if (a === 'szukaj') return { name: 'search' };
  if (a === 'biblioteka') return { name: 'library' };
  if (a === 'wszystkie') return { name: 'all' };
  if (a === 'na-urzadzeniu') return { name: 'local' };
  if (a === 'ustawienia') return { name: 'settings' };
  if (a === 'p' && b) return { name: 'pl', id: decodeURIComponent(b) };
  if (a === 'tv' && b) return { name: 'home', tv: hsh.slice(3) };
  return { name: 'home' };
}
function route() {
  const r = parseRoute();
  if (r.tv) { history.replaceState(null, '', '#/'); setTimeout(() => loginTV(r.tv), 300); }
  const changed = r.name !== S.route.name || r.id !== S.route.id;
  S.route = r;
  if (changed) S.editPl = false;
  renderMain();
  renderSide();
  if (changed) { const mn = $('#main'); if (mn) mn.scrollTop = 0; }
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function renderAll() {
  if (!$('#main')) return;
  renderSide();
  renderMain(true);
  renderBar();
  renderFull();
  renderStatus();
  if (EK) EK.render();
}

// ---------------------------------------------------------------- listy
const libIds = () => [...S.tracks.values()].sort(byBorn).map((m) => m.id);
const localIds = () => libIds().filter((id) => S.tracks.get(id).source === 'local');
const plIds = (pl) => pl.tracks.filter((id) => S.tracks.has(id));
const playlists = () => [...S.pls.values()].filter((p) => !p.deleted).sort((a, b) => (b.created || 0) - (a.created || 0));
function currentListIds() {
  const r = S.route;
  if (r.name === 'pl') { const p = S.pls.get(r.id); return p ? plIds(p) : []; }
  if (r.name === 'local') return localIds();
  return libIds();
}
function currentCtx() {
  const r = S.route;
  if (r.name === 'pl') { const p = S.pls.get(r.id); return p ? { type: 'pl', id: p.id, name: p.name } : null; }
  if (r.name === 'local') return { type: 'local', name: 'Na tym urządzeniu' };
  return { type: 'all', name: 'Wszystkie utwory' };
}
function ctxActive(ctx) {
  if (!S.ctx || !ctx) return false;
  return S.ctx.type === ctx.type && (S.ctx.id || '') === (ctx.id || '');
}

function renderSide() {
  const box = $('#libList');
  if (!box) return;
  const items = [libTile({ type: 'all', name: 'Wszystkie utwory', sub: 'Playlista • ' + utw(S.tracks.size), href: ROUTES.all, art: allArt() })];
  const loc = localIds();
  if (loc.length) items.push(libTile({ type: 'local', name: 'Na tym urządzeniu', sub: 'Pliki z urządzenia • ' + utw(loc.length), href: ROUTES.local, art: localArt() }));
  for (const p of playlists()) items.push(libTile({ type: 'pl', id: p.id, name: p.name, sub: 'Playlista • ' + utw(plIds(p).length), href: '#/p/' + encodeURIComponent(p.id), art: plArt(p) }));
  box.replaceChildren(...items);
  for (const a of $$('[data-route]')) {
    const on = a.dataset.route === S.route.name || (a.dataset.route === 'library' && ['library', 'pl', 'all', 'local'].includes(S.route.name) && matchMedia('(max-width: 900px)').matches);
    a.classList.toggle('on', on);
    if (a.dataset.ic) a.querySelector('svg').replaceWith(ic(on ? a.dataset.icon : a.dataset.ic));
  }
}
function libTile({ type, id, name, sub, href, art }) {
  const active = (S.route.name === type && (S.route.id || '') === (id || '')) ;
  const playingHere = ctxActive({ type, id }) && isPlaying();
  return h('a', { class: 'lt' + (active ? ' on' : ''), href },
    art, h('span', { class: 'lt-text' }, h('span', { class: 'lt-name' + (playingHere ? ' acc' : '') }, name), h('span', { class: 'lt-sub' }, sub)),
    playingHere ? ic('vol', 16, 'lt-vol') : null);
}
function allArt(cls = 'art-sm') { return h('span', { class: cls + ' art-all' }, ic('note', cls === 'art-sm' ? 20 : 64)); }
function localArt(cls = 'art-sm') { return h('span', { class: cls + ' art-local' }, ic('phone', cls === 'art-sm' ? 20 : 64)); }
function plArt(p, cls = 'art-sm') {
  const ids = plIds(p);
  if (ids.length >= 4) return h('span', { class: cls + ' art-mosaic' }, ids.slice(0, 4).map((id) => img(id)));
  if (ids.length) return h('span', { class: cls }, img(ids[0]));
  return h('span', { class: cls + ' art-empty' }, ic('note', cls === 'art-sm' ? 20 : 64));
}

// ---------------------------------------------------------------- widoki
function renderMain(soft) {
  const main = $('#main');
  if (!main) return;
  const keepScroll = soft ? main.scrollTop : 0;
  const r = S.route;
  let view;
  if (r.name === 'search') view = viewSearch(soft);
  else if (r.name === 'library') view = viewLibrary();
  else if (r.name === 'all') view = viewList({ type: 'all', title: 'Wszystkie utwory', kind: 'Playlista', ids: libIds(), art: allArt('art-lg'), tint: null });
  else if (r.name === 'local') view = viewList({ type: 'local', title: 'Na tym urządzeniu', kind: 'Pliki z urządzenia', ids: localIds(), art: localArt('art-lg') });
  else if (r.name === 'pl') {
    const p = S.pls.get(r.id);
    view = p && !p.deleted ? viewList({ type: 'pl', id: p.id, title: p.name, kind: 'Playlista', ids: plIds(p), art: plArt(p, 'art-lg'), pl: p }) : viewMissing();
  } else if (r.name === 'settings') view = viewSettings();
  else view = viewHome();
  main.replaceChildren(topbar(), view);
  document.body.classList.toggle('r-home', r.name === 'home'); renderWgr(true);
  renderRazem();
  if (soft) main.scrollTop = keepScroll;
  paintColors();
  renderStatus();
  if (r.name === 'search' && !soft) setTimeout(() => { const i = $('#q'); if (i && matchMedia('(min-width: 901px)').matches) i.focus(); }, 30);
}

function topbar() {
  const off = !navigator.onLine;
  return h('div', { class: 'top' },
    h('div', { class: 'top-left' }, S.route.name === 'home' ? h('span', { class: 'mark', role: 'img', 'aria-label': 'FBControl' }, h('img', { src: 'icons/fbc.svg', alt: '', width: 32, height: 36 })) :
      !['search', 'library'].includes(S.route.name) ? h('button', { class: 'iconbtn round dark', 'aria-label': 'Wstecz', onclick: () => history.length > 1 ? history.back() : go('#/') }, ic('back', 20)) : null),
    h('div', { class: 'top-right' },
      h('span', { class: 'status', id: 'status' }),
      h('button', { class: 'pill ghost sm top-win', onclick: appSheet }, ic('getapp', 18), 'Pobierz aplikację'),
      h('button', { class: 'iconbtn round dark top-app', 'aria-label': 'Pobierz aplikację', title: 'Pobierz aplikację', onclick: appSheet }, ic('getapp', 20)),
      IN_APK ? h('button', { class: 'iconbtn round dark js-razem', 'aria-label': 'Słuchajcie razem', title: 'Słuchajcie razem', onclick: razemSheet }, ic('people', 20)) : null,
      h('a', { class: 'iconbtn round dark' + (S.route.name === 'settings' ? ' on' : ''), href: ROUTES.settings, 'aria-label': 'Ustawienia', title: 'Ustawienia' }, ic('gear', 20))));
}

// Pasek wczytywania („to zrób pasek wgrywania, bym wiedział, co się dzieje”, 29.12.2026): najpierw lista utworów, potem same piosenki. Na stronie głównej i na laptopie z boku.
let wgrT = 0, wgrTempo = [];
function wgrStan() {
  if (S.lib) return { t: 'Wczytuję listę utworów', ile: `${S.lib.done} z ${S.lib.total}`, p: S.lib.done / S.lib.total, d: 'Zaraz zacznę pobierać same piosenki.' };
  const lib = [...S.tracks.values()].filter((m) => m.source === 'lib'), mam = lib.filter((m) => S.cached.has(m.id));
  if (S.dl.koniec && Date.now() - S.dl.koniec < 8000) return { t: 'Gotowe', ile: `${mam.length} z ${lib.length}`, p: 1, d: 'Cała muzyka jest na tym urządzeniu i gra też bez internetu.', ok: true };
  if (!S.dl.duzo || (!S.dl.busy && !(S.dl.total && !navigator.onLine && mam.length < lib.length))) return null;
  const sz = (m) => m.size || 4.2e6, all = lib.reduce((a, m) => a + sz(m), 0), jest = Math.min(all, mam.reduce((a, m) => a + sz(m), 0) + [...S.dlb].reduce((a, [id, n]) => a + (S.cached.has(id) ? 0 : n), 0));
  const w = wgrTempo, t = Date.now(); if (!w.length || t - w[w.length - 1][0] > 900) { if (w.length && jest < w[w.length - 1][1]) w.length = 0; w.push([t, jest]); while (w.length > 25) w.shift(); }
  const v = w.length > 3 ? (jest - w[0][1]) / (t - w[0][0]) * 1000 : 0, s = v > 0 ? (all - jest) / v : 0;
  const czas = !v || !s ? '' : s < 60 ? ', zostało mniej niż minuta' : ', zostało ok. ' + Math.ceil(s / 60) + ' min';
  return navigator.onLine
    ? { t: 'Pobieram piosenki', ile: `${mam.length} z ${lib.length}`, p: jest / all, d: `${fmtMB(jest)} z ${fmtMB(all)}${czas}`, teraz: S.dl.teraz }
    : { t: 'Pobieranie czeka na internet', ile: `${mam.length} z ${lib.length}`, p: jest / all, d: 'Ruszy samo, gdy wróci połączenie. Pobrane piosenki grają.', warn: true };
}
function wgrBox(cls) { return h('div', { class: 'wgr js-wgr ' + cls, role: 'status', hidden: true }, h('div', { class: 'wgr-g' }, h('b', {}), h('span', {})), h('div', { class: 'wgr-p' }, h('i', {})), h('p', {}), h('p', { class: 'wgr-n' })); }
function renderWgr(now) {
  if (!now && Date.now() - wgrT < 250) return;
  wgrT = Date.now();
  const o = wgrStan();
  for (const e of $$('.js-wgr')) {
    e.hidden = !o; if (!o) continue;
    const [g, p, d, n] = e.children, set = (x, t) => { if (x.textContent !== t) x.textContent = t; };
    set(g.children[0], o.t); set(g.children[1], o.ile); set(d, o.d); set(n, o.teraz ? '„' + o.teraz + '”' : '');
    p.firstChild.style.width = (Math.max(.01, Math.min(1, o.p)) * 100).toFixed(1) + '%';
    e.classList.toggle('ok', !!o.ok); e.classList.toggle('warn', !!o.warn);
  }
}

function renderStatus() {
  renderWgr(true);
  const el = $('#status');
  if (!el) return;
  let content = null, cls = 'status';
  if (!navigator.onLine) { content = [ic('offline', 16), 'Offline']; cls += ' warn'; }
  else if (S.lib) { content = [h('span', { class: 'spinner xs' }), `Wczytuję utwory: ${S.lib.done} z ${S.lib.total}`]; }
  else if (S.dl.busy) { content = [h('span', { class: 'spinner xs' }), `Pobieram ${Math.min(S.dl.done + 1, S.dl.total)} z ${S.dl.total}`]; }
  else if (S.refreshErr) { content = [ic('offline', 16), 'Brak połączenia z biblioteką']; cls += ' warn'; }
  else if (S.tracks.size && [...S.tracks.values()].every((m) => S.cached.has(m.id))) { content = [ic('dl', 16, 'acc'), 'Wszystko na urządzeniu']; cls += ' ok'; }
  el.className = cls;
  el.replaceChildren(...(content || []));
  el.hidden = !content;
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? 'Dobranoc' : hr < 18 ? 'Dzień dobry' : 'Dobry wieczór';
}

function viewHome() {
  const tiles = [
    quickTile('Wszystkie utwory', ROUTES.all, allArt('art-q'), { type: 'all' }, () => startList(libIds(), null, { type: 'all', name: 'Wszystkie utwory' })),
    ...playlists().slice(0, 7).map((p) => quickTile(p.name, '#/p/' + encodeURIComponent(p.id), plArt(p, 'art-q'), { type: 'pl', id: p.id }, () => startList(plIds(p), null, { type: 'pl', id: p.id, name: p.name }))),
  ];
  const recent = libIds().slice(0, 12);
  const genres = genreList();
  const empty = !S.tracks.size;
  return h('div', { class: 'view home', 'data-tint': curId || recent[0] || '', style: { '--tint': curId || recent[0] ? colorOf(curId || recent[0]) : '#2a2a2a' } },
    h('h1', { class: 'greet' }, greeting()),
    wgrBox('w-home'),
    awariaBox(),
    S.apkStary ? h('div', { class: 'wgr w-home nowy-prog' }, h('b', {}, 'Jest nowsza wersja aplikacji'), h('p', {}, 'Lepiej łączy się z wyłączonym telewizorem. Instaluje się na starą, hasło i piosenki zostają.'),
      h('div', {}, h('a', { class: 'pill sm', href: 'Muzyka.apk' }, ic('dl', 18), 'Zaktualizuj aplikację'))) : null,
    S.progStary ? h('div', { class: 'wgr w-home nowy-prog' }, h('b', {}, 'Jest nowsza wersja programu'), h('p', {}, 'Włącza telewizor także z tego komputera i od teraz aktualizuje się sama.'),
      h('div', {}, h('a', { class: 'pill sm', href: 'Muzyka.exe', download: 'Muzyka.exe', onclick: () => setTimeout(() => sheet('Pobieram nową wersję', [h('ol', { class: 'win-steps' }, h('li', {}, 'Otwórz pobrany plik ', h('b', {}, 'Muzyka.exe'), ' (okienko pobierania u góry po prawej).'), h('li', {}, 'Gdy Windows ostrzeże o nieznanym programie, wybierz ', h('b', {}, 'Więcej informacji'), ' → ', h('b', {}, 'Uruchom mimo to'), '.'), h('li', {}, 'Kliknij ', h('b', {}, 'Zaktualizuj'), '. Muzyka po chwili sama uruchomi się od nowa, hasło i piosenki zostają.'))]), 300) }, ic('dl', 18), 'Zaktualizuj program'))) : null,
    h('div', { class: 'near', id: 'near' }),
    h('div', { class: 'quick' }, tiles),
    empty ? emptyLib() : null,
    recent.length ? h('section', { class: 'shelf' },
      h('div', { class: 'shelf-head' }, h('h2', {}, 'Ostatnio dodane'), h('a', { href: ROUTES.all, class: 'more-link' }, 'Pokaż wszystko')),
      h('div', { class: 'cards' }, recent.map((id) => card(id)))) : null,
    genres.length > 1 ? h('section', { class: 'shelf' },
      h('div', { class: 'shelf-head' }, h('h2', {}, 'Gatunki')),
      h('div', { class: 'genres' }, genres.map(([g, n]) => genreTile(g, n)))) : null,
    h('p', { class: 'foot-note' }, 'Muzyka ' + VERSION));
}
function emptyLib() {
  if (navigator.onLine && !S.lastRefresh && !S.refreshErr) return h('div', { class: 'empty' }, h('h2', {}, 'Wczytuję Twoją muzykę…'), h('p', {}, 'Pierwszy raz na tym urządzeniu trwa to chwilę. Potem wszystko jest pod ręką, także bez internetu.'));
  return h('div', { class: 'empty' },
    h('h2', {}, 'Biblioteka jest jeszcze pusta'),
    h('p', {}, 'Wyślij Claude\'owi link do piosenki z Gemini albo dodaj plik z tego urządzenia.'),
    h('button', { class: 'pill', onclick: () => $('#file').click() }, ic('upload', 20), 'Dodaj pliki'));
}
function quickTile(name, href, art, ctx, play) {
  const playing = ctxActive(ctx) && isPlaying();
  return h('a', { class: 'qt', href }, art, h('span', { class: 'qt-name' }, name),
    h('button', { class: 'qt-play js-play-ctx', 'aria-label': (playing ? 'Wstrzymaj ' : 'Odtwórz ') + name, onclick: (e) => { e.preventDefault(); e.stopPropagation(); if (ctxActive(ctx)) toggle(); else play(); } }, ic(playing ? 'pause' : 'play', 22)));
}
function card(id) {
  const m = S.tracks.get(id);
  return h('div', { class: 'card', 'data-id': id, onclick: (e) => { if (!e.target.closest('.card-more')) { if (curId === id) toggle(); else startList(libIds(), id, { type: 'all', name: 'Wszystkie utwory' }); } } },
    h('div', { class: 'card-art' }, img(id), h('button', { class: 'card-play', 'aria-label': 'Odtwórz ' + m.title }, ic(curId === id && isPlaying() ? 'pause' : 'play', 24))),
    h('span', { class: 'card-title' }, m.title),
    h('span', { class: 'card-sub' }, m.album || m.genre || fmt(m.duration)));
}
function genreList() {
  const g = new Map();
  for (const m of S.tracks.values()) if (m.genre) g.set(m.genre, (g.get(m.genre) || 0) + 1);
  return [...g].sort((a, b) => b[1] - a[1]);
}
function genreTile(g, n) {
  const [a, b] = PALETTES[hashStr(g) % PALETTES.length];
  return h('a', { class: 'genre', href: '#/szukaj', style: { background: `linear-gradient(135deg, ${b}, ${a})` }, onclick: () => { S.query = g; } },
    h('span', {}, g), h('small', {}, utw(n)));
}

function viewMissing() {
  return h('div', { class: 'view' }, h('div', { class: 'empty' }, h('h2', {}, 'Tej playlisty już nie ma'), h('a', { class: 'pill', href: '#/' }, 'Wróć na główną')));
}

function viewList({ type, id, title, kind, ids, art, pl }) {
  const total = ids.reduce((s, x) => s + ((S.tracks.get(x) || {}).duration || 0), 0);
  const ctx = { type, id, name: title };
  const playingHere = ctxActive(ctx) && isPlaying();
  const allCached = ids.length && ids.every((x) => S.cached.has(x));
  const tintId = ids[0] || '';
  const head = h('header', { class: 'hero' },
    art,
    h('div', { class: 'hero-text' },
      h('span', { class: 'hero-kind' }, kind),
      h('h1', { class: 'hero-title' + (title.length > 22 ? ' long' : '') }, title),
      h('p', { class: 'hero-meta' }, h('b', {}, 'Maciej'), ' • ' + utw(ids.length) + (total ? ', ' + fmtTotal(total) : ''))));
  const actions = h('div', { class: 'actions' },
    h('button', { class: 'bigplay js-play' + (playingHere ? ' is-playing' : ''), 'aria-label': playingHere ? 'Wstrzymaj' : 'Odtwórz', disabled: !ids.length, onclick: () => { if (ctxActive(ctx)) toggle(); else startList(ids, null, ctx); } }, ic(playingHere ? 'pause' : 'play', 28)),
    h('button', { class: 'iconbtn lg' + (S.shuffle ? ' acc dot' : ''), 'aria-label': 'Odtwarzanie losowe', title: 'Losowo', disabled: !ids.length, onclick: () => { if (ctxActive(ctx)) setShuffle(!S.shuffle); else startList(ids, null, ctx, { shuffle: true }); } }, ic('shuffle', 28)),
    h('button', { class: 'iconbtn lg' + (allCached ? ' acc' : ''), 'aria-label': allCached ? 'Pobrane na urządzenie' : 'Pobierz na urządzenie', title: allCached ? 'Pobrane na urządzenie' : 'Pobierz na urządzenie', onclick: () => { S.settings.autoDl = true; saveSettings(); queueDownloads(); toast(allCached ? 'Te utwory są już na urządzeniu — zagrają bez internetu.' : 'Pobieram na urządzenie…'); } }, ic(allCached ? 'dl' : 'dlO', 28)),
    type === 'pl' ? h('button', { class: 'iconbtn lg', 'aria-label': 'Więcej opcji playlisty', onclick: () => openPlMenu(pl) }, ic('more', 28)) : null,
    type !== 'pl' ? h('button', { class: 'iconbtn lg', 'aria-label': 'Dodaj pliki z urządzenia', title: 'Dodaj pliki', onclick: () => $('#file').click() }, ic('upload', 26)) : null,
    S.editPl && pl ? h('button', { class: 'pill sm', onclick: () => { S.editPl = false; renderMain(true); } }, 'Gotowe') : null);
  const body = ids.length ? trackTable(ids, ctx, pl) : h('div', { class: 'empty' },
    type === 'pl'
      ? [h('h2', {}, 'Dodajmy coś do tej playlisty'), h('button', { class: 'pill', onclick: () => openAddSongs(pl) }, ic('plAdd', 20), 'Dodaj utwory')]
      : [h('h2', {}, 'Nic tu jeszcze nie ma'), h('button', { class: 'pill', onclick: () => $('#file').click() }, ic('upload', 20), 'Dodaj pliki')]);
  return h('div', { class: 'view list', 'data-tint': tintId, style: { '--tint': tintId ? colorOf(tintId) : '#4a3a7a' } }, head, actions, body,
    type === 'pl' && ids.length ? h('div', { class: 'below' }, h('button', { class: 'pill ghost sm', onclick: () => openAddSongs(pl) }, ic('plAdd', 18), 'Dodaj utwory')) : null);
}

function trackTable(ids, ctx, pl) {
  const edit = S.editPl && pl;
  return h('div', { class: 'tt' + (edit ? ' editing' : '') },
    h('div', { class: 'tt-head' }, h('span', { class: 'tr-n' }, '#'), h('span', {}, 'Tytuł'), h('span', { class: 'tr-album' }, 'Album'), h('span', { class: 'tr-added' }, 'Narodziny'), h('span', { class: 'tr-dur' }, ic('clock', 16)), h('span', {})),
    h('ol', { class: 'tl' }, ids.map((id, i) => trackRow(id, i, ids, ctx, pl, edit))));
}
function subOf(m) { return m.artist || m.album || m.genre || (m.source === 'local' ? 'Plik z urządzenia' : ''); }
function trackRow(id, i, ids, ctx, pl, edit) {
  const m = S.tracks.get(id);
  const isCur = curId === id;
  const playing = isCur && isPlaying();
  const row = h('li', { class: 'tr' + (isCur ? ' cur' : '') + (playing ? ' playing' : '') + (available(id) ? '' : ' off'), 'data-id': id, tabindex: 0 },
    h('span', { class: 'tr-n' }, h('span', { class: 'num' }, i + 1), h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'tr-pp' }, ic(playing ? 'pause' : 'play', 18))),
    h('span', { class: 'tr-main' }, img(id, 'tr-art'),
      h('span', { class: 'tr-text' }, h('span', { class: 'tr-title' }, m.title),
        h('span', { class: 'tr-sub' }, S.cached.has(id) ? ic('dl', 14, 'dl-ic') : null, m.source === 'local' ? h('span', { class: 'badge' }, 'urządzenie') : null, subOf(m)))),
    h('span', { class: 'tr-album' }, m.album || ''),
    bornCell(m),
    h('span', { class: 'tr-dur' }, fmt(m.duration)),
    edit
      ? h('span', { class: 'tr-edit' },
        h('button', { class: 'iconbtn', 'aria-label': 'Wyżej', disabled: i === 0, onclick: (e) => { e.stopPropagation(); movePl(pl, i, -1); } }, ic('up', 20)),
        h('button', { class: 'iconbtn', 'aria-label': 'Niżej', disabled: i === ids.length - 1, onclick: (e) => { e.stopPropagation(); movePl(pl, i, 1); } }, ic('dn', 20)),
        h('button', { class: 'iconbtn', 'aria-label': 'Usuń z playlisty', onclick: (e) => { e.stopPropagation(); removeFromPl(pl, i); } }, ic('close', 20)))
      : h('button', { class: 'iconbtn tr-more', 'aria-label': 'Więcej opcji: ' + m.title, onclick: (e) => { e.stopPropagation(); openTrackMenu(id, ctx, pl, i); } }, ic('more', 20)));
  const activate = () => { if (edit) return; if (curId === id && ctxActive(ctx)) toggle(); else startList(ids, id, ctx); };
  row.addEventListener('click', activate);
  row.addEventListener('keydown', (e) => { if (e.key === 'Enter') activate(); });
  return row;
}

function viewSearch(soft) {
  const q = S.query.trim().toLowerCase();
  const input = h('input', { id: 'q', type: 'search', placeholder: 'Czego chcesz posłuchać?', value: S.query, autocomplete: 'off', enterkeyhint: 'search',
    oninput: (e) => { S.query = e.target.value; const res = $('#results'); if (res) res.replaceChildren(...searchResults()); } });
  const box = h('div', { class: 'view search' },
    h('label', { class: 'searchbox' }, ic('search', 22), input,
      S.query ? h('button', { class: 'iconbtn', 'aria-label': 'Wyczyść', onclick: () => { S.query = ''; renderMain(); } }, ic('close', 20)) : null),
    h('div', { id: 'results' }, searchResults()));
  if (soft) setTimeout(() => { const i = $('#q'); if (i && document.activeElement !== i && S.query) { /* zostaw */ } }, 0);
  return box;
}
function searchResults() {
  const q = S.query.trim().toLowerCase();
  if (!q) {
    const genres = genreList();
    return [h('h2', { class: 'sub-h' }, 'Przeglądaj wszystko'),
      h('div', { class: 'genres big' },
        h('a', { class: 'genre', href: ROUTES.all, style: { background: 'linear-gradient(135deg, var(--accent), #3a2a5a)' } }, h('span', {}, 'Wszystkie utwory'), h('small', {}, utw(S.tracks.size))),
        ...playlists().map((p) => h('a', { class: 'genre', href: '#/p/' + encodeURIComponent(p.id), style: { background: `linear-gradient(135deg, ${PALETTES[hashStr(p.name) % PALETTES.length][1]}, ${PALETTES[hashStr(p.name) % PALETTES.length][0]})` } }, h('span', {}, p.name), h('small', {}, utw(plIds(p).length)))),
        ...genres.map(([g, n]) => genreTile(g, n)))];
  }
  const ids = libIds().filter((id) => {
    const m = S.tracks.get(id);
    return [m.title, m.album, m.artist, m.genre].some((s) => s && s.toLowerCase().includes(q));
  });
  const pls = playlists().filter((p) => p.name.toLowerCase().includes(q));
  const out = [];
  if (pls.length) out.push(h('h2', { class: 'sub-h' }, 'Playlisty'), h('div', { class: 'lib-list inline' }, pls.map((p) => libTile({ type: 'pl', id: p.id, name: p.name, sub: 'Playlista • ' + utw(plIds(p).length), href: '#/p/' + encodeURIComponent(p.id), art: plArt(p) }))));
  out.push(h('h2', { class: 'sub-h' }, 'Utwory'));
  out.push(ids.length ? trackTable(ids, { type: 'search', name: 'Wyniki wyszukiwania' }) : h('p', { class: 'muted pad' }, 'Nic nie pasuje do „' + S.query + '”.'));
  return out;
}

function viewLibrary() {
  const loc = localIds();
  return h('div', { class: 'view library' },
    h('div', { class: 'lib-page-head' }, h('h1', {}, 'Twoja biblioteka'),
      h('button', { class: 'iconbtn', 'aria-label': 'Utwórz playlistę lub dodaj pliki', onclick: openCreateMenu }, ic('add', 26))),
    h('div', { class: 'lib-list big' },
      libTile({ type: 'all', name: 'Wszystkie utwory', sub: 'Playlista • ' + utw(S.tracks.size), href: ROUTES.all, art: allArt('art-md') }),
      loc.length ? libTile({ type: 'local', name: 'Na tym urządzeniu', sub: 'Pliki z urządzenia • ' + utw(loc.length), href: ROUTES.local, art: localArt('art-md') }) : null,
      playlists().map((p) => libTile({ type: 'pl', id: p.id, name: p.name, sub: 'Playlista • ' + utw(plIds(p).length), href: '#/p/' + encodeURIComponent(p.id), art: plArt(p, 'art-md') })),
      h('button', { class: 'lt add', onclick: () => newPlaylist() }, h('span', { class: 'art-md art-plus' }, ic('add', 28)), h('span', { class: 'lt-text' }, h('span', { class: 'lt-name' }, 'Nowa playlista'))),
      h('button', { class: 'lt add', onclick: () => $('#file').click() }, h('span', { class: 'art-md art-plus' }, ic('upload', 26)), h('span', { class: 'lt-text' }, h('span', { class: 'lt-name' }, 'Dodaj pliki z urządzenia'), h('span', { class: 'lt-sub' }, 'MP3, M4A, MP4 z Gemini')))));
}

function section(title, ...kids) { return h('section', { class: 'set' }, h('h2', {}, title), ...kids); }
function viewSettings() {
  const libCount = [...S.tracks.values()].filter((m) => m.source === 'lib').length;
  const cachedCount = [...S.tracks.values()].filter((m) => m.source === 'lib' && S.cached.has(m.id)).length;
  const usage = h('span', { class: 'muted' }, '…');
  if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((e) => { usage.textContent = 'Zajęte miejsce: ' + fmtMB(e.usage || 0); }).catch(() => { usage.textContent = ''; });
  else usage.textContent = '';
  const tokenField = h('input', { type: 'password', id: 'tok', placeholder: 'github_pat_…', autocomplete: 'off', spellcheck: false });
  return h('div', { class: 'view settings' },
    h('h1', { class: 'page-h' }, 'Ustawienia'),
    section('Pobieranie na urządzenie',
      h('p', {}, `Na tym urządzeniu: ${cachedCount} z ${utw(libCount)} z biblioteki. `, usage),
      toggleRow('Pobieraj automatycznie wszystkie utwory', 'Muzyka gra wtedy bez internetu.', S.settings.autoDl, (v) => { S.settings.autoDl = v; saveSettings(); if (v) queueDownloads(); }),
      h('div', { class: 'row-btns' },
        h('button', { class: 'pill ghost sm', onclick: () => { queueDownloads(); toast('Sprawdzam, czy wszystko jest pobrane…'); } }, 'Pobierz brakujące'),
        h('button', { class: 'pill ghost sm', onclick: clearDownloads }, 'Usuń pobrane z tego urządzenia'))),
    section('Fale muzyczne',
      toggleRow('Pokazuj fale na dole odtwarzacza', 'Złota linia pokazuje główną melodię.', S.settings.fale !== false, (v) => { S.settings.fale = v; saveSettings(); faDla = '-'; })),
    appWin() ? section('Pasek zadań',
      toggleRow('Przesuwaj tytuł piosenki', 'Napis na pasku idzie w lewo, gdy muzyka gra.', S.settings.titleMove !== false, (v) => { S.settings.titleMove = v; saveSettings(); renderTitle(isPlaying()); })) : null,
    section('Kolor akcentu',
      h('div', { class: 'swatches' }, ACCENTS.map(([key, name, hex]) => h('button', { class: 'swatch' + (S.settings.accent === key ? ' on' : ''), style: { '--c': hex }, 'aria-label': name, title: name, onclick: () => { S.settings.accent = key; saveSettings(); applyAccent(); renderMain(true); } }, h('span', {}), name)))),
    section('Moje inne urządzenia',
      toggleRow('Pokazuj, co gra na innych urządzeniach', 'Gdy gra laptop, telefon pokazuje ten utwór i może go zatrzymać. Hasło zna ktoś jeszcze? Wpiszcie imiona, wtedy nie zobaczycie nawzajem swojej muzyki.', S.settings.zdalnie !== false, (v) => { S.settings.zdalnie = v; saveSettings(); ZD.toggleSetting(); renderMain(true); }),
      S.settings.zdalnie !== false ? h('label', { class: 'dev-name' }, h('span', {}, 'Nazwa tego urządzenia'), h('input', { type: 'text', maxlength: 24, value: S.settings.devName || '', placeholder: zdName(), onchange: (e) => { S.settings.devName = e.target.value.trim().slice(0, 24); saveSettings(); toast('Zapisano nazwę: ' + zdName()); } })) : null,
      S.settings.zdalnie !== false ? h('label', { class: 'dev-name' }, h('span', {}, 'Twoje imię'), h('input', { type: 'text', maxlength: 24, value: S.settings.nick || '', placeholder: 'nieobowiązkowe', onchange: (e) => { setNick(e.target.value); if (ZD.on) ZD.leave('cicho'); ZD.again(); toast('Zapisano.'); } })) : null,
      (S.settings.obce || []).length ? h('div', { class: 'row-btns' }, h('button', { class: 'pill ghost sm', onclick: () => { S.settings.obce = []; saveSettings(); renderMain(true); toast('Ukryte urządzenia znowu widać.'); } }, 'Pokaż znowu ukryte urządzenia')) : null),
    section('Synchronizacja między urządzeniami',
      S.token
        ? [h('p', { class: 'ok-line' }, ic('cloud', 20, 'acc'), 'Włączona — playlisty i dodane pliki są na wszystkich Twoich urządzeniach.'),
          toggleRow('Wysyłaj od razu dodane pliki do biblioteki', 'Inaczej zostaną tylko na tym urządzeniu.', S.settings.autoUpload, (v) => { S.settings.autoUpload = v; saveSettings(); if (v) uploadPending(); })]
        : [h('p', {}, 'Teraz playlisty i pliki dodane w odtwarzaczu zostają tylko na tym urządzeniu. Utwory od Claude\'a są wszędzie.'),
          h('p', { class: 'muted' }, 'Żeby to włączyć, potrzebny jest klucz GitHub do repozytorium „muzyka” (uprawnienie Contents: odczyt i zapis). Claude pomoże go utworzyć — wklej go tutaj raz, na jednym urządzeniu.'),
          h('div', { class: 'inline-form' }, tokenField, h('button', { class: 'pill sm', onclick: () => enableSync(tokenField.value.trim()) }, 'Włącz'))]),
    section('Hasło',
      S.token
        ? h('button', { class: 'pill ghost sm', onclick: changePassword }, ic('lock', 18), 'Zmień hasło')
        : h('p', { class: 'muted' }, 'Zmiana hasła działa po włączeniu synchronizacji.')),
    section('Aplikacja',
      S.installPrompt ? h('button', { class: 'pill sm', onclick: async () => { S.installPrompt.prompt(); S.installPrompt = null; } }, 'Zainstaluj jako aplikację') : null,
      h('p', { class: 'muted' }, 'Na iPhone’a, Androida i Windows. Możesz ją pobrać na to urządzenie albo wysłać link na inne.'),
      h('div', { class: 'row-btns' }, h('button', { class: 'pill sm', onclick: appSheet }, ic('getapp', 18), 'Pobierz aplikację'), h('button', { class: 'pill ghost sm', onclick: () => appSend('') }, ic('share', 18), 'Wyślij link')),
      !S.canVolume ? h('p', { class: 'muted' }, 'Głośność na iPhonie zmieniasz przyciskami telefonu.') : null),
    section('To urządzenie',
      h('button', { class: 'pill ghost sm danger', onclick: () => confirmLogout() }, ic('logout', 18), 'Wyloguj z tego urządzenia')),
    h('p', { class: 'foot-note' }, 'Muzyka ' + VERSION + ' • pliki są zaszyfrowane Twoim hasłem.'));
}
function toggleRow(label, sub, on, cb) {
  const inp = h('input', { type: 'checkbox', checked: on, onchange: (e) => cb(e.target.checked) });
  return h('label', { class: 'toggle' }, h('span', { class: 'toggle-text' }, h('span', {}, label), sub ? h('small', {}, sub) : null), inp, h('span', { class: 'switch', 'aria-hidden': 'true' }));
}

// ---------------------------------------------------------------- pasek odtwarzania
function seekRange(cls = '') {
  const r = h('input', { type: 'range', class: 'range js-seek ' + cls, min: 0, max: 1000, value: 0, 'aria-label': 'Pozycja w utworze' });
  r.addEventListener('input', () => { seeking = true; r.style.setProperty('--p', r.value / 10 + '%'); for (const el of $$('.js-cur')) el.textContent = fmt((r.value / 1000) * curDur()); });
  r.addEventListener('change', () => { seeking = false; seekTo((r.value / 1000) * curDur()); });
  return r;
}
function buildBar() {
  const bar = $('#bar');
  bar.replaceChildren(
    h('div', { class: 'np', onclick: (e) => { if (matchMedia('(max-width: 900px)').matches && !e.target.closest('button')) openFull(); } },
      h('button', { class: 'np-artbtn', 'aria-label': 'Pokaż odtwarzacz', onclick: (e) => { e.stopPropagation(); openFull(); } }, h('img', { class: 'np-art', alt: '' })),
      h('div', { class: 'np-text' }, h('span', { class: 'np-title' }), h('span', { class: 'np-sub' })),
      h('button', { class: 'iconbtn np-dl', 'aria-hidden': 'true', tabindex: -1 })),
    h('div', { class: 'ctl' },
      h('div', { class: 'ctl-btns' },
        h('button', { class: 'iconbtn js-shuffle', 'aria-label': 'Losowo', onclick: () => setShuffle(!S.shuffle) }, ic('shuffle', 20)),
        h('button', { class: 'iconbtn', 'aria-label': 'Poprzedni', onclick: prev }, ic('prev', 24)),
        h('button', { class: 'playbtn js-play js-pp', 'aria-label': 'Odtwórz', onclick: toggle }, ic('play', 22)),
        h('button', { class: 'iconbtn', 'aria-label': 'Następny', onclick: () => next(true) }, ic('next', 24)),
        h('button', { class: 'iconbtn js-repeat', 'aria-label': 'Powtarzanie', onclick: cycleRepeat }, ic('repeat', 20))),
      h('div', { class: 'seekrow' }, h('span', { class: 'time js-cur' }, '0:00'), seekRange(), h('span', { class: 'time js-dur' }, '0:00'))),
    h('div', { class: 'extra' },
      h('button', { class: 'iconbtn js-lyr', 'aria-label': 'Tekst piosenki', title: 'Tekst', hidden: true, onclick: (e) => { e.stopPropagation(); LY.open(); } }, ic('mic', 20)),
      h('button', { class: 'syncbtn js-sync', onclick: syncKlik }),
      h('button', { class: 'iconbtn js-tv' , onclick: (e) => { e.stopPropagation(); openTV(); } }),
      h('button', { class: 'iconbtn q-btn', 'aria-label': 'Kolejka', title: 'Kolejka', onclick: openQueue }, ic('queue', 20)),
      S.canVolume ? volumeCtl() : h('span', { class: 'muted small' }, ''),
      h('button', { class: 'iconbtn mini-pp js-pp', 'aria-label': 'Odtwórz', onclick: (e) => { e.stopPropagation(); toggle(); } }, ic('play', 26))),
    h('canvas', { class: 'fala fala-pasek', 'aria-hidden': 'true' }),
    h('div', { class: 'line js-line', 'aria-hidden': 'true' }));
  renderBar();
}
function volumeCtl(cls = '') {
  const r = h('input', { type: 'range', class: 'range vol js-vol', min: 0, max: 100, value: Math.round(S.settings.volume * 100), 'aria-label': 'Głośność' });
  r.style.setProperty('--p', Math.round(S.settings.volume * 100) + '%');
  r.addEventListener('input', () => setVolume(r.value / 100));
  return h('span', { class: 'volbox ' + cls }, h('button', { class: 'iconbtn js-mute', 'aria-label': 'Wycisz', onclick: toggleMute }, ic('vol', 20)), r);
}
function renderVolume() {
  const v = TV.on ? (TV.muted ? 0 : TV.volume) : audio.muted ? 0 : S.settings.volume;
  for (const r of $$('.js-vol')) { r.value = Math.round(v * 100); r.style.setProperty('--p', Math.round(v * 100) + '%'); }
  for (const b of $$('.js-mute')) b.replaceChildren(ic(v === 0 ? 'mute' : v < 0.5 ? 'volLow' : 'vol', 20));
}
function renderBar() {
  const bar = $('#bar');
  if (!bar) return;
  const m = S.tracks.get(curId);
  bar.classList.toggle('empty', !m);
  if (m) {
    $('.np-art', bar).src = coverUrl(m.id);
    $('.np-title', bar).textContent = m.title;
    $('.np-sub', bar).textContent = TV.on ? tvLabel() : subOf(m);
    $('.np-sub', bar).classList.toggle('acc', TV.on);
    bar.dataset.tint = m.id;
    bar.style.setProperty('--tint', colorOf(m.id));
    const dl = $('.np-dl', bar);
    dl.replaceChildren(S.cached.has(m.id) ? ic('dl', 16, 'acc') : '');
  }
  for (const b of $$('.js-lyr')) b.hidden = !LY.has(curId);
  LY.el.style.setProperty('--tint', m ? colorOf(m.id) : '');
  LY.el.dataset.tint = m ? m.id : '';
  renderPlayState();
  renderVolume();
  renderTV();
  onTime();
}
// Tytuł okna (pasek zadań w Windows) = utwór, który właśnie gra; przy pauzie z powrotem „Muzyka”.
// Zainstalowana aplikacja: Chrome pokazuje tytuł strony tylko wtedy, gdy zaczyna się od nazwy aplikacji, inaczej samo „Muzyka”
// (sprawdzone w Chrome 158). Okno z adresem ?okno (skrót chrome --app=…) pokazuje sam tytuł.
const BARE = !!PROG || new URLSearchParams(location.search).has('okno');
const PC = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const appWin = () => PC && (!!PROG || matchMedia('(display-mode: standalone)').matches);   // osobne okno na komputerze, nie karta
let titleT = 0;
function renderTitle(playing) {
  clearTimeout(titleT);
  const m = playing && S.tracks.get(curId), win = appWin();
  if (m) runTitle(win && !BARE ? 'Muzyka – ' : '', m.title, win && S.settings.titleMove !== false);
  else titleT = setTimeout(() => { runTitle('', 'Muzyka', false); }, 1500);   // krótka przerwa między utworami nie miga nazwą
}
// Napis idący w lewo. Zegar w osobnym wątku, bo w zminimalizowanym oknie Chrome spowalnia zwykłe zegary strony (nawet do raz na minutę).
const TICK = 210, HOLD = 5;   // co ile milisekund o literę (Chrome odświeża tytuł okna najwyżej co 200 ms, szybciej skacze po dwie); ile kroków postoju na początku
let mq = null;
function runTitle(pre, title, move) {
  const key = pre + '|' + title + '|' + move;
  if (mq && mq.key === key) return;
  if (mq && mq.w) mq.w.terminate();
  mq = { key, w: null };
  document.title = pre + title;
  if (!move) return;
  const c = [...title + ' • '];
  let i = 0, wait = HOLD;
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), ' + TICK + ')'], { type: 'text/javascript' }));
    mq.w = new Worker(url); URL.revokeObjectURL(url);
  } catch { return; }
  mq.w.onmessage = () => {
    if (wait > 0) { wait--; return; }
    do { i = (i + 1) % c.length; } while (c[i] === ' ');   // spacji z przodu przeglądarka i tak nie pokaże
    document.title = pre + c.slice(i).join('') + c.slice(0, i).join('');
    if (!i) wait = HOLD;
  };
}
let progS = '';
function tellProg(playing) {
  if (!PROG) return;
  const t = 'stan' + (playing ? ' gra' : '') + (S.queue.length ? ' jest' : '');
  if (t !== progS) PROG.postMessage(progS = t);
}
if (PROG) PROG.addEventListener('message', ({ data }) => {
  if (data === 'toggle') toggle(); else if (data === 'next') next(true); else if (data === 'prev') prev();
  else if (typeof data === 'string' && data.startsWith('tv ')) {
    const o = JSON.parse(data.slice(3));
    if (o.t === 'program') { S.progV = o.wersja; if (S.progStary) { S.progStary = false; renderAll(); } }
    else if (o.t === 'info') toast(o.txt);
    else if (o.t === 'lista') sheet('Wybierz telewizor', h('div', { class: 'acts' }, o.l.map((x) => act('tv', x.nazwa + (x.model && x.model !== x.nazwa ? ' (' + x.model + ')' : ''), () => linkTV(x.id)))));
    else if (window.__port.onmessage) window.__port.onmessage({ data: data.slice(3) });
  }
});
// Program na Windows: jedno kliknięcie znajduje telewizor, włącza go i przenosi na Muzykę.
async function linkTV(id) {
  for (const b of $$('.js-tv')) b.classList.add('loading');
  try {
    await TV.boot();
    if (TV.on) { progTv({ t: 'wybierz', co: 'ostatni' }); await sleep(3000); }   // telewizor zniknął w trakcie: obudź go
    else { if (id) progTv({ t: 'wybierz', id }); await TV.pick(true); }
  } finally { for (const b of $$('.js-tv')) b.classList.remove('loading'); }
}
function renderPlayState() {
  const playing = isPlaying();
  renderTitle(playing);
  tellProg(playing);
  RZ.changed(); ZD.changed();
  if (EK) EK.render();
  for (const b of $$('.js-pp')) {
    b.replaceChildren(ic(playing ? 'pause' : 'play', b.classList.contains('big') ? 34 : b.classList.contains('mini-pp') ? 26 : 22));
    b.setAttribute('aria-label', playing ? 'Wstrzymaj' : 'Odtwórz');
  }
  for (const b of $$('.js-shuffle')) b.classList.toggle('acc', S.shuffle), b.classList.toggle('dot', S.shuffle);
  for (const b of $$('.js-repeat')) {
    b.classList.toggle('acc', S.repeat !== 'off'); b.classList.toggle('dot', S.repeat !== 'off');
    b.replaceChildren(ic(S.repeat === 'one' ? 'repeat1' : 'repeat', b.classList.contains('lg') ? 28 : 20));
    b.setAttribute('aria-label', S.repeat === 'off' ? 'Powtarzanie wyłączone' : S.repeat === 'all' ? 'Powtarzaj wszystko' : 'Powtarzaj ten utwór');
  }
  for (const row of $$('.tr')) {
    const isCur = row.dataset.id === curId;
    row.classList.toggle('cur', isCur);
    row.classList.toggle('playing', isCur && playing);
    const pp = $('.tr-pp', row);
    if (pp) pp.replaceChildren(ic(isCur && playing ? 'pause' : 'play', 18));
  }
  for (const c of $$('.card')) { const p = $('.card-play', c); if (p) p.replaceChildren(ic(c.dataset.id === curId && playing ? 'pause' : 'play', 24)); }
  const r = S.route;
  if (['all', 'pl', 'local'].includes(r.name)) {
    const ctx = r.name === 'pl' ? { type: 'pl', id: r.id } : { type: r.name };
    const on = ctxActive(ctx) && playing;
    const big = $('.bigplay');
    if (big) { big.replaceChildren(ic(on ? 'pause' : 'play', 28)); big.classList.toggle('is-playing', on); }
  }
  renderSide();
  for (const q of $$('.qt')) {
    // odśwież ikonki szybkich kafelków
  }
}
// ---------------------------------------------------------------- fale muzyczne (fale.js): złota linia = główna melodia
// Dane są policzone wcześniej (data/t/<id>.f), więc fale idą równo z muzyką także wtedy, gdy gra telewizor.
const FL = {
  mem: new Map(), trwa: false,
  async get(id) {
    const v = S.fale[id]; if (!v) return null;
    let r = FL.mem.get(id); if (r && r.v === v) return r;
    r = await DB.get('kv', 'f:' + id);
    if (!r || r.v !== v) {
      const enc = await readData(`t/${id}.f`, { fresh: !!r }); if (!enc) return null;
      r = { v, b: await K.open(enc, S.priv, S.pub), k: K.toB64u(await K.contentKey(enc, S.priv, S.pub)) };
      await DB.put('kv', r, 'f:' + id);
    }
    FL.mem.set(id, r); if (FL.mem.size > 4) FL.mem.delete(FL.mem.keys().next().value);
    return r;
  },
  async pobierz() {   // w tle, żeby fale były też bez internetu i na telewizorze
    if (FL.trwa) return; FL.trwa = true; let nowe = 0;
    try { for (const id of Object.keys(S.fale)) { const r = await DB.get('kv', 'f:' + id); if (r && r.v === S.fale[id]) continue; if (await FL.get(id)) nowe++; } } catch (e) { console.warn('fale', e); }
    FL.trwa = false; if (nowe && TV.own) tvLibSoon();
  },
};
const FW = new WeakMap();
let faDane = null, faDla = '-', faKiedy = 0, faStan = '';
async function falaDane() {
  const id = curId; faDla = id; faDane = null;
  const r = id && S.settings.fale !== false ? await FL.get(id).catch(() => null) : null;
  if (faDla !== id) return;
  faDane = r && r.b; faStan = ''; document.body.classList.toggle('z-fala', !!faDane);
}
function falaKlatka(ts) {
  requestAnimationFrame(falaKlatka);
  if (ts - faKiedy < 21 || !window.Fale) return;
  faKiedy = ts;
  if (faDla !== curId) falaDane();
  if (!faDane) return;
  const gra = isPlaying(), t = lyTime(), stan = gra ? '' : t.toFixed(2) + '|' + innerWidth + '|' + innerHeight + '|' + $('#full').hidden;
  if (!gra && stan === faStan) return;
  faStan = stan;
  for (const cv of $$('canvas.fala')) {
    const w = cv.clientWidth, hh = cv.clientHeight; if (!w || !hh) { if (!gra) faStan = ''; continue; }
    let f = FW.get(cv); if (!f) FW.set(cv, f = window.Fale(cv, { pasek: cv.classList.contains('fala-pasek') }));
    if (f.src !== faDane) { f.dane(faDane); f.src = faDane; }
    if (f.w !== w || f.h !== hh) { f.w = w; f.h = hh; f.rozmiar(w, hh, Math.min(2, window.devicePixelRatio || 1)); }
    f.moc = gra ? 1 : .5; f.rysuj(t);
  }
}
requestAnimationFrame(falaKlatka);
function renderNow() { renderBar(); renderFull(); LY.render(); if (EK) EK.render(); }

// ---------------------------------------------------------------- pełny ekran odtwarzacza
function openFull() {
  if (!curId) return;
  const f = $('#full');
  f.hidden = false;
  document.body.classList.add('noscroll');
  pushOverlay('full');
  renderFull();
}
function closeFull() {
  const f = $('#full');
  if (!f || f.hidden) return;
  f.hidden = true;
  document.body.classList.remove('noscroll');
}
function renderFull() {
  const f = $('#full');
  if (!f || f.hidden) return;
  const m = S.tracks.get(curId);
  if (!m) return closeFull();
  f.dataset.tint = m.id;
  f.style.setProperty('--tint', colorOf(m.id));
  const words = LY.card(m.id);
  f.classList.toggle('has-ly', !!words);
  f.replaceChildren(h('div', { class: 'full-in' },
    h('header', { class: 'full-top' },
      h('button', { class: 'iconbtn', 'aria-label': 'Zamknij', onclick: () => history.back() }, ic('down', 30)),
      h('div', { class: 'full-ctx' }, h('span', {}, S.ctx && S.ctx.type === 'pl' ? 'Odtwarzanie z playlisty' : 'Odtwarzanie z biblioteki'), h('b', {}, (S.ctx && S.ctx.name) || 'Wszystkie utwory')),
      h('button', { class: 'iconbtn', 'aria-label': 'Więcej opcji', onclick: () => openTrackMenu(m.id, S.ctx) }, ic('more', 26))),
    h('div', { class: 'full-art' }, h('img', { src: coverUrl(m.id), alt: '' })),
    h('canvas', { class: 'fala fala-pelna', 'aria-hidden': 'true' }),
    h('div', { class: 'full-meta' },
      h('div', {}, h('h2', { class: 'full-title' }, m.title), h('p', { class: 'full-sub' }, subOf(m))),
      S.cached.has(m.id) ? h('span', { class: 'full-dl', title: 'Na urządzeniu' }, ic('dl', 22, 'acc')) : null,
      m.source === 'lib' ? h('button', { class: 'iconbtn full-share', 'aria-label': 'Wyślij link', title: 'Wyślij link', onclick: () => shareTrack(m.id) }, ic('share', 24)) : null),
    h('div', { class: 'full-seek' }, seekRange(), h('div', { class: 'times' }, h('span', { class: 'js-cur' }, '0:00'), h('span', { class: 'js-dur' }, '0:00'))),
    h('div', { class: 'full-btns' },
      h('button', { class: 'iconbtn lg js-shuffle', 'aria-label': 'Losowo', onclick: () => setShuffle(!S.shuffle) }, ic('shuffle', 28)),
      h('button', { class: 'iconbtn xl', 'aria-label': 'Poprzedni', onclick: prev }, ic('prev', 40)),
      h('button', { class: 'playbtn big js-play js-pp', 'aria-label': 'Odtwórz', onclick: toggle }, ic('play', 34)),
      h('button', { class: 'iconbtn xl', 'aria-label': 'Następny', onclick: () => next(true) }, ic('next', 40)),
      h('button', { class: 'iconbtn lg js-repeat', 'aria-label': 'Powtarzanie', onclick: cycleRepeat }, ic('repeat', 28))),
    h('div', { class: 'full-foot' },
      S.canVolume ? volumeCtl('wide') : h('span', { class: 'muted small' }, 'Głośność: przyciski telefonu'),
      h('button', { class: 'tvbtn js-tv big-ic', onclick: openTV }),
      words ? h('button', { class: 'iconbtn', 'aria-label': 'Tekst piosenki', onclick: () => LY.open() }, ic('mic', 24)) : null,
      h('button', { class: 'iconbtn', 'aria-label': 'Kolejka', onclick: openQueue }, ic('queue', 24))),
    h('button', { class: 'syncbtn full-sync js-sync', onclick: syncKlik })), words || '');
  renderPlayState();
  renderVolume();
  renderTV();
  onTime();
}

// ---------------------------------------------------------------- telewizor
// Aplikacja na Androidzie od 2.6: dostaje klucz łącznika, więc steruje telewizorem przez internet, a on nie pyta o pozwolenie.
async function apkKnown(v) {
  if (parseFloat(v) < 2.7) { S.apkStary = true; if (S.priv) renderAll(); if (parseFloat(v) < 2.6) return; }
  while (!S.priv) await sleep(1500);      // przed zalogowaniem nie ma jeszcze klucza
  const z = await ZD.forTv().catch(() => null);
  if (z) CAST.send({ t: 'klucz', ...z });
  CAST.send({ t: 'awaria' });
}
// Opis ostatniego błędu aplikacji na telefonie. Pokazujemy go raz; zdalnie odczytuje go też „opis” w zdalnie.js.
const WYJSCIE = { 2: 'zatrzymana przez system', 3: 'brak pamięci', 4: 'błąd', 5: 'błąd systemowy', 6: 'nie odpowiadała', 7: 'błąd startu', 9: 'za duże zużycie' };
function apkAwaria(o) {
  S.awaria = o;
  const zle = (o.wyjscia || []).filter((x) => [4, 5, 6, 7, 9].includes(x.powod)), at = Math.max(o.czas || 0, ...zle.map((x) => x.czas));
  if (at && at > (S.settings.awaria || 0) && Date.now() - at < 7 * 864e5) { S.awariaAt = at; if (location.hash === '' || /^#\/?$/.test(location.hash)) renderAll(); }
}
const apkOpis = () => { const o = S.awaria || {}, d = (t) => new Date(t).toLocaleString('pl-PL'); return ['Muzyka ' + VERSION + ', aplikacja ' + (CAST.appVersion() || 'brak'), o.opis ? d(o.czas) + ' ' + o.opis : '', ...(o.wyjscia || []).map((x) => d(x.czas) + ' ' + (WYJSCIE[x.powod] || 'powód ' + x.powod) + ' (' + x.waga + ') ' + (x.opis || '')), '--', o.dziennik || ''].filter(Boolean).join('\n'); };
function awariaBox() {
  if (!S.awariaAt) return null;
  const koniec = () => { S.settings.awaria = S.awariaAt; saveSettings(); S.awariaAt = 0; CAST.send({ t: 'awaria', ok: true }); renderAll(); };
  return h('div', { class: 'wgr w-home nowy-prog awaria' }, h('b', {}, 'Aplikacja ostatnio sama się wyłączyła'), h('p', {}, new Date(S.awariaAt).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '. Opis pomoże to naprawić: skopiuj go i wklej Claude\'owi.'),
    h('div', {}, h('button', { class: 'pill sm', onclick: async () => { toast((await copyText(apkOpis())) ? 'Opis skopiowany.' : 'Nie udało się skopiować.'); koniec(); } }, 'Kopiuj opis'), h('button', { class: 'pill ghost sm', onclick: koniec }, 'Ukryj')));
}
const tvLabel = () => (ZD.on ? (ZD.linking ? 'Szukam: ' : 'Gra na: ') + (ZD.tv || '') : RZ.on ? (TV.linking ? 'Szukam: ' : 'Razem z: ') : TV.linking ? 'Łączę z: ' : 'Gra na: ') + (ZD.on && ZD.tv ? '' : TV.name);
function renderTV() {
  const label = TV.on ? tvLabel() : lost ? 'Połącz ponownie z: ' + lost.name : 'Graj na telewizorze';
  for (const b of $$('.js-tv')) {
    const big = b.classList.contains('big-ic');
    b.replaceChildren(ic(ZD.on ? zdIcon() : RZ.on ? 'people' : TV.on ? 'tvOn' : 'tv', big ? 24 : 20));
    if (big && (TV.on || lost)) b.append(h('span', {}, TV.on ? TV.name : 'Połącz: ' + lost.name));
    b.classList.toggle('acc', TV.on);
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  const sub = $('.np-sub'), m = S.tracks.get(curId);
  if (sub && m) { sub.textContent = TV.on ? tvLabel() : subOf(m); sub.classList.toggle('acc', TV.on); }
  renderSync();
}
async function openTV() {
  if (RZ.on) return razemSheet();
  if (ZD.on) return zdSheet();
  if (TV.on && TV.own && TV.linking && !PROG) { TV.send({ t: 'przywolaj' }); return toast('Włączam telewizor…'); }   // był połączony, a zgasł
  if (TV.on && !(PROG && TV.linking)) return tvSheet();
  if (!navigator.onLine) return toast('Do grania na telewizorze potrzebny jest internet.');
  if (PROG) return linkTV();
  if (castable()) {
    for (const b of $$('.js-tv')) b.classList.add('loading');
    const t0 = Date.now(), ok = await TV.boot();
    // Na Androidzie Chrome szuka telewizora na dobre dopiero w swoim oknie wyboru (i tam pyta o dostęp do sieci),
    // więc otwieramy je zawsze, nawet gdy na razie nic nie widać.
    for (let i = 0; ok && !IS_ANDROID && !TV.devices && i < 12; i++) await sleep(200);
    for (let i = 0; ok && IN_APK && !TV.native && !oldAsked && i < 12; i++) await sleep(250);
    for (const b of $$('.js-tv')) b.classList.remove('loading');
    if (ok && IN_APK && !TV.native && !oldAsked) { oldAsked = true; return oldApp(); }
    if (ok && Date.now() - t0 > 4500) return toast('Gotowe. Dotknij ikonki telewizora jeszcze raz.'); // okno musi wyjść prosto z dotknięcia
    if (ok) {
      if (!IS_ANDROID && !TV.devices) return tvHelp(true);
      if (!(await TV.pick(!!lost)) && !TV.on && !TV.devices) tvHelp(true);
      return;
    }
  }
  if (audio.webkitShowPlaybackTargetPicker && audio.src) return audio.webkitShowPlaybackTargetPicker(); // iPhone: AirPlay
  tvHelp(false);
}
// Aplikacja sprzed wersji 2.0 łączy się przez Chrome, a on gubi telewizor po zgaszeniu ekranu.
function oldApp() {
  const info = h('p', { class: 'tv-info' });
  tvInfo().then((t) => { info.textContent = t; });
  sheet('Zainstaluj nową aplikację Muzyka', h('div', { class: 'prompt' },
    h('p', {}, 'Ta łączy się z telewizorem przez Chrome, a on gubi połączenie po zgaszeniu ekranu. Nowa aplikacja trzyma je sama. Instaluje się na starą, hasło i piosenki zostają.'),
    h('p', {}, 'Jeśli już ją masz, zamknij Muzykę całkiem i otwórz ponownie.'),
    h('div', { class: 'row-btns end' },
      h('button', { class: 'pill ghost sm', onclick: () => { closeSheet(); TV.pick(!!lost); } }, 'Połącz po staremu'),
      h('button', { class: 'pill sm', onclick: () => { location.href = 'Muzyka.apk'; } }, 'Pobierz nową')),
    info));
}
function tvSheet() {
  const info = h('p', { class: 'tv-info' });
  tvInfo().then((t) => { info.textContent = t; });
  sheet('Gra na: ' + TV.name, h('div', { class: 'acts' },
    TV.canVolume ? h('div', { class: 'tv-vol' }, volumeCtl('wide')) : null,
    act('sync', 'Odłącz (telewizor gra dalej)', () => odlacz()),
    act('phone', 'Przenieś muzykę tutaj (telewizor milknie)', () => TV.stop()),
    PROG ? act('tv', 'Zmień telewizor', () => { TV.stop(); progTv({ t: 'zapomnij' }); }) : null,
    TV.own ? act('tv', 'Pokaż Muzykę na telewizorze', () => { TV.send({ t: 'przywolaj' }); closeSheet(); }) : null,
    TV.own && TV.saved && TV.saved[1] ? h('p', { class: 'sheet-note' }, TV.saved[0] >= TV.saved[1] ? 'Cała muzyka jest zapisana na telewizorze.' : 'Na telewizorze zapisano ' + TV.saved[0] + ' z ' + TV.saved[1] + ' utworów. Reszta pobiera się sama w czasie grania.') : null,
    TV.own ? toggleRow('Tryb nocny na telewizorze', 'Czarny ekran, widać tylko tekst piosenki.', TV.night, (v) => { TV.night = v; TV.send({ t: 'noc', on: v }); }) : null,
    TV.own && TV.waves != null ? toggleRow('Fale na telewizorze', 'Złota linia pokazuje główną melodię.', TV.waves, (v) => { TV.waves = v; TV.send({ t: 'fale', on: v }); }) : null,
    S.films[curId] && !TV.own ? toggleRow('Teksty na telewizorze', 'Na ekranie widać słowa piosenki.', S.settings.tvWords !== false, (v) => {
      S.settings.tvWords = v; saveSettings();
      if (TV.on && TV.hasMedia()) TV.load({ at: lyTime(), autoplay: TV.playing });
    }) : null,
    IN_APK && !TV.native ? act('dl', 'Zainstaluj nowszą aplikację (stałe połączenie)', () => { location.href = 'Muzyka.apk'; }) : null,
    h('p', { class: 'sheet-note' }, (PROG ? 'Telewizor gra sam. Program trzyma połączenie i po przerwie łączy się od nowa.' : TV.native ? 'Połączenie trzyma aplikacja, także przy zgaszonym ekranie. Przyciski są na ekranie blokady, a głośność telewizora zmieniasz też bocznymi przyciskami telefonu.' : IS_ANDROID ? 'Możesz zgasić ekran. Przyciski do telewizora są też na ekranie blokady.' : 'Telewizor gra sam. Możesz zamknąć odtwarzacz.') + (TV.canVolume ? '' : ' Głośność zmieniasz pilotem.')), info));
  renderVolume();
}
// Krótki opis urządzenia na dole pomocy — wystarczy zrzut ekranu, żeby było wiadomo, co nie gra.
async function tvInfo() {
  const out = ['Muzyka ' + VERSION];
  try {
    const u = await navigator.userAgentData.getHighEntropyValues(['platformVersion', 'model', 'fullVersionList']);
    const b = (u.fullVersionList || []).find((x) => !/Not|Chromium/.test(x.brand));
    out.push([u.platform, String(u.platformVersion).split('.')[0]].join(' '), u.model, b ? b.brand + ' ' + b.version.split('.')[0] : '');
  } catch { out.push((navigator.userAgent.match(/(Chrome|Firefox|Version)\/\d+/) || [''])[0]); }
  if (navigator.connection && navigator.connection.type) out.push('sieć ' + navigator.connection.type);
  out.push('telewizor ' + TV.state(), TV.native ? 'przez aplikację ' + TV.appVersion() : IN_APK ? 'aplikacja bez połączenia' : '');
  return out.filter(Boolean).join(', ');
}
function tvHelp(search) {
  const cell = navigator.connection && navigator.connection.type === 'cellular';
  const info = h('p', { class: 'tv-info' });
  tvInfo().then((t) => { info.textContent = t; });
  sheet('Graj na telewizorze', h('div', { class: 'prompt' },
    h('p', {}, cell ? 'Telefon korzysta teraz z danych komórkowych. Włącz Wi-Fi, to samo co w telewizorze.' : search ? 'Nie widzę telewizora. Sprawdź trzy rzeczy:' : 'Ta przeglądarka nie wysyła muzyki na telewizor. Co zrobić:'),
    h('ol', { class: 'steps' }, (search
      ? ['Telewizor jest włączony.', ['To urządzenie i telewizor są w tym samym ', h('span', { class: 'nb' }, 'Wi-Fi'), '.'], IS_ANDROID ? 'Chrome ma zgodę „Urządzenia w pobliżu” (Ustawienia telefonu → Aplikacje → Chrome → Uprawnienia).' : 'Telewizor ma Chromecast, Google TV albo Android TV.']
      : ['Otwórz muzyka.fbcontrol.pl w Chrome na komputerze albo na telefonie z Androidem.', 'Dotknij tej samej ikonki telewizora i wybierz telewizor z listy.']).map((t) => h('li', {}, t))),
    h('div', { class: 'row-btns end' },
      h('button', { class: 'pill ghost sm', onclick: () => closeSheet() }, 'Zamknij'),
      search ? h('button', { class: 'pill sm', onclick: () => { closeSheet(); TV.pick(); } }, 'Szukaj jeszcze raz') : null),
    info));
}

// ---------------------------------------------------------------- wspólne słuchanie: ekran
const face = (n) => h('span', { class: 'face', 'aria-hidden': 'true' }, (String(n).replace(/^Telefon\s+/, '').trim()[0] || '?').toUpperCase());
const needName = (then) => { if (S.settings.nick) return then(); promptSheet('Jak masz na imię?', '', 'Dalej', (v) => { setNick(v); setTimeout(then, 350); }); };
function setNick(v) { S.settings.nick = v.trim().slice(0, 24); saveSettings(); RZ.changed(); }
function nearRow(p) {
  const wait = RZ.waiting(p.dev), inIt = RZ.on || RZ.guests.size;
  const row = h('div', { class: 'near-row' }, face(p.name),
    h('span', { class: 'near-txt' }, h('b', {}, p.name), h('small', {}, wait ? 'Czekam na zgodę…' : p.with ? 'Słucha razem z: ' + p.with : p.playing ? 'Gra: ' + p.song : 'W tym samym Wi-Fi')));
  if (wait || inIt || p.with) return row;
  if (p.playing) row.append(h('button', { class: 'pill sm', onclick: () => needName(() => RZ.join(p)) }, 'Dołącz'));
  else row.append(h('button', { class: 'pill sm', disabled: !curId, onclick: () => needName(() => RZ.invite(p)) }, 'Zaproś'));
  return row;
}
function renderRazem() {
  for (const b of $$('.js-razem')) { b.classList.toggle('acc', RZ.on || !!RZ.guests.size); b.classList.toggle('dot', !!RZ.near.size && !RZ.on && !RZ.guests.size); }
  const el = $('#near');
  if (el) {
    const live = RZ.on ? 'Słuchacie razem. Gra: ' + RZ.name : RZ.guests.size ? 'Słuchają z Tobą: ' + [...RZ.guests.values()].map((c) => c.name).join(', ') : '';
    el.replaceChildren(...(live ? [h('button', { class: 'near-row live', onclick: razemSheet }, face(RZ.on ? RZ.name : [...RZ.guests.values()][0].name), h('span', { class: 'near-txt' }, h('b', {}, live), h('small', {}, 'Dotknij, żeby zobaczyć szczegóły')))]
      : [...RZ.near.values()].slice(0, 3).map(nearRow)));
  }
  const box = $('#razemBox');
  if (box) box.replaceChildren(...razemBody());
}
function razemBody() {
  if (!RZ.ready) return [h('p', { class: 'sheet-note' }, IN_APK ? 'Do wspólnego słuchania potrzebna jest nowsza aplikacja Muzyka (od wersji ' + RZ_APK + '). Instaluje się na starą, hasło i piosenki zostają. Potem zamknij Muzykę całkiem i otwórz ponownie.' : 'Wspólne słuchanie działa w aplikacji Muzyka na Androidzie.'),
    h('div', { class: 'row-btns end' }, h('button', { class: 'pill sm', onclick: () => { location.href = 'Muzyka.apk'; } }, 'Pobierz nową'))];
  if (RZ.on) return [
    h('div', { class: 'near-row' }, face(RZ.name), h('span', { class: 'near-txt' }, h('b', {}, RZ.name), h('small', {}, RZ.tv ? 'Gra na telewizorze: ' + RZ.tv : 'Muzyka gra na telefonie tej osoby'))),
    h('p', { class: 'sheet-note' }, 'Możesz zmieniać i dodawać piosenki, wszyscy widzą to samo.' + ((RZ.people || []).length > 2 ? ' Słuchacie: ' + RZ.people.join(', ') + '.' : '')),
    toggleRow('Graj też na moim telefonie', 'Równo z drugą osobą, dobre w innym pokoju.', echoOn, (v) => { echoOn = v; echo(); }),
    act('close', 'Zakończ wspólne słuchanie', () => RZ.leave())];
  const guests = [...RZ.guests.values()], near = [...RZ.near.values()].filter((p) => !guests.some((g) => g.dev === p.dev));
  return [
    ...guests.map((c) => h('div', { class: 'near-row' }, face(c.name), h('span', { class: 'near-txt' }, h('b', {}, c.name), h('small', {}, 'Słucha razem z Tobą')), h('button', { class: 'pill ghost sm', onclick: () => RZ.kick(c.nr) }, 'Zakończ'))),
    ...near.map(nearRow),
    !guests.length && !near.length ? h('p', { class: 'sheet-note' }, S.settings.razem === false ? 'Włącz przełącznik poniżej, żeby widzieć inne osoby.' : 'Na razie nikogo nie widać. Druga osoba musi mieć otwartą aplikację Muzyka i być w tym samym Wi-Fi.') : null,
    toggleRow('Widać mnie w tym Wi-Fi', 'Tylko osobom z tą samą biblioteką. Dołączyć mogą po Twojej zgodzie.', S.settings.razem !== false, (v) => { S.settings.razem = v; saveSettings(); RZ.setVisible(v); renderRazem(); }),
    act('edit', 'Imię: ' + (S.settings.nick || deviceName), () => promptSheet('Jak masz na imię?', S.settings.nick || '', 'Zapisz', setNick))].filter(Boolean);
}
function razemSheet() { sheet('Słuchajcie razem', h('div', { class: 'acts', id: 'razemBox' }, razemBody())); }
// Ktoś obok pyta (rola: kim ja mam być). Bez odpowiedzi albo po zamknięciu okna: nie.
function askRazem(c, role) {
  return new Promise((done) => {
    let end = (v) => { end = () => {}; clearInterval(t); clearTimeout(z); done(v); };
    const host = role === 'gospodarz', box = h('div', { class: 'prompt' },
      h('p', {}, host ? 'Ta osoba zobaczy, co grasz, i będzie mogła zmieniać oraz dodawać piosenki. Muzyka gra dalej u Ciebie.' : 'Muzyka zagra u tej osoby, a Ty będziesz zmieniać i dodawać piosenki ze swojego telefonu.'),
      h('div', { class: 'row-btns end' },
        h('button', { class: 'pill ghost sm', onclick: () => { end(false); closeSheet(); } }, 'Nie teraz'),
        h('button', { class: 'pill sm', onclick: () => { end(true); closeSheet(); } }, host ? 'Wpuść' : 'Dołącz')));
    sheet(host ? c.name + ' chce słuchać razem z Tobą' : c.name + ' zaprasza do wspólnego słuchania', box);
    const t = setInterval(() => { if (!box.isConnected) end(false); }, 400), z = setTimeout(() => { if (box.isConnected) closeSheet(); end(false); }, 40000);
    if (navigator.vibrate) navigator.vibrate([60, 80, 60]);
  });
}

// Kod QR z telewizora: #/tv/<adres w domowej sieci>/<klucz publiczny telewizora>. Po zgodzie telewizor dostaje klucz biblioteki.
async function loginTV(x) {
  const m = x.match(/^((?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))[\d.]*:\d{2,5})\/([A-Za-z0-9_-]{87})$/);
  if (!m) return toast('Ten kod z telewizora jest niepełny. Zeskanuj go jeszcze raz.');
  const pub = K.fromB64(m[2]);
  const { checkCode } = await import('./ekran-kod.js?v=' + VERSION);
  sheet('Zalogować telewizor?', h('div', { class: 'prompt' },
    h('p', {}, 'Telewizor dostanie dostęp do całej Twojej muzyki. Zgódź się tylko wtedy, gdy stoi przed Tobą i pokazuje ten kod kontrolny:'),
    h('p', { class: 'tv-kod' }, await checkCode(pub)),
    h('div', { class: 'row-btns end' },
      h('button', { class: 'pill ghost sm', onclick: () => closeSheet() }, 'Anuluj'),
      h('button', { class: 'pill sm', onclick: async () => {
        const saved = await DB.get('kv', 'key') || JSON.parse(sessionStorage.getItem('mzk.key') || 'null');
        if (!saved) return toast('Najpierw zaloguj się w Muzyce na tym telefonie.');
        location.href = 'http://' + m[1] + '/l?d=' + K.toB64u(await K.sealJSON({ d: saved.d, pub: saved.pub }, pub));
      } }, 'Zaloguj telewizor'))));
}

// ---------------------------------------------------------------- nakładki (arkusze) i historia
function pushOverlay(kind) {
  S.overlays.push(kind);
  history.pushState({ overlay: kind }, '');
}
function onPop() {
  const top = S.overlays.pop();
  if (top === 'full') return closeFull();
  if (top === 'lyr') { LY.close(); if ($('#full').hidden) document.body.classList.remove('noscroll'); return; }
  if (top === 'sheet') return closeSheet(true);
  if (S.priv && !S.pendingCode) route();
}
function sheet(title, body, { wide = false } = {}) {
  const wrap = $('#sheet');
  wrap.hidden = false;
  wrap.replaceChildren(h('div', { class: 'scrim', onclick: () => history.back() }),
    h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Opcje' },
      h('div', { class: 'grab', 'aria-hidden': 'true' }),
      title ? h('h3', { class: 'sheet-title' }, title) : null,
      body));
  if (S.overlays[S.overlays.length - 1] !== 'sheet') pushOverlay('sheet');
  const first = wrap.querySelector('input, button.act');
  if (first && first.tagName === 'INPUT') setTimeout(() => first.focus(), 60);
}
function closeSheet(fromPop) {
  const wrap = $('#sheet');
  if (!wrap || wrap.hidden) return;
  wrap.hidden = true;
  wrap.replaceChildren();
  if (!fromPop && S.overlays[S.overlays.length - 1] === 'sheet') history.back();
}
function act(icon, label, fn, cls = '') {
  return h('button', { class: 'act ' + cls, onclick: async () => { closeSheet(); await sleep(30); fn(); } }, ic(icon, 22), h('span', {}, label));
}
function trackHead(id) {
  const m = S.tracks.get(id);
  return h('div', { class: 'sheet-track' }, img(id, 'st-art'), h('div', {}, h('b', {}, m.title), h('span', {}, subOf(m))));
}
function openTrackMenu(id, ctx, pl, index) {
  const m = S.tracks.get(id);
  if (!m) return;
  const isLib = m.source === 'lib';
  sheet(null, h('div', { class: 'acts' },
    trackHead(id),
    isLib ? act('share', 'Wyślij link', () => shareTrack(id)) : null,
    act('plAdd', 'Dodaj do playlisty', () => openAddToPl(id)),
    pl ? act('close', 'Usuń z tej playlisty', () => removeFromPl(pl, index)) : null,
    act('playNext', 'Zagraj jako następny', () => playNext(id)),
    act('queue', 'Dodaj do kolejki', () => addToQueue(id)),
    (!isLib || S.token) ? act('edit', 'Zmień nazwę', () => renameTrack(id)) : null,
    !isLib && S.token ? act('upload', 'Wyślij do biblioteki (wszystkie urządzenia)', () => uploadTrack(id).catch((e) => toast('Nie udało się wysłać: ' + e.message))) : null,
    act('save', 'Zapisz plik na urządzeniu', () => saveFile(id)),
    (!isLib || S.token) ? act('trash', isLib ? 'Usuń z biblioteki' : 'Usuń z tego urządzenia', () => deleteTrack(id), 'danger') : null,
    isLib && !S.token ? h('p', { class: 'sheet-note' }, 'Zmiana nazwy i usuwanie utworów z biblioteki działają po włączeniu synchronizacji (Ustawienia).') : null));
}
function openCreateMenu() {
  sheet('Utwórz', h('div', { class: 'acts' },
    act('plAdd', 'Nowa playlista', () => newPlaylist()),
    act('upload', 'Dodaj pliki z urządzenia (MP3, M4A, MP4)', () => $('#file').click())));
}
function openPlMenu(pl) {
  sheet(pl.name, h('div', { class: 'acts' },
    act('plAdd', 'Dodaj utwory', () => openAddSongs(pl)),
    act('edit', 'Zmień nazwę', () => renamePl(pl)),
    plIds(pl).length > 1 ? act('up', 'Zmień kolejność / usuń utwory', () => { S.editPl = true; renderMain(true); }) : null,
    act('trash', 'Usuń playlistę', () => deletePl(pl), 'danger')));
}
function promptSheet(title, value, okLabel, cb) {
  const inp = h('input', { type: 'text', value: value || '', maxlength: 80, class: 'text', enterkeyhint: 'done' });
  const form = h('form', { class: 'prompt', onsubmit: (e) => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; closeSheet(); cb(v); } },
    inp, h('div', { class: 'row-btns end' }, h('button', { type: 'button', class: 'pill ghost sm', onclick: () => closeSheet() }, 'Anuluj'), h('button', { type: 'submit', class: 'pill sm' }, okLabel)));
  sheet(title, form);
  setTimeout(() => { inp.focus(); inp.select(); }, 80);
}
function confirmSheet(title, text, okLabel, cb) {
  sheet(title, h('div', { class: 'prompt' }, h('p', {}, text),
    h('div', { class: 'row-btns end' }, h('button', { class: 'pill ghost sm', onclick: () => closeSheet() }, 'Anuluj'),
      h('button', { class: 'pill sm danger-fill', onclick: () => { closeSheet(); cb(); } }, okLabel))));
}
function openQueue() {
  const rest = S.queue.slice(S.qi + 1);
  const m = S.tracks.get(curId);
  const row = (id, i) => h('button', { class: 'q-row', onclick: () => { closeSheet(); playAt(S.qi + 1 + i); } }, img(id, 'st-art'), h('span', {}, h('b', {}, S.tracks.get(id).title), h('small', {}, subOf(S.tracks.get(id)))));
  sheet('Kolejka', h('div', { class: 'queue' },
    m ? [h('h4', {}, 'Teraz gra'), h('div', { class: 'q-row cur' }, img(curId, 'st-art'), h('span', {}, h('b', {}, m.title), h('small', {}, subOf(m))))] : h('p', { class: 'muted' }, 'Nic teraz nie gra.'),
    rest.length ? [h('h4', {}, 'Następne' + (S.ctx ? ' z: ' + S.ctx.name : '')), ...rest.slice(0, 60).map(row)] : null), { wide: true });
}

// ---------------------------------------------------------------- playlisty
async function savePl(pl, { quiet } = {}) {
  pl.updated = Date.now();
  pl.dirty = true;
  S.pls.set(pl.id, pl);
  await DB.put('pl', pl); tvLibSoon();
  if (!quiet) renderAll();
  pushSoon();
}
function newPlaylist(withTrack) {
  promptSheet('Nowa playlista', 'Moja playlista nr ' + (playlists().length + 1), 'Utwórz', async (name) => {
    const pl = { id: newPlId(), name, tracks: withTrack ? [withTrack] : [], created: Date.now() };
    await savePl(pl);
    toast(withTrack ? 'Dodano do „' + name + '”' : 'Utworzono „' + name + '”');
    if (!withTrack) go('#/p/' + encodeURIComponent(pl.id));
  });
}
function openAddToPl(id) {
  const list = playlists();
  sheet('Dodaj do playlisty', h('div', { class: 'acts' },
    h('button', { class: 'act', onclick: () => { closeSheet(); setTimeout(() => newPlaylist(id), 60); } }, ic('add', 22), h('span', {}, 'Nowa playlista')),
    list.map((p) => h('button', { class: 'act pl-pick', onclick: async () => {
      closeSheet();
      if (p.tracks.includes(id)) return toast('Ten utwór już jest w „' + p.name + '”');
      p.tracks.push(id); await savePl(p); toast('Dodano do „' + p.name + '”');
    } }, plArt(p), h('span', {}, p.name, h('small', {}, utw(plIds(p).length)))))));
}
function openAddSongs(pl) {
  const chosen = new Set();
  const all = libIds().filter((id) => !pl.tracks.includes(id));
  if (!all.length) return toast('Wszystkie utwory już są w tej playliście.');
  const btn = h('button', { class: 'pill sm', disabled: true, onclick: async () => {
    closeSheet();
    pl.tracks.push(...all.filter((id) => chosen.has(id)));
    await savePl(pl);
    toast('Dodano ' + utw(chosen.size));
  } }, 'Dodaj');
  const rows = all.map((id) => {
    const m = S.tracks.get(id);
    const cb = h('input', { type: 'checkbox', onchange: (e) => { e.target.checked ? chosen.add(id) : chosen.delete(id); btn.disabled = !chosen.size; btn.textContent = chosen.size ? 'Dodaj (' + chosen.size + ')' : 'Dodaj'; } });
    return h('label', { class: 'pick' }, img(id, 'st-art'), h('span', {}, h('b', {}, m.title), h('small', {}, subOf(m))), cb, h('span', { class: 'tick', 'aria-hidden': 'true' }, ic('check', 16)));
  });
  sheet('Dodaj do „' + pl.name + '”', h('div', { class: 'picker' }, h('div', { class: 'pick-list' }, rows), h('div', { class: 'row-btns end sticky' }, h('button', { class: 'pill ghost sm', onclick: () => closeSheet() }, 'Anuluj'), btn)), { wide: true });
}
function renamePl(pl) { promptSheet('Nazwa playlisty', pl.name, 'Zapisz', async (name) => { pl.name = name; await savePl(pl); }); }
function deletePl(pl) {
  confirmSheet('Usunąć playlistę?', '„' + pl.name + '” zniknie ze wszystkich urządzeń. Utwory zostaną w bibliotece.', 'Usuń', async () => {
    if (pl.synced) { pl.deleted = true; pl.updated = Date.now(); await DB.put('pl', pl); pushSoon(); }
    else { await DB.del('pl', pl.id); S.pls.delete(pl.id); }
    if (S.ctx && S.ctx.id === pl.id) S.ctx = { type: 'all', name: 'Wszystkie utwory' };
    go('#/biblioteka');
    renderAll();
    toast('Usunięto playlistę');
  });
}
async function movePl(pl, i, dir) {
  const ids = plIds(pl);
  const j = i + dir;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  pl.tracks = ids;
  await savePl(pl);
}
async function removeFromPl(pl, i) {
  const ids = plIds(pl);
  const [gone] = ids.splice(i, 1);
  pl.tracks = ids;
  await savePl(pl);
  const m = S.tracks.get(gone);
  toast('Usunięto' + (m ? ' „' + m.title + '”' : '') + ' z playlisty');
}

// ---------------------------------------------------------------- utwory: zmiana nazwy, usuwanie, zapis, wysyłka
function renameTrack(id) {
  const m = S.tracks.get(id);
  promptSheet('Nazwa utworu', m.title, 'Zapisz', async (title) => {
    if (m.source === 'lib') {
      if (!S.token) return toast('Włącz synchronizację, żeby zmieniać nazwy w bibliotece.');
      const meta = { ...m, title, u: Date.now() };
      const clean = metaPublic(meta);
      try {
        const s = await shareInfo(id).catch(() => null);
        await commitFiles([{ path: `data/t/${id}.m`, data: await K.sealJSON(clean, S.pub) }, ...(s ? [await shareFile(id, meta, s)] : [])], (idx) => {
          const t = idx.tracks.find((x) => x.id === id); if (t) t.u = meta.u; return idx;
        }, 'Zmiana nazwy utworu');
      } catch (e) { return toast('Nie udało się zapisać: ' + e.message); }
      Object.assign(m, { title, u: meta.u });
    } else m.title = title;
    await DB.put('meta', m);
    if (curId === id) updateMediaSession(m);
    renderAll();
  });
}
// Link do jednego utworu: odbiorca słucha bez hasła, reszty biblioteki nie widzi (opis w crypto.js).
const shareOk = new Set();
async function shareInfo(id) {
  const k = await TV.keyOf(S.tracks.get(id));
  if (!k || !k.a) throw new Error('brak klucza utworu');
  const code = await K.shareCode(K.fromB64(k.a));
  return { k, code, path: `s/${await K.shareName(code)}.s`, url: new URL('u/#' + code, BASE).href };
}
const shareFile = async (id, m, s) => ({ path: 'data/' + s.path, data: await K.sealShare(K.shareRec(id, m, K.fromB64(s.k.a), s.k.c && K.fromB64(s.k.c)), s.code) });
async function shareUrl(id) {
  const s = await shareInfo(id);
  if (!shareOk.has(id)) {
    const r = await fetch(dataUrl(s.path), { method: 'HEAD' });
    if (!r.ok) {
      if (r.status !== 404 || !S.token) throw new Error('serwer ' + r.status);
      await commitFiles([await shareFile(id, S.tracks.get(id), s)], null, 'Link do utworu');
    }
    shareOk.add(id);
  }
  return s.url;
}
async function shareTrack(id) {
  const m = S.tracks.get(id);
  let url;
  try { url = await shareUrl(id); }
  catch (e) { console.warn('link', e); return toast(navigator.onLine ? 'Nie udało się przygotować linku. Spróbuj za chwilę.' : 'Do wysłania linku potrzebny jest internet.'); }
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: m.title, text: m.title, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  if (await copyText(url)) return toast('Skopiowano link do „' + m.title + '”. Wklej go w wiadomości.');
  promptSheet('Link do utworu', url, 'Gotowe', () => {});
}
function metaPublic(m) {
  const { id, source, ...rest } = m;
  return rest;
}
function deleteTrack(id) {
  const m = S.tracks.get(id);
  const isLib = m.source === 'lib';
  confirmSheet(isLib ? 'Usunąć z biblioteki?' : 'Usunąć z urządzenia?',
    isLib ? '„' + m.title + '” zniknie ze wszystkich urządzeń i playlist.' : '„' + m.title + '” zniknie z tego urządzenia.',
    'Usuń', async () => {
      if (isLib) {
        try {
          const files = [{ path: `data/t/${id}.a` }, { path: `data/t/${id}.m` }];
          if (m.cover) files.push({ path: `data/t/${id}.c` });
          if (LY.has(id)) files.push({ path: `data/t/${id}.l` });
          if (S.films[id]) files.push({ path: `data/t/${id}.v` });
          if (S.fale[id]) files.push({ path: `data/t/${id}.f` });
          const s = await shareInfo(id).catch(() => null);
          if (s && (await fetch(dataUrl(s.path), { method: 'HEAD', cache: 'no-store' })).ok) files.push({ path: 'data/' + s.path });
          await commitFiles(files, (idx) => { idx.tracks = idx.tracks.filter((t) => t.id !== id); return idx; }, 'Usunięto utwór');
        } catch (e) { return toast('Nie udało się usunąć: ' + e.message); }
      }
      if (curId === id) { if (TV.on) TV.play(false); else audio.pause(); }
      for (const p of S.pls.values()) if (p.tracks.includes(id)) { p.tracks = p.tracks.filter((x) => x !== id); await savePl(p, { quiet: true }); }
      S.queue = S.queue.filter((x) => x !== id); S.order = S.order.filter((x) => x !== id);
      if (curId === id) { curId = S.queue[S.qi] || null; if (curId) playAt(S.qi, { autoplay: false }); else { audio.removeAttribute('src'); audio.load(); } }
      await forgetTrack(id);
      saveState();
      renderAll();
      toast('Usunięto „' + m.title + '”');
    });
}
async function saveFile(id) {
  const m = S.tracks.get(id);
  let blob = await getBlob('audio', id);
  if (!blob) { try { blob = await fetchAudio(id); } catch (e) { return toast('Nie udało się pobrać: ' + e.message); } }
  const ext = m.ext || (/mpeg/.test(m.mime) ? 'mp3' : 'm4a');
  const a = h('a', { href: URL.createObjectURL(blob), download: m.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.' + ext });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
const uploading = new Set();
async function uploadTrack(id) {
  if (!S.token) throw new Error('synchronizacja jest wyłączona');
  if (uploading.has(id)) return;
  const m = S.tracks.get(id);
  if (!m || m.source !== 'local') return;
  uploading.add(id);
  toast('Wysyłam „' + m.title + '” do biblioteki…');
  try {
    const blob = await getBlob('audio', id);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const cover = await getBlob('cover', id);
    const meta = { ...metaPublic(m), u: Date.now() };
    const a = await K.sealKeyed(bytes, S.pub);
    const c = cover ? await K.sealKeyed(new Uint8Array(await cover.arrayBuffer()), S.pub) : null;
    const code = await K.shareCode(a.key);
    const files = [
      { path: `data/t/${id}.a`, data: a.data },
      { path: `data/t/${id}.m`, data: await K.sealJSON(meta, S.pub) },
    ];
    if (c) files.push({ path: `data/t/${id}.c`, data: c.data });
    files.push({ path: `data/s/${await K.shareName(code)}.s`, data: await K.sealShare(K.shareRec(id, meta, a.key, c && c.key), code) });
    const hh = K.hex((await K.sha256(bytes)).slice(0, 8));
    await commitFiles(files, (idx) => { if (!idx.tracks.some((t) => t.id === id)) idx.tracks.push({ id, h: hh, added: m.added, u: meta.u, ...(m.born ? { p: m.born } : {}) }); return idx; }, 'Dodano utwór: ' + m.title.slice(0, 60));
    m.source = 'lib'; m.u = meta.u;
    await DB.put('meta', m);
    toast('„' + m.title + '” jest już na wszystkich urządzeniach.');
    renderAll();
  } finally { uploading.delete(id); }
}
async function uploadPending() {
  if (!S.token || !S.settings.autoUpload || !navigator.onLine) return;
  for (const m of [...S.tracks.values()].filter((x) => x.source === 'local')) {
    try { await uploadTrack(m.id); } catch (e) { console.warn('upload', e); toast('Nie udało się wysłać „' + m.title + '”: ' + e.message); break; }
  }
}

// ---------------------------------------------------------------- import plików z urządzenia
async function importFiles(files) {
  files = files.filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|mp4|aac|wav|ogg|opus|flac)$/i.test(f.name));
  if (!files.length) return toast('To nie wygląda na plik muzyczny.');
  const added = [];
  toast(files.length > 1 ? 'Dodaję ' + utw(files.length) + '…' : 'Dodaję „' + files[0].name + '”…');
  for (const f of files) {
    try {
      const id = newId();
      const buf = new Uint8Array(await f.arrayBuffer());
      const tags = readTags(buf) || {};
      const isVideo = /^video\//.test(f.type) || /\.mp4$/i.test(f.name);
      const mime = /mpeg|mp3/.test(f.type) || /\.mp3$/i.test(f.name) ? 'audio/mpeg' : (f.type && f.type.startsWith('audio/') ? f.type : /\.(m4a|mp4|aac)$/i.test(f.name) ? 'audio/mp4' : (f.type || 'audio/mpeg'));
      const blob = new Blob([buf], { type: mime });
      const duration = await probeDuration(blob);
      let cover = tags.cover || null;
      if (!cover && isVideo) cover = await videoFrame(f).catch(() => null);
      const meta = {
        id, title: tags.title || cleanName(f.name), artist: tags.artist || '', album: tags.album || '', genre: tags.genre || '',
        duration, mime, ext: (f.name.match(/\.([a-z0-9]+)$/i) || [, 'mp3'])[1].toLowerCase().replace('mp4', 'm4a'),
        size: blob.size, cover: cover ? cover.type || 'image/jpeg' : null, added: new Date().toISOString(), born: K.bornOf(buf), u: Date.now(), source: 'local',
      };
      await putBlob('audio', id, blob);
      if (cover) { await putBlob('cover', id, cover); await loadCover(id); }
      await DB.put('meta', meta);
      S.tracks.set(id, meta); S.cached.add(id);
      added.push(id);
    } catch (e) { console.warn(e); toast('Nie udało się dodać „' + f.name + '”: ' + e.message); }
  }
  if (!added.length) return;
  renderAll();
  toast(added.length > 1 ? 'Dodano ' + utw(added.length) : 'Dodano „' + S.tracks.get(added[0]).title + '”');
  if (S.route.name !== 'local' && S.route.name !== 'all') go(ROUTES.all);
  if (!curId) startList(libIds(), added[0], { type: 'all', name: 'Wszystkie utwory' });
  if (S.token && S.settings.autoUpload) uploadPending();
}
function cleanName(n) { return n.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()); }
function probeDuration(blob) {
  return new Promise((res) => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    const done = (d) => { URL.revokeObjectURL(url); res(isFinite(d) ? d : 0); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    setTimeout(() => done(a.duration || 0), 8000);
    a.src = url;
  });
}
function videoFrame(file) {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    const fail = (e) => { URL.revokeObjectURL(url); rej(e || new Error('frame')); };
    v.onerror = () => fail();
    v.onloadedmetadata = () => { v.currentTime = Math.min(20, (v.duration || 2) / 3); };
    v.onseeked = () => {
      try {
        const s = Math.min(720, v.videoWidth || 720);
        const c = document.createElement('canvas'); c.width = c.height = s;
        const side = Math.min(v.videoWidth, v.videoHeight);
        c.getContext('2d').drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, s, s);
        c.toBlob((b) => { URL.revokeObjectURL(url); b ? res(b) : rej(new Error('frame')); }, 'image/jpeg', 0.86);
      } catch (e) { fail(e); }
    };
    setTimeout(() => fail(new Error('timeout')), 12000);
    v.src = url;
  });
}
// Tagi ID3v2 (MP3) i MP4/M4A (iTunes) — tytuł, wykonawca, album, gatunek, okładka.
function readTags(u) {
  try {
    if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) return id3(u);
    if (String.fromCharCode(u[4], u[5], u[6], u[7]) === 'ftyp') return mp4tags(u);
  } catch (e) { console.warn('tags', e); }
  return null;
}
function id3(u) {
  const ver = u[3];
  const ss = (o) => (u[o] << 21) | (u[o + 1] << 14) | (u[o + 2] << 7) | u[o + 3];
  const end = 10 + ss(6);
  let o = 10;
  if (u[5] & 0x40) o += ver === 4 ? ss(10) : ((u[10] << 24) | (u[11] << 16) | (u[12] << 8) | u[13]) + 4;
  const out = {};
  const text = (b) => {
    const enc = b[0], d = b.subarray(1);
    let s = enc === 0 ? Array.from(d, (c) => String.fromCharCode(c)).join('') : enc === 3 ? new TextDecoder('utf-8').decode(d) : new TextDecoder(enc === 2 ? 'utf-16be' : 'utf-16').decode(d);
    return s.replace(/\u0000+$/g, '').replace(/^\uFEFF/, '').split('\u0000')[0].trim();
  };
  while (o + 10 < end) {
    const id = String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size = ver === 4 ? ss(o + 4) : (u[o + 4] << 24) | (u[o + 5] << 16) | (u[o + 6] << 8) | u[o + 7];
    const b = u.subarray(o + 10, o + 10 + size);
    if (id === 'TIT2') out.title = text(b);
    else if (id === 'TPE1') out.artist = text(b);
    else if (id === 'TALB') out.album = text(b);
    else if (id === 'TCON') out.genre = text(b).replace(/^\(\d+\)/, '');
    else if (id === 'APIC' && !out.cover) {
      const enc = b[0];
      let p = 1;
      let mime = '';
      while (b[p]) mime += String.fromCharCode(b[p++]);
      p += 2;
      if (enc === 1 || enc === 2) { while (p + 1 < b.length && !(b[p] === 0 && b[p + 1] === 0)) p += 2; p += 2; }
      else { while (p < b.length && b[p]) p++; p++; }
      out.cover = new Blob([b.slice(p)], { type: mime && mime.includes('/') ? mime : 'image/jpeg' });
    }
    o += 10 + size;
  }
  return out;
}
function mp4tags(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const out = {};
  const walk = (s, e, path) => {
    let o = s;
    while (o + 8 <= e) {
      let size = dv.getUint32(o);
      const type = String.fromCharCode(u[o + 4], u[o + 5], u[o + 6], u[o + 7]);
      let hdr = 8;
      if (size === 1) { size = Number(dv.getBigUint64(o + 8)); hdr = 16; }
      if (size === 0) size = e - o;
      if (size < 8 || o + size > e) break;
      const cs = o + hdr, ce = o + size;
      if (type === 'moov' || type === 'udta' || type === 'ilst') walk(cs, ce, path + '/' + type);
      else if (type === 'meta') walk(cs + 4, ce, path + '/meta');
      else if (path.endsWith('/ilst')) {
        let p = cs;
        while (p + 16 <= ce) {
          const ds = dv.getUint32(p), dt = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
          if (dt === 'data') {
            const kind = dv.getUint32(p + 8) & 0xffffff, val = u.subarray(p + 16, p + ds);
            const str = () => new TextDecoder().decode(val).trim();
            if (type === '\u00a9nam') out.title = str();
            else if (type === '\u00a9ART') out.artist = str();
            else if (type === '\u00a9alb') out.album = str();
            else if (type === '\u00a9gen') out.genre = str();
            else if (type === 'covr' && !out.cover) out.cover = new Blob([val.slice()], { type: kind === 14 ? 'image/png' : 'image/jpeg' });
          }
          if (ds < 8) break;
          p += ds;
        }
      }
      o += size;
    }
  };
  walk(0, u.length, '');
  return out;
}

// ---------------------------------------------------------------- ustawienia: synchronizacja, hasło, wylogowanie
async function enableSync(token) {
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(token)) return toast('To nie wygląda na klucz GitHub (zaczyna się od github_pat_).');
  toast('Sprawdzam klucz…');
  try {
    const r = await gh('GET', rp(''), null, { token });
    const repo = await r.json();
    if (repo.permissions && repo.permissions.push === false) throw new Error('klucz nie ma prawa zapisu');
    S.token = token;
    await commitFiles([{ path: 'data/sync.enc', data: await K.sealJSON({ token, at: new Date().toISOString() }, S.pub) }], null, 'Włączono synchronizację');
    await DB.put('kv', token, 'token');
    toast('Synchronizacja włączona.');
    for (const p of S.pls.values()) if (!p.synced) p.dirty = true;
    renderMain(true);
    refresh();
  } catch (e) {
    S.token = null;
    toast('Klucz nie działa: ' + e.message);
  }
}
function changePassword() {
  const err = h('p', { class: 'gate-err' });
  const f = h('form', { class: 'prompt', onsubmit: async (e) => {
    e.preventDefault();
    const old = $('#pwo').value, a = $('#pwn').value, b = $('#pwr').value;
    if (a.length < 6) { err.textContent = 'Nowe hasło: co najmniej 6 znaków.'; return; }
    if (a !== b) { err.textContent = 'Nowe hasła się różnią.'; return; }
    err.textContent = 'Zapisuję…';
    try {
      const { d, pub } = await K.unlock(S.keyinfo, old);
      const ki = await K.rewrap(d, pub, a);
      await commitFiles([{ path: 'data/keyinfo.json', data: new TextEncoder().encode(JSON.stringify(ki, null, 1)) }], null, 'Zmiana hasła');
      S.keyinfo = ki; await DB.put('kv', ki, 'keyinfo');
      closeSheet();
      toast('Hasło zmienione. Inne zalogowane urządzenia działają dalej.');
    } catch (e2) {
      err.textContent = /OperationError|decrypt/i.test(String(e2.name) + e2.message) ? 'Obecne hasło się nie zgadza.' : 'Nie udało się: ' + e2.message;
    }
  } },
    pwField('pwo', 'Obecne hasło', 'current-password'), pwField('pwn', 'Nowe hasło', 'new-password'), pwField('pwr', 'Powtórz nowe hasło', 'new-password'),
    err, h('div', { class: 'row-btns end' }, h('button', { type: 'button', class: 'pill ghost sm', onclick: () => closeSheet() }, 'Anuluj'), h('button', { type: 'submit', class: 'pill sm' }, 'Zmień hasło')));
  sheet('Zmień hasło', f);
}
function confirmLogout() {
  const unsynced = localIds().length + [...S.pls.values()].filter((p) => p.dirty && !p.deleted).length;
  confirmSheet('Wylogować to urządzenie?',
    'Z tego urządzenia znikną pobrane utwory i zapamiętane hasło.' + (unsynced && !S.token ? ' Uwaga: playlisty i pliki dodane tylko tutaj też znikną.' : ''),
    'Wyloguj', () => logout());
}
async function logout(msg) {
  CAST.send({ t: 'klucz' });       // aplikacja na telefonie zapomina klucz łącznika
  RZ.reset(); await ZD.reset();
  if (TV.on) TV.stop();
  setLost(null);
  audio.pause();
  audio.removeAttribute('src');
  curId = null; S.priv = null; S.token = null; S.queue = []; S.order = [];
  await wipeLocal();
  document.removeEventListener('keydown', onKey);
  showGate(msg);
}
function clearDownloads() {
  confirmSheet('Usunąć pobrane utwory?', 'Utwory z biblioteki znikną z pamięci tego urządzenia (zostaną na serwerze). Pliki dodane tylko tutaj zostają.', 'Usuń', async () => {
    S.settings.autoDl = false; saveSettings();
    for (const m of S.tracks.values()) if (m.source === 'lib' && S.cached.has(m.id) && m.id !== curId) { await DB.del('audio', m.id); S.cached.delete(m.id); }
    renderAll();
    toast('Usunięto pobrane utwory. Automatyczne pobieranie wyłączone.');
  });
}

// ---------------------------------------------------------------- komunikaty i klawiatura
function toast(text) {
  const box = $('#toasts');
  if (!box) return;
  const t = h('div', { class: 'toast' }, text);
  box.append(t);
  setTimeout(() => t.classList.add('out'), 3600);
  setTimeout(() => t.remove(), 4000);
}
function onKey(e) {
  if (e.target.closest('input, textarea, [contenteditable]')) return;
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight' && e.shiftKey) next(true);
  else if (e.key === 'ArrowLeft' && e.shiftKey) prev();
  else if (e.key === 'ArrowRight') seekTo(curTime() + 10);
  else if (e.key === 'ArrowLeft') seekTo(curTime() - 10);
  else if (e.key === 'Escape') { if (!$('#sheet').hidden || !$('#full').hidden || LY.isOpen()) history.back(); }
}

// do testów
window.__mzk = { S, K, version: VERSION, shareInfo, shareFile, lyTime, RZ, ZD, echoEl };
