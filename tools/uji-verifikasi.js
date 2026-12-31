'use strict';
/* ============================================================================
 * UJI VERIFIKASI — penjaga "jangan mengaku sudah melakukan sesuatu".
 *
 * Kesalahan agen yang paling merusak bukan jawaban salah kata, tapi KLAIM:
 * "sudah kukirim" padahal tidak ada berkas, "harganya Rp 250.000" tanpa
 * sumber, ".download" yang tidak ada. Uji ini memastikan penjaganya bekerja
 * DAN tidak berisik pada jawaban yang memang didukung alat.
 *
 * Jalankan: node tools/uji-verifikasi.js
 * ========================================================================== */
const assert = require('assert');
const v = require('../lib/agen/verifikasi');

let lulus = 0; let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

(async () => {
  await cek('1. "sudah kukirim" TANPA alat → ditandai', () => {
    const r = v.periksaJawaban({ jawaban: 'Sudah kukirim filenya ya.', alatDipakai: [], langkah: 0 });
    assert.ok(r.masalah.includes('klaim-tanpa-alat'), 'tidak ditandai: ' + r.masalah.join(','));
    assert.match(r.teks, /belum ada alat/);
  });

  await cek('2. klaim yang DIDUKUNG alat → tidak disentuh', () => {
    const t = 'Sudah kukirim filenya ya.';
    const r = v.periksaJawaban({ jawaban: t, alatDipakai: ['kirim_berkas'], langkah: 1 });
    assert.strictEqual(r.teks, t, 'jawaban yang sah malah diubah');
    assert.deepStrictEqual(r.masalah, []);
  });

  await cek('3. angka & tanggal tanpa sumber → ditandai', () => {
    const r = v.periksaJawaban({ jawaban: 'Harganya Rp 250.000, dikirim Senin 14.00 WIB.', alatDipakai: [] });
    assert.ok(r.masalah.includes('angka-tanpa-sumber'));
    assert.match(r.teks, /belum kucek/i);
  });

  await cek('4. perintah yang tidak ada → ditandai', () => {
    const r = v.periksaJawaban({ jawaban: 'Coba ketik .download ya.', alatDipakai: ['cek'], langkah: 1 });
    assert.ok(r.masalah.some((m) => m.startsWith('perintah-tak-dikenal')), r.masalah.join(','));
    assert.match(r.teks, /tidak ada/);
  });

  await cek('5. sebutan lama yang punya alat pengganti → tidak ditandai', () => {
    for (const t of ['Kirim fotonya, balas .stiker.', 'Pakai .desain untuk poster.']) {
      const r = v.periksaJawaban({ jawaban: t, alatDipakai: ['cek'], langkah: 1 });
      assert.deepStrictEqual(r.masalah, [], 'false positive: ' + t + ' → ' + r.masalah.join(','));
    }
  });

  await cek('6. ekstensi berkas bukan perintah', () => {
    const r = v.periksaJawaban({ jawaban: 'Berkasnya foto.jpg dan video.mp4 sudah masuk.', alatDipakai: ['cek'], langkah: 1 });
    assert.deepStrictEqual(r.masalah.filter((m) => m.startsWith('perintah')), []);
  });

  await cek('7. tautan tidak sah ditandai, tautan benar tidak', () => {
    const buruk = v.periksaJawaban({ jawaban: 'Buka https:// saja', alatDipakai: ['cek'], langkah: 1 });
    assert.ok(buruk.masalah.includes('tautan-tak-sah'));
    const baik = v.periksaJawaban({ jawaban: 'Buka https://aistudio.google.com/apikey', alatDipakai: ['cek'], langkah: 1 });
    assert.ok(!baik.masalah.includes('tautan-tak-sah'));
  });

  await cek('8. jawaban wajar panjang tidak diberi tanda', () => {
    const t = 'Fotonya berisi papan tulis dengan tulisan jadwal rapat. Aku bisa bacakan kalau perlu.';
    const r = v.periksaJawaban({ jawaban: t, alatDipakai: [], langkah: 0 });
    assert.deepStrictEqual(r.masalah, []);
    assert.strictEqual(r.teks, t);
  });

  await cek('9. hanya SATU catatan yang ditempel (tidak menumpuk)', () => {
    const r = v.periksaJawaban({ jawaban: 'Sudah kukirim. Harganya Rp 5.000. Cek https:// saja.', alatDipakai: [] });
    assert.strictEqual((r.teks.match(/_/g) || []).length >= 1, true);
    assert.strictEqual(r.teks.split('\n\n').length, 2, 'catatan menumpuk: ' + JSON.stringify(r.teks));
  });

  await cek('10. agen meneruskan catatan verifikasi ke pengguna', async () => {
    const inti = require('../lib/agen/inti');
    const terkirim = [];
    const hasil = await inti.tangani({
      pesan: 'kirim filenya', chat: 'uji-verif', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) },
      tanya: async () => 'Sudah kukirim filenya ya.',
      tinjau: false, ingatan: null,
    });
    assert.strictEqual(terkirim.length, 1);
    assert.match(terkirim[0], /belum ada alat/, 'catatan tidak sampai: ' + terkirim[0]);
    assert.ok(Array.isArray(hasil.verifikasi) && hasil.verifikasi.includes('klaim-tanpa-alat'));
  });

  await cek('11. statistik tercatat nyata', () => {
    v.nolkan();
    v.periksaJawaban({ jawaban: 'Sudah kubuat desainnya.', alatDipakai: [] });
    const s = v.angka();
    assert.ok(s.diperiksa >= 1 && s.klaim >= 1, JSON.stringify(s));
  });

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
