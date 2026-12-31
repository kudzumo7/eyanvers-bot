'use strict';
/* ============================================================================
 * GAMBAR-AI — membuat gambar dari teks, tanpa kunci API.
 *
 * DIPERIKSA 31 Desember 2026 (bukan asumsi):
 *   GET https://image.pollinations.ai/prompt/<teks>                    → 200, JPEG ~65 KB
 *   GET ...prompt/<teks>?model=flux&width=512                          → 402 (butuh bayar)
 *   GET ...prompt/<teks>?nologo=true | ?seed=7 | ?enhance=true          → 402/500
 * Jadi: TANPA parameter tambahan = gratis; menambah parameter apa pun =
 * ditolak. Ukuran diatur sendiri sesudah gambarnya diunduh (sharp), bukan lewat
 * parameter URL.
 *
 * KEHORMATAN: kalau layanan menolak atau mati, fungsi ini mengembalikan
 * kesalahan yang bisa dibaca manusia — tidak pernah mengarang "sudah jadi".
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const MAKS_MB = Number(process.env.AGEN_MAKS_GAMBAR_AI_MB || 8);

function folderSimpan() {
  try {
    const durable = require('../durable');
    const dasar = durable.folderData ? durable.folderData() : null;
    if (dasar) { const d = path.join(dasar, 'gambar-ai'); fs.mkdirSync(d, { recursive: true }); return d; }
  } catch (_) {}
  const d = path.join(__dirname, '..', '..', 'uploads');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

async function unduh(url, batasMs = 60000) {
  const kendali = new AbortController();
  const jam = setTimeout(() => kendali.abort(), batasMs);
  try {
    const r = await fetch(url, { signal: kendali.signal, headers: { 'User-Agent': 'EYANVERS-bot' } });
    if (!r.ok) {
      const teks = await r.text().catch(() => '');
      return { ok: false, alasan: 'layanan membalas HTTP ' + r.status + (teks ? ' — ' + teks.slice(0, 80) : '') };
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAKS_MB * 1024 * 1024) return { ok: false, alasan: 'gambar terlalu besar (' + Math.round(buf.length / 1048576) + ' MB)' };
    if (buf.length < 2000) return { ok: false, alasan: 'jawaban terlalu kecil, bukan gambar' };
    return { ok: true, buffer: buf };
  } catch (e) {
    return { ok: false, alasan: (e && e.name === 'AbortError') ? 'waktu habis' : 'tidak bisa dihubungi' };
  } finally { clearTimeout(jam); }
}

/* ---------- jalur 1: Gemini (kalau kuotanya ada) ----------
 * Diperiksa 31-12-2026: model 'gemini-2.5-flash-image' ADA (nama salah → 404),
 * tetapi kunci yang dipakai sudah kena 429. Jadi urutan ini sah dicoba lebih
 * dulu, dan kalau kuota habis langsung turun ke jalur berikutnya. */
async function dariGemini(teks, batasMs = 60000) {
  const kunci = String(process.env.GEMINI_API_KEY || '').split(/[,\s]+/).filter(Boolean)[0];
  if (!kunci) return { ok: false, alasan: 'gemini: tanpa kunci' };
  const model = process.env.AI_GAMBAR_GEMINI || 'gemini-2.5-flash-image';
  const kendali = new AbortController();
  const jam = setTimeout(() => kendali.abort(), batasMs);
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(kunci), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: teks }] }], generationConfig: { responseModalities: ['IMAGE'] } }),
      signal: kendali.signal,
    });
    if (!r.ok) return { ok: false, alasan: 'gemini ' + r.status };
    const d = await r.json().catch(() => ({}));
    const bagian = (d?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
    const isi = bagian && (bagian.inlineData || bagian.inline_data);
    if (!isi || !isi.data) return { ok: false, alasan: 'gemini: tidak mengembalikan gambar' };
    return { ok: true, buffer: Buffer.from(isi.data, 'base64') };
  } catch (e) {
    return { ok: false, alasan: 'gemini ' + ((e && e.name === 'AbortError') ? 'timeout' : 'error') };
  } finally { clearTimeout(jam); }
}

/* ---------- jalur 2: Cloudflare Workers AI (flux-schnell, ada kuota Neuron) ---------- */
async function dariCloudflare(teks, batasMs = 60000) {
  const akun = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!akun || !token) return { ok: false, alasan: 'cloudflare: tanpa kunci' };
  const model = process.env.AI_GAMBAR_CLOUDFLARE || '@cf/black-forest-labs/flux-1-schnell';
  const kendali = new AbortController();
  const jam = setTimeout(() => kendali.abort(), batasMs);
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + akun + '/ai/run/' + model, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ prompt: teks }), signal: kendali.signal,
    });
    const d = await r.json().catch(() => ({}));
    const b64 = d?.result?.image;
    if (!r.ok || !b64) return { ok: false, alasan: 'cloudflare ' + r.status };
    return { ok: true, buffer: Buffer.from(b64, 'base64') };
  } catch (e) {
    return { ok: false, alasan: 'cloudflare ' + ((e && e.name === 'AbortError') ? 'timeout' : 'error') };
  } finally { clearTimeout(jam); }
}

/**
 * buatGambar({ prompt, lebar, tinggi, seed }) → { ok, jalur, buffer, lebar, tinggi, alasan }
 * `seed` hanya memvariasikan PROMPT (bukan parameter URL, karena parameter
 * apa pun membuat layanan menolak).
 */
async function buatGambar({ prompt, lebar = 1024, tinggi = 1024, seed = null, simpan = true } = {}) {
  const teks = String(prompt || '').trim();
  if (!teks) return { ok: false, alasan: 'prompt kosong' };
  const p = seed === null || seed === undefined ? teks : teks + ', variasi ' + seed;

  /* BERLAPIS, sama seperti pembaca gambar: satu layanan mati bukan alasan
     menyerah. Urutan: Gemini (paling bagus bila kuota ada) → Cloudflare →
     Pollinations (tanpa kunci, tapi sering 500 → dicoba 3x dengan jeda). */
  const catatan = [];
  let hasil = await dariGemini(p);
  if (!hasil.ok) { catatan.push(hasil.alasan); hasil = await dariCloudflare(p); }
  if (!hasil.ok) {
    catatan.push(hasil.alasan);
    const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(p.slice(0, 900));
    for (let coba = 1; coba <= 3 && !hasil.ok; coba++) {
      hasil = await unduh(url);
      if (!hasil.ok) { catatan.push('pollinations ' + hasil.alasan); await new Promise((r) => setTimeout(r, 1200 * coba)); }
    }
  }
  if (!hasil.ok) return { ok: false, alasan: catatan.join(' · ') };

  let buffer = hasil.buffer;
  let dim = { lebar: 0, tinggi: 0 };
  try {
    const sharp = require('sharp');
    const w = Math.max(128, Math.min(Number(lebar) || 1024, 2048));
    const h = Math.max(128, Math.min(Number(tinggi) || 1024, 2048));
    buffer = await sharp(buffer).resize(w, h, { fit: 'cover' }).jpeg({ quality: 86 }).toBuffer();
    dim = { lebar: w, tinggi: h };
  } catch (e) {
    /* sharp bermasalah bukan alasan menggagalkan: gambar asli tetap dipakai */
    try { const meta = await require('sharp')(buffer).metadata(); dim = { lebar: meta.width, tinggi: meta.height }; } catch (_) {}
  }

  let jalur = null;
  if (simpan) {
    jalur = path.join(folderSimpan(), 'gambar-' + Date.now().toString(36) + '.jpg');
    try { fs.writeFileSync(jalur, buffer); } catch (e) { jalur = null; }
  }
  return { ok: true, jalur, buffer, lebar: dim.lebar, tinggi: dim.tinggi, ukuran: buffer.length, url };
}

module.exports = { buatGambar, folderSimpan };
