'use strict';
/* ============================================================================
 * tools/cek-kode-mati.js — mencari berkas modul yang tidak dipakai siapa pun.
 *
 * Kenapa ada: permintaan owner "bersihkan kode yang tidak berguna". Cara
 * teraman adalah membuktikan, bukan menebak: sebuah berkas dianggap mati HANYA
 * kalau namanya tidak muncul satu kali pun di berkas lain (baik sebagai
 * `require('…/nama')`, jalur string, maupun nama fungsi).
 *
 * Yang dilaporkan:
 *   1. lib/**\/*.js  yang tidak dirujuk berkas lain  → GALAT (harus dibuang
 *      atau didaftarkan di PENGECUALIAN beserta alasannya)
 *   2. berkas di web/ (selain vendor) yang tidak dirujuk
 *   3. komentar penanda `TODO`/`FIXME` yang menggantung (informasi saja)
 *
 * Penghitung: LULUS 1 bila tidak ada modul mati. Daftar pengecualian harus
 * beralasan — tanpa alasan, jangan tambahkan.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.join(__dirname, '..');

/* Modul yang memang TIDAK di-require, tapi tetap dipakai — beserta alasannya. */
const PENGECUALIAN = {
  'lib/htmlmini.js': 'dipanggil lewat nama di web/server.js & index.js (jalur /mini/<token>)',
};

function jalanSemua(dir, hasil = []) {
  for (const nama of fs.readdirSync(dir)) {
    if (nama === 'node_modules' || nama === '.git' || nama === 'tmp') continue;
    const p = path.join(dir, nama);
    const st = fs.statSync(p);
    if (st.isDirectory()) jalanSemua(p, hasil);
    else hasil.push(p);
  }
  return hasil;
}

const semuaBerkas = jalanSemua(AKAR).filter((f) => /\.(js|mjs|html|json|md)$/.test(f));

/* Baca sekali, cari kemunculan nama modul di berkas LAIN. */
function dirujuk(berkasModul) {
  const dasar = path.basename(berkasModul, path.extname(berkasModul));
  const pola = new RegExp("(?:require\\(\\s*['\"][^'\"]*" + dasar + "['\"]|['\"][^'\"]*/" + dasar + "['\"]|\\b" + dasar + "\\b)");
  const pemakai = [];
  for (const lain of semuaBerkas) {
    if (lain === berkasModul) continue;
    if (path.basename(lain) === path.basename(berkasModul) && path.dirname(lain) !== path.dirname(berkasModul)) continue;
    let isi;
    try { isi = fs.readFileSync(lain, 'utf8'); } catch (_) { continue; }
    if (!isi.includes(dasar)) continue;                 /* cepat: tanpa nama, tidak mungkin merujuk */
    if (pola.test(isi)) pemakai.push(path.relative(AKAR, lain));
  }
  return pemakai;
}

const mati = [];
let diperiksa = 0;

function periksaFolder(rel) {
  const dir = path.join(AKAR, rel);
  if (!fs.existsSync(dir)) return;
  for (const nama of fs.readdirSync(dir)) {
    const p = path.join(dir, nama);
    const st = fs.statSync(p);
    if (st.isDirectory()) { periksaFolder(path.join(rel, nama)); continue; }
    if (!/\.(js|mjs)$/.test(nama)) continue;
    if (rel === path.join('web', 'vendor')) continue;    /* hasil bundel, dipanggil lewat <script> */
    if (rel === path.join('web', 'vendor-src')) continue;
    const r = path.relative(AKAR, p);
    if (PENGECUALIAN[r]) { diperiksa += 1; continue; }
    diperiksa += 1;
    if (!dirujuk(p).length) mati.push(r);
  }
}

periksaFolder('lib');
periksaFolder(path.join('web'));

console.log('='.repeat(70));
console.log(' CEK KODE MATI');
console.log('='.repeat(70));
console.log('berkas modul diperiksa: ' + diperiksa);

if (mati.length) {
  console.log('\n❌ ' + mati.length + ' berkas tidak dirujuk siapa pun:');
  for (const m of mati) console.log('   - ' + m);
  console.log('\nBuang berkasnya, atau daftarkan di PENGECUALIAN beserta alasannya.');
} else {
  console.log('\n✅ tidak ada berkas modul yang mati');
}

/* daftar tugas menggantung — hanya informasi, bukan kegagalan */
const tugas = [];
for (const f of semuaBerkas) {
  if (f.includes('cek-kode-mati')) continue;
  let isi;
  try { isi = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }
  const c = (isi.match(/\b(TODO|FIXME)\b/g) || []).length;
  if (c) tugas.push(path.relative(AKAR, f) + ' (' + c + ')');
}
if (tugas.length) console.log('\ncatatan TODO/FIXME: ' + tugas.join(', '));

console.log('\n' + '='.repeat(70));
console.log(mati.length ? ' LULUS 0 · GAGAL 1' : ' LULUS 1 · GAGAL 0');
console.log('='.repeat(70));
process.exit(mati.length ? 1 : 0);
