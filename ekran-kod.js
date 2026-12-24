import * as K from './crypto.js?v=1.5.1';

// Cztery cyfry do porównania na obu ekranach.
export async function checkCode(pub) {
  const u = await K.sha256(pub);
  return String(((u[0] << 16) | (u[1] << 8) | u[2]) % 10000).padStart(4, '0');
}
