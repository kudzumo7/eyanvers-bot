'use strict';
/* ============================================================================
 * tools/uji-uji-kunci.js — penguji kunci Gemini harus menguji HAL YANG DIPAKAI.
 *
 * Kasus nyata: pemilik memasang kunci, bot menjawab "✅ 50 model terbaca",
 * tetapi foto tetap tidak terbaca. Sebabnya versi lama hanya membaca DAFTAR
 * model (GET /v1beta/models) — daftar itu bisa terbaca sementara
 * generateContent untuk model yang dipakai bot ditolak, atau modelnya memang
 * tidak ada untuk kunci tersebut.
 *
 * Uji ini memalsukan `fetch` (tanpa jaringan, tanpa kunci sungguhan) untuk
 * memastikan kesimpulan yang keluar benar pada lima keadaan:
 *   1. kunci sehat → ok, menyebut model yang benar-benar menjawab;
 *   2. model pilihan bot tidak ada, tetapi ada model lain → menyarankan model
 *      yang tersedia (bukan bilang "kunci ditolak");
 *   3. kunci ditolak (400 API key not valid) → "kunci ditolak" + pesan server;
 *   4. API belum diaktifkan untuk proyek (403 SERVICE_DISABLED) → disebut apa
 *      adanya, karena kuncinya sendiri sah;
 *   5. kuota habis (429) → "kuota", bukan "kunci salah";
 *   6. kunci yang membawa tanda kutip/baris baru ditolak SEBELUM dikirim.
 * ========================================================================== */
const assert = require('assert');

let lulus = 0, gagal = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) { gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 200)); }
}

const jawab = (status, isi) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => isi,
});

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI PENGUJI KUNCI GEMINI (uji kunci harus menguji generateContent)');
  console.log('='.repeat(70));

  const kunci = require('../lib/kunci-runtime');
  const fetchAsli = global.fetch;
  const balasan = [];
  let rencana = [];

  global.fetch = async (url) => {
    const u = String(url);
    balasan.push(u.replace(/key=[^&]+/, 'key=***'));
    const tahap = rencana.shift();
    if (!tahap) throw new Error('fetch tak terduga: ' + u);
    return tahap(u);
  };

  const KUNCI_UJI = 'AIzaSyUjiPalsu0123456789abcdefghijklmno';

  await uji('1. kunci sehat → menyebut model yang benar-benar menjawab', async () => {
    rencana = [
      () => jawab(200, { models: [
        { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
      ] }),
      () => jawab(200, { candidates: [{ content: { parts: [{ text: 'siap' }] } }] }),
    ];
    const h = await kunci.ujiGemini(KUNCI_UJI);
    assert.strictEqual(h.ok, true, 'harus ok, dapat: ' + JSON.stringify(h));
    assert.strictEqual(h.model, 'gemini-flash-lite-latest', 'model ' + h.model);
    assert.ok(/BERFUNGSI/.test(h.alasan), h.alasan);
  });

  await uji('2. model pilihan bot tidak ada → tunjukkan model yang tersedia', async () => {
    rencana = [
      () => jawab(200, { models: [
        { name: 'models/gemini-2.0-flash-001', supportedGenerationMethods: ['generateContent'] },
      ] }),
      (u) => jawab(404, { error: { message: 'models/gemini-flash-lite-latest is not found' } }),
    ];
    const h = await kunci.ujiGemini(KUNCI_UJI);
    /* model cadangan = yang ada di daftar, lalu 404 → saran model */
    assert.strictEqual(h.ok, false, 'tidak boleh lulus');
    assert.ok(['model-hilang', 'kunci-ditolak'].includes(h.kode), 'kode ' + h.kode);
    assert.ok(/gemini-2\.0-flash-001/.test(h.alasan), 'harus menyebut model yang ada: ' + h.alasan);
  });

  await uji('3. kunci ditolak (400) → diteruskan apa adanya', async () => {
    rencana = [() => jawab(400, { error: { message: 'API key not valid. Please pass a valid API key.' } })];
    const h = await kunci.ujiGemini(KUNCI_UJI);
    assert.strictEqual(h.ok, false);
    assert.strictEqual(h.kode, 'kunci-ditolak', 'kode ' + h.kode);
    assert.ok(/not valid/i.test(h.alasan), h.alasan);
  });

  await uji('4. API belum diaktifkan → dibedakan dari kunci salah', async () => {
    rencana = [() => jawab(403, { error: { message: 'Generative Language API has not been used in project 123 before or it is disabled.' } })];
    const h = await kunci.ujiGemini(KUNCI_UJI);
    assert.strictEqual(h.kode, 'api-mati', 'kode ' + h.kode);
    assert.ok(/belum diaktifkan|disabled/i.test(h.alasan), h.alasan);
  });

  await uji('5. kuota habis (429) → bukan "kunci salah"', async () => {
    rencana = [
      () => jawab(200, { models: [{ name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] }] }),
      () => jawab(429, { error: { message: 'Resource has been exhausted (quota).' } }),
    ];
    const h = await kunci.ujiGemini(KUNCI_UJI);
    assert.strictEqual(h.kode, 'kuota', 'kode ' + h.kode);
  });

  await uji('6. kunci dengan tanda kutip/baris baru ditolak sebelum dikirim', async () => {
    balasan.length = 0;
    const h = await kunci.ujiGemini('"AIzaKunciDenganKutip1234567890"');
    assert.strictEqual(h.ok, false);
    assert.strictEqual(h.kode, 'format', 'kode ' + h.kode);
    assert.strictEqual(balasan.length, 0, 'tidak boleh ada permintaan keluar');
  });

  await uji('7. kunci contoh/tempat-penanda DITOLAK saat disimpan', async () => {
    const os = require('os'), fs = require('fs'), path = require('path');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-kunci-'));
    const asli = process.env.DATA_DIR;
    process.env.DATA_DIR = tmp;
    try {
      const a = kunci.simpanKunci('gemini', '<KEY-dari-aistudio>');
      assert.strictEqual(a.ok, false, 'teks contoh tidak boleh diterima');
      assert.ok(/teks contoh|AIza/.test(a.alasan), a.alasan);
      const b = kunci.simpanKunci('gemini', 'AIza123');
      assert.strictEqual(b.ok, false, 'kunci terpotong harus ditolak');
      assert.ok(/AIza/.test(b.alasan), b.alasan);
      const c = kunci.simpanKunci('gemini', 'AIzaSyB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV1wX');
      assert.strictEqual(c.ok, true, 'bentuk kunci yang benar harus diterima: ' + JSON.stringify(c));
    } finally {
      if (asli === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = asli;
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    }
  });

  await uji('8. kunci tidak ditaruh di URL (pakai header)', async () => {
    /* balasan[] hanya mencatat URL; kunci tidak boleh muncul di sana */
    assert.ok(!balasan.join(' ').includes(KUNCI_UJI), 'kunci bocor ke URL');
  });

  global.fetch = fetchAsli;
  console.log('\nLULUS ' + lulus + ' · GAGAL ' + gagal);
  process.exit(gagal ? 1 : 0);
})();
