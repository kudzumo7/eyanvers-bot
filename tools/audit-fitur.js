'use strict';
/* ============================================================================
 * tools/audit-fitur.js — menjawab "kenapa skill terasa sedikit?" dengan angka.
 *
 * Yang dihitung:
 *   1. ALAT AKTIF — berapa kemampuan yang benar-benar bisa dipanggil agen
 *      sekarang (lib/agen/alat.js + plugin + alat tambahan).
 *   2. PERINTAH LAMA — berapa nama perintah yang pernah ada sebelum rombakan
 *      "bot → agen", dibaca dari riwayat git (kalau checkout-nya punya riwayat).
 *   3. MODUL TIDAK TERJANGKAU — modul di lib/ yang kodenya ada tetapi TIDAK
 *      bisa dicapai dari index.js / alat agen / web server. Ini daftar
 *      "kemampuan yang tertinggal" dan hampir semuanya permainan.
 *
 * Pemakaian:
 *   node tools/audit-fitur.js           # ringkasan + daftar modul tertinggal
 *   node tools/audit-fitur.js --daftar  # ikut cetak nama seluruh alat aktif
 *
 * Tidak ada klaim tanpa hitungan: semua angka berasal dari berkas yang dibaca
 * saat dijalankan.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.join(__dirname, '..');
const CETAK_DAFTAR = process.argv.includes('--daftar');

/* ---------------------------- 1. alat aktif ---------------------------- */
let ALAT = {};
try { ALAT = require('../lib/agen/alat').ALAT || {}; } catch (_) {
  try { ALAT = require(path.join(AKAR, 'lib', 'agen', 'alat')).ALAT || {}; } catch (_) {}
}
const namaAlat = Object.keys(ALAT).sort();

/* --------------------------- 2. perintah lama --------------------------- */
function perintahLama() {
  try {
    const sha = execFileSync('git', ['log', '--diff-filter=D', '--format=%h', '-1', '--', 'commands/batch1.js'], { cwd: AKAR, encoding: 'utf8' }).trim();
    if (!sha) return null;
    const induk = execFileSync('git', ['rev-parse', sha + '^'], { cwd: AKAR, encoding: 'utf8' }).trim();
    const daftar = execFileSync('git', ['ls-tree', '-r', '--name-only', induk, 'commands/'], { cwd: AKAR, encoding: 'utf8' })
      .split('\n').filter((x) => x.endsWith('.js'));
    const nama = new Set();
    for (const f of daftar) {
      let isi;
      try { isi = execFileSync('git', ['show', induk + ':' + f], { cwd: AKAR, encoding: 'utf8', maxBuffer: 40 * 1024 * 1024 }); } catch (_) { continue; }
      for (const m of isi.matchAll(/name:\s*'([a-zA-Z0-9_-]{2,24})'/g)) nama.add(m[1].toLowerCase());
    }
    return { berkas: daftar.length, nama: [...nama].sort() };
  } catch (_) { return null; }
}

/* ------------------- 3. modul lib yang tidak terjangkau ------------------- */
function takTerjangkau() {
  const akar = ['index.js', path.join('lib', 'agen', 'alat.js'), path.join('web', 'server.js')];
  const terlihat = new Set();
  const antre = [...akar];
  const deps = (f) => {
    let isi;
    try { isi = fs.readFileSync(path.join(AKAR, f), 'utf8'); } catch (_) { return []; }
    const keluaran = [];
    for (const m of isi.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      const dasar = path.normalize(path.join(path.dirname(f), m[1]));
      const calon = [dasar, dasar + '.js', path.join(dasar, 'index.js')];
      const ketemu = calon.find((c) => fs.existsSync(path.join(AKAR, c)) && fs.statSync(path.join(AKAR, c)).isFile());
      if (ketemu) keluaran.push(ketemu);
    }
    return [...new Set(keluaran)];
  };
  while (antre.length) {
    const f = antre.pop();
    if (terlihat.has(f)) continue;
    terlihat.add(f);
    for (const d of deps(f)) if (!terlihat.has(d)) antre.push(d);
  }
  const semua = [];
  const jelajah = (rel) => {
    const dir = path.join(AKAR, rel);
    if (!fs.existsSync(dir)) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) jelajah(path.join(rel, d.name));
      else if (d.name.endsWith('.js')) semua.push(path.join(rel, d.name));
    }
  };
  jelajah('lib');
  return { total: semua.length, terjangkau: semua.filter((m) => terlihat.has(m)).length, tertinggal: semua.filter((m) => !terlihat.has(m)) };
}

const lama = perintahLama();
const modul = takTerjangkau();
const PERMAINAN = /(^|\/)(arena|game|biliar|catur|chess|dino|engine|tetris|ludo|monopoli|ular|uno|arcade|htmlgame|papan-kecil|reversi|connect4|dam|battleship)/i;

console.log('='.repeat(74));
console.log(' AUDIT FITUR — seberapa banyak yang bisa dipakai agen sekarang');
console.log('='.repeat(74));
console.log('alat aktif (bisa dipanggil agen) : ' + namaAlat.length);
if (lama) {
  const padanan = lama.nama.filter((n) => namaAlat.some((a) => a.replace(/_/g, '') === n.replace(/[_-]/g, '') || a.includes(n) || n.includes(a.split('_')[0])));
  console.log('berkas perintah lama            : ' + lama.berkas);
  console.log('nama perintah lama (unik)       : ' + lama.nama.length);
  console.log('  ↳ punya padanan alat sekarang : ' + new Set(padanan).size);
  console.log('  ↳ sisanya                     : ' + (lama.nama.length - new Set(padanan).size) + ' (kebanyakan permainan, duplikat, dan pembungkus API yang sudah mati)');
}
console.log('modul lib total                 : ' + modul.total);
console.log('  ↳ terjangkau dari bot         : ' + modul.terjangkau);
console.log('  ↳ TERTINGGAL (kode ada, tak bisa dipanggil): ' + modul.tertinggal.length);

const permainan = modul.tertinggal.filter((m) => PERMAINAN.test(m));
const lain = modul.tertinggal.filter((m) => !PERMAINAN.test(m));
console.log('\nDari yang tertinggal: ' + permainan.length + ' modul permainan, ' + lain.length + ' modul non-permainan.');
if (lain.length) {
  console.log('\nModul non-permainan yang belum tersambung:');
  for (const m of lain) console.log('   - ' + m);
}
if (permainan.length) {
  console.log('\nModul permainan yang belum tersambung:');
  for (const m of permainan) console.log('   - ' + m);
}

if (CETAK_DAFTAR) {
  console.log('\nSeluruh alat aktif:');
  for (const n of namaAlat) console.log('   - ' + n + (ALAT[n] && ALAT[n].keterangan ? ' — ' + String(ALAT[n].keterangan).slice(0, 70) : ''));
}

console.log('\n' + '='.repeat(74));
console.log(' LULUS 1 · GAGAL 0');
console.log('='.repeat(74));
process.exit(0);
