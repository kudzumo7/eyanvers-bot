'use strict';
/* ============================================================================
 * tools/uji-kesegaran.js — penjaga "jangan menjawab dari hafalan basi".
 *
 * Kasus nyata: pengguna bertanya "siapa wakil presiden sekarang", agen menjawab
 * Gibran tanpa menjalankan satu alat pun (`alatDipakai: []`), padahal Gibran
 * sudah mengundurkan diri dan Wapres ke-15 sudah dilantik. Uji ini memastikan:
 *   1. pertanyaan berpenanda waktu dikenali sebagai butuh data segar;
 *   2. pertanyaan karya/hitung biasa TIDAK ikut dipaksa mencari (biar cepat);
 *   3. kueri pencarian bersih dari sapaan;
 *   4. lib/agen/inti.js benar-benar memanggil pracari SEBELUM tanganiInti —
 *      urutan ini yang membuat model memegang data segar di putaran pertama.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const kesegaran = require('../lib/agen/kesegaran');

let lulus = 0; let gagal = 0;
function ok(n, k) { lulus += 1; console.log('✅ ' + n + (k ? ' — ' + k : '')); }
function no(n, k) { gagal += 1; console.log('❌ ' + n + (k ? ' — ' + k : '')); }

const SEGAR = [
  'siapa wakil presiden sekarang',
  'halo, presiden indonesia siapa sekarang?',
  'harga emas hari ini berapa',
  'siapa juara piala dunia 2026',
  'kurs dollar sekarang',
  'kapan jadwal timnas terbaru',
];
const BIASA = [
  'buatkan puisi tentang hujan',
  '1+1 berapa',
  'jelaskan cara kerja mesin diesel',
  'tolong tuliskan surat izin sekolah',
  'apa arti kata sabar',
];

let salahSegar = [];
for (const t of SEGAR) {
  const r = kesegaran.periksa(t, 2026);
  if (!r.perlu) salahSegar.push(t);
}
if (!salahSegar.length) ok('pertanyaan berpenanda waktu dikenali', SEGAR.length + ' contoh');
else no('pertanyaan berpenanda waktu dikenali', 'tidak dikenali: ' + salahSegar.join(' | '));

let salahBiasa = [];
for (const t of BIASA) {
  const r = kesegaran.periksa(t, 2026);
  if (r.perlu) salahBiasa.push(t);
}
if (!salahBiasa.length) ok('pertanyaan karya/hitung tidak dipaksa mencari', BIASA.length + ' contoh');
else no('pertanyaan karya/hitung tidak dipaksa mencari', 'ikut ditandai: ' + salahBiasa.join(' | '));

const bersih = kesegaran.periksa('halo kak, siapa wakil presiden sekarang?', 2026);
if (bersih.kueri && !/^halo|kak/i.test(bersih.kueri)) ok('kueri bersih dari sapaan', bersih.kueri);
else no('kueri bersih dari sapaan', bersih.kueri);

/* urutan di inti: pracari harus dipanggil sebelum tanganiInti */
const inti = fs.readFileSync(path.join(__dirname, '..', 'lib', 'agen', 'inti.js'), 'utf8');
const iPracari = inti.indexOf('const segar = await pracari(');
const iInti = inti.indexOf('hasil = await tanganiInti(opsiPakai)');
if (iPracari > 0 && iInti > iPracari) ok('pracari dipanggil sebelum tanganiInti');
else no('pracari dipanggil sebelum tanganiInti', 'posisi pracari=' + iPracari + ' inti=' + iInti);

if (/HASIL PENCARIAN WEB TERBARU/.test(inti)) ok('hasil pencarian disisipkan ke pesan agen');
else no('hasil pencarian disisipkan ke pesan agen');

if (/pakai\('cari_web'/.test(inti)) ok('pracari memakai alat cari_web');
else no('pracari memakai alat cari_web');

console.log('\n=================================================');
console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
