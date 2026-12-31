'use strict';
/* ============================================================================
 * UJI KETAHANAN — "bot tidak merespon" dan "bot lambat" diuji sebagai BUG,
 * bukan dirasakan lewat WhatsApp lalu ditebak penyebabnya.
 *
 * Empat akar yang dijaga di sini:
 *   1. Jawaban rusak ([object Object]) dulu dikosongkan lalu `return` →
 *      pengguna tidak menerima apa pun. Menolak mengirim sampah bukan alasan
 *      untuk diam.
 *   2. Alat yang menggantung tanpa batas waktu menahan seluruh jawaban.
 *   3. Hasil alat raksasa & alat yang dipanggil berulang membuat prompt
 *      membengkak dan pesan lambat.
 *   4. Percobaan 4 penyedia × 25 detik = 100 detik per pesan. Sekarang ada
 *      anggaran waktu total.
 *
 * Jalankan: node tools/uji-ketahanan.js
 * ========================================================================== */
const assert = require('assert');

let lulus = 0; let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

const agen = require('../lib/agen/inti');
const ALAT = require('../lib/agen/alat');

const tanyaGiliran = (daftar) => {
  let i = 0;
  return async () => (i < daftar.length ? daftar[i++] : daftar[daftar.length - 1]);
};

(async () => {
  /* ---------------------- 1. tidak boleh diam ---------------------- */

  await cek('1. jawaban rusak → pesan jujur terkirim (bukan diam)', async () => {
    const out = [];
    const h = await agen.tangani({
      pesan: 'halo', chat: 'c', pengirim: 'p', tinjau: false,
      kirim: { teks: async (t) => out.push(t) },
      tanya: async () => '[object Object]',
    });
    assert.strictEqual(out.length, 1, 'pengguna tidak menerima apa pun');
    assert.match(out[0], /rusak/i);
    assert.strictEqual(h.jawabanRusak, true);
    assert.ok(!out[0].includes('[object Object]'), 'sampah tetap terkirim');
  });

  await cek('2. jawaban undefined → tetap ada balasan', async () => {
    const out = [];
    await agen.tangani({
      pesan: 'halo', chat: 'c', pengirim: 'p', tinjau: false,
      kirim: { teks: async (t) => out.push(t) },
      tanya: async () => 'undefined',
    });
    assert.strictEqual(out.length, 1);
    assert.ok(!/^undefined$/.test(out[0].trim()));
  });

  await cek('3. tanpa penyedia AI → pengguna diberi tahu, tidak diam', async () => {
    const out = [];
    const h = await agen.tangani({ pesan: 'halo', chat: 'c', pengirim: 'p', tinjau: false, kirim: { teks: async (t) => out.push(t) } });
    assert.strictEqual(out.length, 1);
    assert.strictEqual(h.gagal, true);
    assert.match(out[0], /mesin AI|kunci/i);
  });

  /* ------------------- 2. alat tidak boleh menggantung ------------------- */

  await cek('4. alat yang menggantung diputus batas waktu', async () => {
    const asli = ALAT.ALAT.__uji_menggantung;
    ALAT.ALAT.__uji_menggantung = { untuk: 'uji', jalankan: () => new Promise(() => {}) };
    process.env.AGEN_BATAS_ALAT_MS = '1200';
    const t0 = Date.now();
    const r = await ALAT.pakai('__uji_menggantung', {}, { chat: 'uji' });
    const ms = Date.now() - t0;
    if (asli) ALAT.ALAT.__uji_menggantung = asli; else delete ALAT.ALAT.__uji_menggantung;
    delete process.env.AGEN_BATAS_ALAT_MS;
    assert.ok(ms < 5000, 'menggantung ' + ms + ' ms');
    assert.match(r.hasil, /GAGAL.*tidak selesai/i);
    assert.match(r.hasil, /jangan mengarang/i);
  });

  await cek('5. alat yang melempar → GAGAL jelas, bukan lemparan ke atas', async () => {
    ALAT.ALAT.__uji_melempar = { untuk: 'uji', jalankan: async () => { throw new Error('wifi mati'); } };
    const r = await ALAT.pakai('__uji_melempar', {}, { chat: 'uji' });
    delete ALAT.ALAT.__uji_melempar;
    assert.match(r.hasil, /GAGAL menjalankan __uji_melempar: wifi mati/);
  });

  /* ------------------- 3. prompt tidak boleh membengkak ------------------- */

  await cek('6. hasil alat raksasa dipotong dan pemotongan dinyatakan', () => {
    const panjang = 'a'.repeat(9000);
    const p = agen.potongHasil(panjang);
    assert.ok(p.length < 4000, 'tidak dipotong: ' + p.length);
    assert.match(p, /dipotong \d+ karakter/);
  });

  await cek('7. hasil pendek tidak disentuh', () => {
    assert.strictEqual(agen.potongHasil('hasil singkat'), 'hasil singkat');
  });

  await cek('8. alat yang dipanggil berulang: diingatkan lalu dihentikan', async () => {
    ALAT.ALAT.__uji_ulang = { untuk: 'uji', jalankan: async () => ({ hasil: 'nilai tetap' }) };
    const out = [];
    const h = await agen.tangani({
      pesan: 'cari sesuatu', chat: 'c', pengirim: 'p', tinjau: false, maksLangkah: 8,
      kirim: { teks: async (t) => out.push(t) },
      tanya: tanyaGiliran([
        JSON.stringify({ alat: '__uji_ulang', argumen: { k: 1 } }),
        JSON.stringify({ alat: '__uji_ulang', argumen: { k: 1 } }),
        JSON.stringify({ alat: '__uji_ulang', argumen: { k: 1 } }),
        JSON.stringify({ alat: '__uji_ulang', argumen: { k: 1 } }),
      ]),
    });
    delete ALAT.ALAT.__uji_ulang;
    assert.ok(h.langkah <= 3, 'terlalu banyak langkah: ' + h.langkah);
    assert.strictEqual(out.length, 1, 'tidak ada jawaban akhir');
    assert.match(out[0], /__uji_ulang/, 'tidak menjelaskan apa yang dijalankan');
  });

  /* ----------------------- 4. anggaran waktu ----------------------- */

  await cek('9. semua penyedia lambat → total tetap dalam anggaran', async () => {
    process.env.AGEN_ANGGARAN_TANYA_MS = '4000';
    const lambat = () => new Promise((r) => setTimeout(() => r('telat'), 20000));
    const aiLib = { penyedia: { a: lambat, b: lambat, c: lambat, d: lambat } };
    const kolektif = { daftarTersedia: () => ['a', 'b', 'c', 'd'], statusTerakhir: () => null };
    const t0 = Date.now();
    await agen.tanyaSatu({ aiLib, kolektif, messages: [{ role: 'user', content: 'x' }] });
    const ms = Date.now() - t0;
    delete process.env.AGEN_ANGGARAN_TANYA_MS;
    assert.ok(ms < 9000, 'melebihi anggaran: ' + ms + ' ms');
  });

  await cek('10. penyedia yang barusan gagal dilewati (tidak dicoba terus)', async () => {
    let dipanggil = 0;
    const cepat = async () => { dipanggil += 1; return 'ok'; };
    const aiLib = { penyedia: { mati: cepat, hidup: cepat } };
    const kolektif = {
      daftarTersedia: () => ['mati', 'hidup'],
      statusTerakhir: (n) => (n === 'mati' ? { ok: false, waktu: Date.now() - 5000 } : null),
    };
    const hasil = await agen.tanyaSatu({ aiLib, kolektif, messages: [{ role: 'user', content: 'x' }] });
    assert.strictEqual(hasil, 'ok');
    assert.strictEqual(dipanggil, 1, 'penyedia mati tetap dipanggil');
  });

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
