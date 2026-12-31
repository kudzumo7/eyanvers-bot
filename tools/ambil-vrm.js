'use strict';
/* ============================================================================
 * tools/ambil-vrm.js — unduh model avatar 3D lebih dulu (sekali saja).
 *
 *   node tools/ambil-vrm.js              # unduh semua karakter yang belum ada
 *   node tools/ambil-vrm.js mira         # hanya karakter tertentu
 *   node tools/ambil-vrm.js --info       # hanya lihat keadaan berkas
 *
 * Berguna untuk hosting: jalankan sekali saat pasang, supaya kunjungan
 * pertama ke /avatar tidak menunggu unduhan 8–11 MB.
 * ========================================================================== */
const vrm = require('../lib/avatar-vrm');

const arg = process.argv.slice(2);
const hanyaInfo = arg.includes('--info');
const diminta = arg.filter((a) => !a.startsWith('--'));

const mb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB';

(async () => {
  const daftar = vrm.daftarModel();
  console.log('Karakter tersedia:');
  daftar.forEach((m) => {
    console.log('  - ' + m.id.padEnd(7) + m.nama.padEnd(9) +
      (m.ada ? 'ada  ' + mb(m.ukuran) : 'belum ada') +
      '  (' + m.asal + ' · ' + m.lisensi + ')');
    console.log('    ' + m.jalur);
  });
  if (hanyaInfo) return;

  const target = diminta.length ? diminta : daftar.filter((m) => !m.ada).map((m) => m.id);
  if (!target.length) {
    console.log('\nSemua karakter sudah ada — tidak ada yang diunduh.');
    return;
  }

  let gagal = 0;
  for (const id of target) {
    if (!vrm.DAFTAR.some((m) => m.id === id)) {
      console.error('\nKarakter "' + id + '" tidak dikenal.');
      gagal += 1;
      continue;
    }
    console.log('\nMengunduh ' + id + '… (butuh internet)');
    try {
      const k = await vrm.pastikan(id);
      console.log('  selesai: ' + mb(k.ukuran));
    } catch (e) {
      console.error('  gagal: ' + e.message);
      gagal += 1;
    }
  }

  if (gagal) {
    console.error('\nAda ' + gagal + ' karakter yang gagal diunduh. Halaman /avatar');
    console.error('tetap jalan dengan karakter lain, dan turun ke avatar 2D bila perlu.');
    process.exitCode = 1;
  }
})();
