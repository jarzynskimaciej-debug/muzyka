// Szyfrowanie biblioteki (ten sam kod działa w przeglądarce i w Node 20+).
// Klucz prywatny P-256 jest zaszyfrowany hasłem (PBKDF2 → AES-GCM).
// Każdy plik: "FBM1" | klucz efemeryczny (65 B) | IV (12 B) | AES-GCM(dane).

const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();
const td = new TextDecoder();
const MAGIC = te.encode('FBM1');
export const ITER = 600000;
const EC = { name: 'ECDH', namedCurve: 'P-256' };

export function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export const toB64u = (u8) => toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromB64(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
export function concat(...parts) {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
export const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
export async function sha256(u8) { return new Uint8Array(await subtle.digest('SHA-256', u8)); }

async function kek(password, salt, iter) {
  const base = await subtle.importKey('raw', te.encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function fingerprint(pub) { return hex((await sha256(pub)).slice(0, 4)); }

// Pierwsze ustawienie hasła: nowa para kluczy, klucz prywatny zaszyfrowany hasłem.
export async function createKeys(password) {
  const kp = await subtle.generateKey(EC, true, ['deriveBits']);
  const jwk = await subtle.exportKey('jwk', kp.privateKey);
  const d = fromB64(jwk.d);
  const pub = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  const salt = rand(16), iv = rand(12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await kek(password, salt, ITER), d));
  const body = concat(salt, iv, ct, pub);
  const code = 'MZK1.' + toB64u(concat(body, (await sha256(body)).slice(0, 4)));
  return { d, pub, code, keyinfo: await keyinfoFrom(salt, iv, ct, pub) };
}

async function keyinfoFrom(salt, iv, ct, pub) {
  return { v: 1, iter: ITER, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct), pub: toB64(pub), fp: await fingerprint(pub) };
}

// Kod z ekranu „Ustaw hasło” → keyinfo.json (sprawdza sumę kontrolną).
export async function keyinfoFromCode(code) {
  const m = String(code).trim().match(/^MZK1\.([A-Za-z0-9_-]+)$/);
  if (!m) throw new Error('To nie jest kod MZK1.');
  const all = fromB64(m[1]);
  if (all.length !== 16 + 12 + 48 + 65 + 4) throw new Error('Kod ma złą długość (' + all.length + ' B).');
  const body = all.slice(0, -4);
  if (hex(all.slice(-4)) !== hex((await sha256(body)).slice(0, 4))) throw new Error('Suma kontrolna kodu się nie zgadza.');
  const salt = body.slice(0, 16), iv = body.slice(16, 28), ct = body.slice(28, 76), pub = body.slice(76);
  await subtle.importKey('raw', pub, EC, true, []); // poprawny punkt krzywej?
  return keyinfoFrom(salt, iv, ct, pub);
}

// Hasło → klucz prywatny (rzuca wyjątek przy złym haśle).
export async function unlock(keyinfo, password) {
  const d = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(keyinfo.iv) }, await kek(password, fromB64(keyinfo.salt), keyinfo.iter || ITER), fromB64(keyinfo.ct)));
  return { d, pub: fromB64(keyinfo.pub) };
}

// Zmiana hasła: ten sam klucz, nowe opakowanie.
export async function rewrap(d, pub, password) {
  const salt = rand(16), iv = rand(12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await kek(password, salt, ITER), d));
  return keyinfoFrom(salt, iv, ct, pub);
}

export function importPrivate(d, pub) {
  const jwk = { kty: 'EC', crv: 'P-256', d: toB64u(d), x: toB64u(pub.slice(1, 33)), y: toB64u(pub.slice(33, 65)), ext: false };
  return subtle.importKey('jwk', jwk, EC, false, ['deriveBits']);
}

async function fileKey(shared, ephPub, recipPub) {
  const h = await subtle.digest('SHA-256', concat(MAGIC, shared, ephPub, recipPub));
  return subtle.importKey('raw', h, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export const seal = async (data, recipPub) => (await sealKeyed(data, recipPub)).data;
// Jak seal, ale oddaje też klucz do tego jednego pliku (potrzebny do linku).
export async function sealKeyed(data, recipPub) {
  const recip = await subtle.importKey('raw', recipPub, EC, true, []);
  const eph = await subtle.generateKey(EC, true, ['deriveBits']);
  const ephPub = new Uint8Array(await subtle.exportKey('raw', eph.publicKey));
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: recip }, eph.privateKey, 256));
  const iv = rand(12);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await fileKey(shared, ephPub, recipPub), data));
  return { data: concat(MAGIC, ephPub, iv, ct), key: await sha256(concat(MAGIC, shared, ephPub, recipPub)) };
}

export async function open(buf, privKey, myPub) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u.length < 97 || td.decode(u.slice(0, 4)) !== 'FBM1') throw new Error('Nieznany format pliku.');
  const ephPub = u.slice(4, 69), iv = u.slice(69, 81);
  const eph = await subtle.importKey('raw', ephPub, EC, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: eph }, privKey, 256));
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, await fileKey(shared, ephPub, myPub), u.subarray(81)));
}

// Klucz do jednego pliku, bez dostępu do reszty (dla telewizora). Wystarczy początek zaszyfrowanego pliku (81 B).
export async function contentKey(head, privKey, myPub) {
  const u = head instanceof Uint8Array ? head : new Uint8Array(head);
  if (u.length < 81 || td.decode(u.slice(0, 4)) !== 'FBM1') throw new Error('Nieznany format pliku.');
  const ephPub = u.slice(4, 69);
  const eph = await subtle.importKey('raw', ephPub, EC, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: eph }, privKey, 256));
  return new Uint8Array(await subtle.digest('SHA-256', concat(MAGIC, shared, ephPub, myPub)));
}

// ------------------------------------------------------------ link do jednego utworu
// Adres: /u/#<kod>. Kod (16 znaków) wynika z klucza dźwięku, więc link do utworu jest zawsze ten sam.
// Plik data/s/<nazwa>.s zawiera klucze TEGO utworu i tytuł, zaszyfrowane kodem. Nazwa pliku nie zdradza kodu.
const label = (word, code) => sha256(te.encode('muzyka-link|' + word + '|' + code));
export const shareCode = async (audioKey) => toB64u(await sha256(concat(te.encode('muzyka-link|kod|'), audioKey))).slice(0, 16).replace(/-/g, 'x').replace(/_/g, 'z');   // same litery i cyfry, żeby komunikatory nie ucinały końcówki
export const shareName = async (code) => hex((await label('plik', code)).slice(0, 12));
const shareKey = async (code) => subtle.importKey('raw', await label('klucz', code), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
export async function sealShare(rec, code) {
  let j = JSON.stringify(rec);
  j += ' '.repeat((512 - (te.encode(j).length % 512)) % 512);   // jednakowa wielkość, żeby nie zdradzać długości tytułu
  const iv = rand(12);
  return concat(iv, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await shareKey(code), te.encode(j))));
}
export async function openShare(buf, code) {
  const u = new Uint8Array(buf);
  return JSON.parse(td.decode(await subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, await shareKey(code), u.subarray(12))));
}
export const shareRec = (id, m, a, c) => ({ v: 1, id, a: toB64u(a), c: c ? toB64u(c) : null, t: m.title, r: m.artist || '', l: m.album || '', d: m.duration || 0, m: m.mime || 'audio/mp4' });
// Odszyfrowanie pliku kluczem tylko do niego.
export async function openWithKey(buf, key) {
  const u = new Uint8Array(buf);
  const k = await subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['decrypt']);
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: u.slice(69, 81) }, k, u.subarray(81)));
}

// Kiedy utwór powstał: pliki z Gemini mają podpis C2PA ze znacznikiem czasu (TSTInfo → genTime). Brak podpisu = null.
export function bornOf(u8) {
  const O = [6, 11, 42, 134, 72, 134, 247, 13, 1, 9, 16, 1, 4], n = Math.min(u8.length, 3e6);
  for (let i = u8.indexOf(6); i >= 0 && i < n - 200; i = u8.indexOf(6, i + 1)) {
    let k = 1; while (k < 13 && u8[i + k] === O[k]) k++;
    if (k < 13) continue;
    const m = td.decode(u8.subarray(i + 13, i + 400)).match(/(20\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(?:\.\d+)?Z/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  }
  return null;
}
export const sealJSON = (obj, pub) => seal(te.encode(JSON.stringify(obj)), pub);
export const openJSON = async (buf, key, pub) => JSON.parse(td.decode(await open(buf, key, pub)));
