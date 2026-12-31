'use strict';
/* ============================================================================
 * UJI DOKUMEN — menjaga dokumentasi tetap jujur setelah 20 dokumen lama dihapus.
 *
 *   node tools/uji-dokumen.js
 *
 * Yang dibuktikan:
 *   1. setiap .md di akar tercantum di daftar dokumen README (tidak ada dokumen
 *      yatim yang "nyasar" lagi seperti dulu: 29 berkas, banyak usang)
 *   2. tidak ada dokumen yang menautkan berkas .md yang sudah tidak ada
 *   3. tidak ada lagi rujukan ke skrip/tool yang sudah dihapus
 *   4. AGEN-TOTAL.md memuat penjelasan Hermes + hasil uji nyata
 *   5. HERMES.md memuat kenyataan terbaru: mode CLI, --tarball, 142 skill
 *   6. README menyebut perintah npm baru & tidak menyebut menu lama
 *   7. setiap skrip npm yang disebut README benar-benar ada di package.json
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0, gagal = 0;
const cek = (nama, ok, ket = '') => {
  if (ok) lulus += 1; else gagal += 1;
  console.log(`${ok ? '✅' : '❌'} ${nama}${ket ? ' — ' + ket : ''}`);
};
const baca = (f) => fs.readFileSync(path.join(AKAR, f), 'utf8');

console.log('='.repeat(68));
console.log(' UJI DOKUMEN — 9 dokumen, tanpa rujukan mati');
console.log('='.repeat(68));

const md = fs.readdirSync(AKAR).filter((f) => f.endsWith('.md')).sort();
const readme = baca('README.md');

cek('1a. jumlah dokumen akar sesuai target (9)', md.length === 9, `${md.length} berkas: ${md.join(', ')}`);
const yatim = md.filter((f) => f !== 'README.md' && !readme.includes(f));
cek('1b. semua dokumen tercantum di README', yatim.length === 0, yatim.join(', ') || 'tidak ada yang yatim');

/* 2. rujukan mati antar dokumen */
const dihapus = [
  'AGENT-MODE.md', 'AUDIT-TOMBOL.md', 'GAME-MULTIPLAYER.md', 'KONSEP-GAME.md',
  'HTML-PREMIUM.md', 'PESAN-INTERAKTIF.md', 'LIBRARY.md', 'API-CATALOG.md',
  'LAPORAN-DUPLIKAT-MENU.md', 'LAPORAN-FITUR-BOT-LAIN.md', 'LAPORAN-IDE-GELOMBANG6.md',
  'LAPORAN-ZIREKU-3.md', 'LAPORAN-UJI.md', 'PANDUAN-BETA.md', 'SALURAN-UPDATE.md',
  'CONTOH-KELUARAN.md', 'UPDATE-BOT.md', 'SPOTIFY-SETUP.md', 'DEPLOY.md', 'CARA-PUSH.md',
];
const semuaDok = [...md.map((f) => path.join(AKAR, f))];
for (const f of fs.readdirSync(path.join(AKAR, 'hermes-pack'))) {
  if (f.endsWith('.md')) semuaDok.push(path.join(AKAR, 'hermes-pack', f));
}
const rujukanMati = [];
for (const berkas of semuaDok) {
  const isi = fs.readFileSync(berkas, 'utf8');
  for (const nama of dihapus) {
    /* rujukan dihitung "mati" kalau disebut sebagai tautan/berkas, bukan saat
       sengaja didaftarkan sebagai "yang sudah dihapus" di AGEN-TOTAL.md */
    const baris = isi.split('\n').filter((b) => b.includes(nama));
    const salah = baris.filter((b) => !/dihapus|dihapus|usang|tidak ada lagi|20 dokumen/i.test(b));
    if (salah.length) rujukanMati.push(`${path.basename(berkas)} → ${nama}`);
  }
}
cek('2. tidak ada rujukan ke dokumen yang sudah dihapus', rujukanMati.length === 0,
  rujukanMati.slice(0, 5).join(' | '));

/* 3. rujukan ke skrip yang sudah dihapus */
const skripHilang = ['bersih-lama', 'cari-duplikat-menu', 'spotify-cek', 'dedup-nyata'];
const salahSkrip = semuaDok.concat([path.join(AKAR, 'package.json')]).filter((berkas) => {
  /* baris yang sengaja mendokumentasikan "alat ini sudah dibuang" tidak dihitung */
  const baris = fs.readFileSync(berkas, 'utf8').split('\n')
    .filter((b) => !/dibuang|dihapus|tidak dipakai|sudah tidak ada/i.test(b));
  return skripHilang.some((s) => baris.some((b) => b.includes(s)));
});
cek('3. tidak ada rujukan ke alat yang sudah dihapus', salahSkrip.length === 0,
  salahSkrip.map((f) => path.basename(f)).join(', '));

/* 4. AGEN-TOTAL.md */
const total = baca('AGEN-TOTAL.md');
cek('4a. AGEN-TOTAL memuat bagian Hermes (4e)', /## 4e\. Hermes/.test(total));
cek('4b. AGEN-TOTAL menyebut mode CLI & HTTP', /mode CLI|`HERMES_CLI`/i.test(total) && /HERMES_URL/.test(total));
cek('4c. AGEN-TOTAL memuat hasil uji nyata (angka)', /LULUS \d+ · GAGAL \d+/.test(total));
cek('4d. AGEN-TOTAL mencantumkan daftar dokumen yang dihapus', /Dihapus \(20\)/.test(total));

/* 5. HERMES.md */
const hermes = baca('HERMES.md');
cek('5a. HERMES menyebut dua jalur (CLI & HTTP)', /Cara A — mode CLI/.test(hermes) && /Cara B — mode HTTP/.test(hermes));
cek('5b. HERMES menyebut perbaikan skill --tarball', /--tarball/.test(hermes));
cek('5c. HERMES menyebut 142 skill', /142/.test(hermes));
cek('5d. HERMES jujur soal batasan (lebih lambat / 24 pernah gagal)', /lebih lambat/i.test(hermes) && /24 skill pernah gagal|24 skill/.test(hermes));

/* 6. README */
cek('6a. README menyebut perintah Hermes & skill', /cek:hermes/.test(readme) && /lengkapi:skill/.test(readme));
cek('6b. README menyebut gate uji:semua', /uji:semua/.test(readme));
cek('6c. README tidak lagi menjual menu perintah lama', !/\.changelog|\.postupdate|\.hargamas/.test(readme));
cek('6d. README memuat daftar 9 dokumen', (readme.match(/\|\s`[A-Z-]+\.md`/g) || []).length >= 9);

/* 7. skrip npm yang disebut konsisten */
const pkg = JSON.parse(baca('package.json'));
const disebut = new Set((readme.match(/npm run ([a-z0-9:_-]+)/gi) || []).map((t) => t.replace(/npm run /i, '')));
const tidakAda = [...disebut].filter((s) => !pkg.scripts[s]);
cek('7. semua `npm run` di README ada di package.json', tidakAda.length === 0, tidakAda.join(', ') || `${disebut.size} skrip diperiksa`);

console.log('\n' + '='.repeat(68));
console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
console.log('='.repeat(68));
process.exit(gagal ? 1 : 0);
