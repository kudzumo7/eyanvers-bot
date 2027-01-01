'use strict';
/* ============================================================================
 * tools/cek-kunci-gemini.js — memeriksa SATU kunci Gemini tanpa menyimpannya.
 *
 * Kenapa alat ini ada: kunci yang salah di hosting tidak menimbulkan galat saat
 * deploy. Gejalanya baru muncul ketika ada yang mengirim foto, dan saat itu
 * pesannya cuma "foto tidak bisa dibaca". Dengan alat ini kunci bisa diuji
 * dalam hitungan detik SEBELUM ditempel ke variabel hosting.
 *
 * Pemakaian:
 *   node tools/cek-kunci-gemini.js                       (pakai env GEMINI_API_KEY)
 *   node tools/cek-kunci-gemini.js --kunci AIza...       (sekali pakai)
 *   node tools/cek-kunci-gemini.js --kunci AIza... --model gemini-flash-lite-latest
 *
 * Aturan yang dipatuhi:
 *   - kunci TIDAK PERNAH ditulis ke berkas, tidak dicetak utuh (hanya 6 huruf
 *     awal + panjangnya), dan tidak dikirim ke mana pun selain Google;
 *   - hasilnya jujur: "kunci ditolak" bukan "jaringan bermasalah" dan sebaliknya;
 *   - tanpa kunci → keluar dengan kode 2, bukan dianggap lulus.
 * ========================================================================== */
const https = require('https');

function arg(nama, bawaan) {
  const i = process.argv.indexOf('--' + nama);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : bawaan;
}

const kunci = String(arg('kunci', process.env.GEMINI_API_KEY || '')).trim();
const model = String(arg('model', process.env.AI_MODEL_GEMINI || 'gemini-flash-lite-latest')).trim();
const samar = (k) => (k.length > 12 ? k.slice(0, 6) + '…' + k.slice(-2) + ' (' + k.length + ' huruf)' : '(terlalu pendek: ' + k.length + ' huruf)');

if (!kunci) {
  console.log('TIDAK ADA KUNCI — isi --kunci atau variabel GEMINI_API_KEY.');
  console.log('Kunci dibuat sendiri (gratis) di https://aistudio.google.com/apikey');
  process.exit(2);
}

console.log('Memeriksa kunci ' + samar(kunci) + ' · model ' + model);

const badan = JSON.stringify({
  contents: [{ role: 'user', parts: [{ text: 'Balas satu kata: siap' }] }],
  generationConfig: { maxOutputTokens: 8, temperature: 0 },
});

const waktu = Date.now();
const req = https.request({
  host: 'generativelanguage.googleapis.com',
  path: '/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(badan),
    'x-goog-api-key': kunci,          /* kunci di header, bukan di URL: tidak ikut tercatat di log proxy */
  },
  timeout: 15000,
}, (res) => {
  let isi = '';
  res.on('data', (c) => (isi += c));
  res.on('end', () => {
    const ms = Date.now() - waktu;
    let data = null;
    try { data = JSON.parse(isi); } catch (_) { data = null; }
    const pesan = (data && data.error && data.error.message) || isi.slice(0, 200);
    if (res.statusCode === 200 && data && data.candidates) {
      const teks = ((data.candidates[0].content || {}).parts || []).map((p) => p.text || '').join(' ').trim();
      console.log('✅ KUNCI BERFUNGSI · ' + ms + ' ms · jawaban model: "' + teks.slice(0, 40) + '"');
      console.log('   Selanjutnya: tempel kunci ini sebagai GEMINI_API_KEY di hosting, lalu redeploy,');
      console.log('   kirim satu foto ke bot, dan periksa /health (visi harus berisi "ok:gemini").');
      process.exit(0);
    }
    const ditolak = /api key not valid|not valid|invalid|API_KEY_INVALID|permission/i.test(pesan);
    const kuota = res.statusCode === 429 || /quota|rate limit|exceeded/i.test(pesan);
    if (ditolak) {
      console.log('❌ KUNCI DITOLAK (' + res.statusCode + ') · ' + String(pesan).slice(0, 160));
      console.log('   Kunci salah, sudah dicabut, atau disalin tidak utuh. Buat baru di');
      console.log('   https://aistudio.google.com/apikey (gratis, satu menit).');
      process.exit(1);
    }
    if (kuota) {
      console.log('⚠️  KUOTA PENUH (' + res.statusCode + ') · kuncinya dikenali, tetapi jatah harian habis.');
      console.log('   ' + String(pesan).slice(0, 160));
      process.exit(3);
    }
    console.log('⚠️  JAWABAN TIDAK DIKENALI (' + res.statusCode + ') · ' + String(pesan).slice(0, 160));
    process.exit(1);
  });
});
req.on('timeout', () => { req.destroy(new Error('waktu habis setelah 15 detik')); });
req.on('error', (e) => {
  console.log('⚠️  TIDAK BISA MENGHUBUNGI GOOGLE · ' + String((e && e.message) || e).slice(0, 140));
  console.log('   Ini masalah jaringan/DNS, BUKAN bukti kunci salah. Coba lagi.');
  process.exit(4);
});
req.end(badan);
