'use strict';
/* ============================================================================
 * tools/ambil-vrm.js — unduh model avatar 3D lebih dulu (sekali saja).
 *
 *   node tools/ambil-vrm.js          # unduh bila belum ada, lalu laporkan
 *   node tools/ambil-vrm.js --info   # hanya lihat keadaan berkas
 *
 * Berguna untuk hosting: jalankan sekali saat pasang, supaya kunjungan
 * pertama ke /avatar tidak menunggu unduhan 8 MB.
 * ========================================================================== */
const vrm = require('../lib/avatar-vrm');

const hanyaInfo = process.argv.includes('--info');
const kb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB';

(async () => {
  const k = vrm.keadaan();
  console.log('Berkas model : ' + k.jalur);
  console.log('Keadaan      : ' + (k.ada ? `ada (${kb(k.ukuran)})` : 'belum ada'));
  if (k.sumber) console.log('Sumber       : ' + k.sumber.nama + ' — ' + k.sumber.lisensi);
  if (hanyaInfo || k.ada) return;

  console.log('Mengunduh dari sumber resmi (butuh internet)…');
  try {
    const hasil = await vrm.pastikan();
    console.log('Selesai      : ' + kb(hasil.ukuran) + ' dari ' + (hasil.sumber && hasil.sumber.nama));
  } catch (e) {
    console.error('Gagal        : ' + e.message);
    console.error('Halaman /avatar tetap jalan — ia memakai avatar SVG 2D sebagai gantinya.');
    process.exitCode = 1;
  }
})();
