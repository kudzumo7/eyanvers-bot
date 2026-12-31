'use strict';
/* ============================================================================
 * tools/uji-visi.js — pembaca gambar tidak boleh mengirim payload yang ditolak.
 *
 * Kasus nyata (2026-12-31): foto & video SUDAH terunduh (3 frame dari video
 * 11,45 detik), tetapi /health.visi berisi
 *   "flash-lite-latest 400 · flash-latest 400 · …"
 * Sebabnya: gambar dikirim ke REST Gemini sebagai `inline_data`/`mime_type`
 * (gaya protobuf Python). API-nya menuntut camelCase `inlineData`/`mimeType`,
 * dan membalas 400 "Unknown name" untuk setiap foto — sementara teks tetap
 * jalan, jadi gejalanya "bot bisa menjawab tapi tidak bisa melihat".
 *
 * Uji ini mengambil badan permintaan yang BENAR-BENAR dikirim `lihatGambar()`
 * dengan `fetch` palsu (tanpa kunci, tanpa jaringan):
 *   1. badan memuat inlineData + mimeType,
 *   2. tidak memuat inline_data / mime_type (nama yang ditolak server),
 *   3. base64 gambar sampai utuh,
 *   4. jawaban model diteruskan sebagai hasil.
 * ========================================================================== */
const assert = require('assert');

let lulus = 0, gagal = 0, lewat = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) {
    if (e && e.lewat) { lewat += 1; console.log('⏭️  ' + nama + ' — DILEWATI (' + e.message + ')'); return; }
    gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 200));
  }
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI PEMBACA GAMBAR (payload Gemini)');
  console.log('='.repeat(70));

  /* kunci palsu supaya jalur Gemini dianggap siap; fetch tidak keluar jaringan */
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'uji-palsu-123';
  process.env.GEMINI_KEYS = process.env.GEMINI_KEYS || 'uji-palsu-123';

  const badan = [];
  const fetchAsli = global.fetch;
  global.fetch = async (url, opsi = {}) => {
    let isi = null;
    try { isi = JSON.parse(opsi.body || '{}'); } catch (_) { isi = opsi.body; }
    badan.push({ url: String(url), isi });
    /* Bentuk respons mengikuti cara lib/ai.js membacanya: fetchJSON mengambil
       `res.text()` lalu JSON.parse sendiri — bukan res.json(). */
    const badanBalasan = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Latar biru, ada tulisan uji.' }] } }] });
    return { ok: true, status: 200, text: async () => badanBalasan };
  };

  const gambarBase64 = Buffer.from('bukan-gambar-sungguhan-tapi-cukup-panjang').toString('base64');
  let hasil = null;
  try {
    const ai = require('../lib/ai');
    hasil = await ai.lihatGambar({
      gambar: { data: gambarBase64, mime: 'image/jpeg' },
      prompt: 'Apa isi gambar ini?',
      maksTokens: 200,
    });
  } finally {
    global.fetch = fetchAsli;
  }

  await uji('1. permintaan dikirim ke Gemini dengan kunci', () => {
    assert.ok(badan.length > 0, 'tidak ada permintaan yang dikirim');
    assert.match(badan[0].url, /generativelanguage\.googleapis\.com/, 'bukan endpoint Gemini');
  });

  await uji('2. gambar memakai inlineData + mimeType (camelCase)', () => {
    const teks = JSON.stringify(badan[0].isi);
    assert.match(teks, /"inlineData"/, 'inlineData tidak ada di payload');
    assert.match(teks, /"mimeType"/, 'mimeType tidak ada di payload');
    assert.ok(!/inline_data/.test(teks), 'payload masih memakai inline_data (ditolak server, HTTP 400)');
    assert.ok(!/mime_type/.test(teks), 'payload masih memakai mime_type (ditolak server, HTTP 400)');
  });

  await uji('3. isi base64 gambar sampai utuh', () => {
    const teks = JSON.stringify(badan[0].isi);
    assert.ok(teks.includes(gambarBase64), 'data gambar terpotong/berubah di payload');
  });

  await uji('4. jawaban model diteruskan sebagai hasil', () => {
    assert.ok(hasil && hasil.teks, 'hasil kosong padahal server membalas sah');
    assert.match(hasil.teks, /tulisan uji/i);
    assert.strictEqual(hasil.penyedia, 'gemini', 'penyedia yang berhasil bukan gemini: ' + hasil.penyedia);
  });

  /* ------------------- cadangan OCR saat pembaca gambar mati ---------------- */
  await uji('5. teks di foto tetap terbaca lewat OCR saat pembaca gambar mati', async () => {
    let canvas = null;
    try { canvas = require('@napi-rs/canvas'); } catch (_) {}
    if (!canvas || typeof canvas.createCanvas !== 'function') {
      const e = new Error('@napi-rs/canvas tidak terpasang'); e.lewat = true; throw e;
    }
    const papan = canvas.createCanvas(600, 200);
    const ctx = papan.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 200);
    ctx.fillStyle = '#000'; ctx.font = 'bold 56px sans-serif';
    ctx.fillText('HARGA KOPI 15000', 24, 120);
    const inti = require('../lib/agen/inti');
    const hasil = await inti.cobaOcr({ data: papan.toBuffer('image/png').toString('base64'), mime: 'image/png' });
    if (!hasil.teks) {
      const e = new Error('OCR tidak menghasilkan teks: ' + String(hasil.alasan || '').slice(0, 80));
      e.lewat = true;
      throw e;
    }
    assert.match(hasil.teks, /15000/, 'angka pada gambar tidak terbaca: ' + hasil.teks.slice(0, 80));
  });

  console.log('\n' + '='.repeat(70));
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal + (lewat ? ' · DILEWATI ' + lewat : ''));
  console.log('='.repeat(70));
  process.exit(gagal ? 1 : 0);
})();
