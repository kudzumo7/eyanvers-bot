'use strict';
/* ============================================================================
 * KUNCI RUNTIME — mengisi kunci API & sandi panel TANPA menyentuh dashboard
 * hosting.
 *
 * MASALAH YANG DISELESAIKAN
 *   Di Railway, `GEMINI_API_KEY` (pembaca gambar) dan `DASHBOARD_PASS` (login
 *   web) hanya bisa diisi lewat halaman Variables — butuh login ke Railway dan
 *   sering lupa sandinya. Akibatnya: foto/video tidak bisa dibaca ("gemini:
 *   tanpa kunci") dan pemilik sendiri tidak bisa masuk ke panel/avatar.
 *
 * CARA KERJA
 *   Pemilik mengirim dari WhatsApp (hanya nomor owner, hanya chat pribadi):
 *     kunci gemini <KEY>   → disimpan ke <folderData>/kunci-agen.json
 *     sandi <SANDI-BARU>   → disimpan ke <folderData>/panel-login.json
 *     login                → tautan sekali-pakai untuk masuk panel/avatar
 *   Berkasnya ada di folder TAHAN-RESTART (lib/durable), jadi tidak hilang saat
 *   deploy. Saat start, muat() menyalin isinya ke process.env SEBELUM modul
 *   lain membacanya — karena config.js membaca env sekali di awal.
 *
 * URUTAN KEMENANGAN: berkas (yang terakhir diisi pemilik) menang atas env.
 *   Kalau pemilik ingin kembali ke env hosting, cukup hapus berkasnya.
 *
 * KEHORMATAN: kunci hanya pernah ditulis ke berkas mode 600, tidak pernah
 *   dicetak utuh ke log, dan di WhatsApp ditampilkan dalam bentuk tersamar.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const durable = require('./durable');

const BERKAS_KUNCI = () => durable.berkasData('kunci-agen.json');
const BERKAS_PANEL = () => durable.berkasData('panel-login.json');
const BERKAS_SEKALI = () => durable.berkasData('login-sekali.json');

/* Nama pendek -> variabel env yang dibaca config.js / lib/ai.js. */
const PETA = {
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  nvidia: 'NVIDIA_API_KEY',
  zai: 'ZAI_API_KEY',
  requesty: 'REQUESTY_API_KEY',
  /* Cloudflare butuh DUA nilai: token + account id. */
  cloudflare: 'CLOUDFLARE_API_TOKEN',
  'cf-akun': 'CLOUDFLARE_ACCOUNT_ID',
  ollama: 'OLLAMA_URL',
};

function baca(jalur) {
  try {
    const isi = JSON.parse(fs.readFileSync(jalur, 'utf8'));
    return isi && typeof isi === 'object' ? isi : {};
  } catch (_) { return {}; }
}

function tulis(jalur, isi) {
  try {
    fs.mkdirSync(path.dirname(jalur), { recursive: true });
    fs.writeFileSync(jalur, JSON.stringify(isi, null, 2), { mode: 0o600 });
    try { fs.chmodSync(jalur, 0o600); } catch (_) {}
    return true;
  } catch (e) {
    console.error('[KUNCI] gagal menulis ' + path.basename(jalur) + ':', String((e && e.message) || e).slice(0, 120));
    return false;
  }
}

/* Tersamar untuk ditampilkan ke manusia: 8 karakter awal + jumlah sisanya. */
function samar(nilai) {
  const t = String(nilai || '');
  if (!t) return '';
  if (t.length <= 10) return t.slice(0, 2) + '…';
  return t.slice(0, 6) + '…' + t.length + ' karakter';
}

/**
 * Terapkan ke objek cfg yang SUDAH dimuat. Penting: config.js membaca env
 * sekali saat require, jadi mengganti process.env saja tidak cukup — tanpa ini
 * kunci yang baru diisi lewat WhatsApp baru berlaku setelah deploy ulang.
 */
function keCfg(nama, nilai) {
  let cfg;
  /* kunci-runtime ada di lib/, config di akar repo → '../config' */
  try { cfg = require('../config'); } catch (_) { return; }
  const k = String(nama || '').toLowerCase();
  if (k === 'gemini') {
    cfg.ai.gemini = nilai;
    cfg.ai.geminiKeys = String(nilai || '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  } else if (k === 'groq') cfg.ai.groq = nilai;
  else if (k === 'openrouter') cfg.ai.openrouter = nilai;
  else if (k === 'mistral') cfg.ai.mistral = nilai;
  try { require('./ai').lupakanKegagalan?.(); } catch (_) {}
}

/* Salin berkas ke env. Dipanggil PALING AWAL di index.js & web/server.js. */
function muat({ keKonfig = false } = {}) {
  const kunci = baca(BERKAS_KUNCI());
  for (const [nama, nilai] of Object.entries(kunci)) {
    const env = PETA[nama];
    if (!env || !nilai) continue;
    process.env[env] = String(nilai);
    if (keKonfig) keCfg(nama, String(nilai));
  }
  const panel = baca(BERKAS_PANEL());
  if (panel.user) process.env.DASHBOARD_USER = String(panel.user);
  if (panel.pass) process.env.DASHBOARD_PASS = String(panel.pass);
  return status();
}

/* Simpan satu kunci API (nama: gemini/groq/openrouter/mistral). */
/* Bentuk kunci Gemini: selalu diawali "AIza" dan panjangnya ±39 huruf.
   Pemeriksaan ini ada karena kasus nyata: pemilik mengirim
   `kunci gemini <KEY-dari-aistudio>` apa adanya dari contoh petunjuk, dan bot
   menyimpannya sebagai "kunci". Google lalu menjawab "API key not valid" dan
   pemilik mengira kuncinya ditolak — padahal yang tersimpan adalah teks contoh.
   Lebih baik ditolak di depan, dengan menyebut apa yang diterima. */
function cekBentukKunci(nama, isi) {
  const t = String(isi || '').trim();
  /* pola teks contoh: <KEY…>, "KEY-di-sini", "kunci-anda", "placeholder",
     "contoh" di awal. Kata "contoh" di TENGAH nilai tidak dianggap contoh,
     supaya kunci uji di repo tidak ikut ditolak. */
  if (/[<>]/.test(t) || /^(KEY|kunci)[-_ ]/i.test(t) || /kunci-anda|placeholder|di-?sini|isi[- ]?kunci/i.test(t)
      || /^(contoh|sample)\b/i.test(t)) {
    return { ok: false, alasan: 'itu masih teks contoh (pola seperti <KEY…>), bukan kunci asli. '
      + 'Buka https://aistudio.google.com/apikey → Create API key → salin yang berawalan AIza' };
  }
  if (String(nama).toLowerCase() === 'gemini' && !/^AIza[0-9A-Za-z_-]{30,}$/.test(t)) {
    return { ok: false, alasan: 'kunci Gemini selalu diawali "AIza" dan panjang ±39 huruf. '
      + 'Yang diterima: ' + samar(t) + ' (' + t.length + ' huruf)' };
  }
  return { ok: true };
}

function simpanKunci(nama, nilai) {
  const env = PETA[String(nama || '').toLowerCase()];
  const isi = String(nilai || '').trim();
  if (!env) return { ok: false, alasan: 'nama kunci tidak dikenal (pakai: ' + Object.keys(PETA).join(', ') + ')' };
  /* bentuk diperiksa LEBIH DULU: kunci contoh seperti <KEY-…> panjangnya juga
     kurang dari 20 huruf, dan menjawab "terlalu pendek" menyembunyikan sebab
     sebenarnya. */
  const bentuk = cekBentukKunci(nama, isi);
  if (!bentuk.ok) return bentuk;
  if (isi.length < 20) return { ok: false, alasan: 'kuncinya terlalu pendek — sepertinya salah salin' };
  const kunci = baca(BERKAS_KUNCI());
  kunci[String(nama).toLowerCase()] = isi;
  if (!tulis(BERKAS_KUNCI(), kunci)) return { ok: false, alasan: 'berkas kunci tidak bisa ditulis' };
  process.env[env] = isi;
  keCfg(String(nama).toLowerCase(), isi);   /* berlaku SEKARANG, tanpa restart */
  return { ok: true, env, samar: samar(isi) };
}

function hapusKunci(nama) {
  const k = String(nama || '').toLowerCase();
  const env = PETA[k];
  if (!env) return { ok: false, alasan: 'nama kunci tidak dikenal' };
  const kunci = baca(BERKAS_KUNCI());
  if (!kunci[k]) return { ok: false, alasan: 'kunci ' + k + ' memang belum diisi di sini' };
  delete kunci[k];
  tulis(BERKAS_KUNCI(), kunci);
  delete process.env[env];
  keCfg(k, '');
  return { ok: true };
}

/* Simpan sandi panel (login web + avatar). */
function simpanSandi(sandi, user = '') {
  const s = String(sandi || '').trim();
  if (s.length < 6) return { ok: false, alasan: 'sandi minimal 6 karakter' };
  const lama = baca(BERKAS_PANEL());
  const isi = { user: String(user || lama.user || process.env.DASHBOARD_USER || 'owner').trim(), pass: s };
  if (!tulis(BERKAS_PANEL(), isi)) return { ok: false, alasan: 'berkas sandi tidak bisa ditulis' };
  process.env.DASHBOARD_USER = isi.user;
  process.env.DASHBOARD_PASS = s;
  return { ok: true, user: isi.user };
}

/* ---------- tautan masuk sekali pakai ---------- */
function buatSekali(menit = 10) {
  const token = crypto.randomBytes(9).toString('base64url');
  const sekarang = Date.now();
  const daftar = (baca(BERKAS_SEKALI()).daftar || []).filter((x) => x && x.exp > sekarang);
  daftar.push({ token, exp: sekarang + menit * 60000 });
  tulis(BERKAS_SEKALI(), { daftar: daftar.slice(-10) });
  return { token, menit };
}

/* Dipakai panel web: token sah HANYA sekali, lalu hangus. */
function periksaSekali(token) {
  const t = String(token || '');
  if (!t) return false;
  const sekarang = Date.now();
  const isi = baca(BERKAS_SEKALI());
  const daftar = Array.isArray(isi.daftar) ? isi.daftar : [];
  const ketemu = daftar.find((x) => x && x.token === t && x.exp > sekarang);
  if (!ketemu) return false;
  tulis(BERKAS_SEKALI(), { daftar: daftar.filter((x) => x !== ketemu) });
  return true;
}

/* ---------- ringkasan keadaan (tanpa membocorkan isi) ---------- */
function status() {
  const kunci = baca(BERKAS_KUNCI());
  const panel = baca(BERKAS_PANEL());
  const ada = {};
  for (const [nama, env] of Object.entries(PETA)) {
    const nilai = process.env[env] || kunci[nama] || '';
    ada[nama] = { terisi: !!String(nilai).trim(), dari: kunci[nama] ? 'berkas' : (process.env[env] ? 'env' : ''), samar: samar(nilai) };
  }
  return {
    kunci: ada,
    panel: {
      loginAktif: !!(process.env.DASHBOARD_USER && process.env.DASHBOARD_PASS),
      user: process.env.DASHBOARD_USER || '',
      sandiDari: panel.pass ? 'berkas' : (process.env.DASHBOARD_PASS ? 'env' : ''),
      folder: path.dirname(BERKAS_KUNCI()),
    },
  };
}

/**
 * Uji SEMUA penyedia yang punya kunci dengan panggilan sungguhan.
 * Yang tidak punya kunci dilewati (bukan dianggap gagal). Hasilnya apa adanya:
 * status HTTP disebut apa adanya supaya tidak ada "sepertinya berhasil".
 */
async function ujiSemua(batasMs = 15000) {
  const P = require('./agen/penyedia');
  const hasil = [];
  for (const p of P.DAFTAR) {
    const kunci = String(process.env[p.keyEnv] || '').trim();
    if (!kunci) continue;
    if (p.id === 'ollama') {
      hasil.push({ id: p.id, ok: false, alasan: 'lokal — tidak bisa diuji dari sini' });
      continue;
    }
    if (p.id === 'gemini') {
      const u = await ujiGemini(kunci, 12000);
      hasil.push({ id: 'gemini', ok: u.ok, alasan: u.alasan });
      continue;
    }
    if (p.keyTambahan) {
      const kurang = p.keyTambahan.filter((env) => !String(process.env[env] || '').trim());
      if (kurang.length) { hasil.push({ id: p.id, ok: false, alasan: 'kurang ' + kurang.join(', ') }); continue; }
    }
    const kendali = new AbortController();
    const jam = setTimeout(() => kendali.abort(), batasMs);
    const mulai = Date.now();
    try {
      const r = await fetch(p.url + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + kunci },
        body: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: 'balas: ok' }], max_tokens: 5 }),
        signal: kendali.signal,
      });
      const dtk = ((Date.now() - mulai) / 1000).toFixed(1);
      if (r.status === 200) {
        const d = await r.json().catch(() => ({}));
        const isi = d?.choices?.[0]?.message?.content ? String(d.choices[0].message.content).slice(0, 20) : '';
        hasil.push({ id: p.id, ok: true, alasan: 'menjawab dalam ' + dtk + ' dtk' + (isi ? ' · "' + isi + '"' : '') });
      } else if (r.status === 401 || r.status === 403) {
        hasil.push({ id: p.id, ok: false, alasan: 'kunci ditolak (HTTP ' + r.status + ')' });
      } else if (r.status === 429) {
        hasil.push({ id: p.id, ok: false, alasan: 'kuota habis (429) — kunci sah, tunggu reset' });
      } else if (r.status === 404 || r.status === 410) {
        hasil.push({ id: p.id, ok: false, alasan: 'model "' + p.model + '" tidak ada lagi (HTTP ' + r.status + ')' });
      } else {
        hasil.push({ id: p.id, ok: false, alasan: 'HTTP ' + r.status });
      }
    } catch (e) {
      hasil.push({ id: p.id, ok: false, alasan: (e && e.name === 'AbortError') ? 'timeout' : 'tidak bisa dihubungi' });
    } finally { clearTimeout(jam); }
  }
  return hasil;
}

/* ============================================================================
 * Uji kunci Gemini — dengan panggilan SUNGGUHAN ke model yang memang dipakai.
 *
 * KENAPA DIPERBAIKI (kasus nyata 2026-12-31/2027-01-01)
 *   Versi lama hanya memanggil GET /v1beta/models, yaitu DAFTAR model. Akibatnya
 *   bot bisa menjawab "✅ 50 model terbaca" untuk kunci yang sebenarnya tidak
 *   bisa dipakai mengubah gambar, karena:
 *     (a) daftar model bisa terbaca walau Generative Language API belum aktif
 *         untuk kunci itu,
 *     (b) model yang dipakai bot (`AI_VISI_GEMINI`, bawaan
 *         gemini-flash-lite-latest) bisa TIDAK ADA di daftar tersebut,
 *     (c) generateContent bisa ditolak karena pembatasan kunci (HTTP referrer /
 *         API restriction) sementara daftar model tetap 200.
 *   Sekarang: daftar model dibaca SEKALIGUS dicocokkan dengan model yang dipakai
 *   bot, lalu satu permintaan generateContent kecil benar-benar dikirim. Laporan
 *   yang keluar menyebut model apa yang dipakai dan apa kata server.
 * ========================================================================== */
const SAMPAH = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 160);

/* Cocokkan nama model bot ("gemini-flash-lite-latest") dengan nama dari API
   ("models/gemini-flash-lite-latest"), termasuk bentuk ber-versi. */
function cocokModel(daftar, nama) {
  const n = String(nama || '').toLowerCase().replace(/^models\//, '');
  return daftar.find((m) => {
    const id = String(m || '').toLowerCase().replace(/^models\//, '');
    return id === n || id.startsWith(n) || n.startsWith(id);
  }) || '';
}

async function ujiGemini(nilai, batasMs = 12000) {
  const kunci = String(nilai || process.env.GEMINI_API_KEY || '').trim();
  if (!kunci) return { ok: false, alasan: 'belum ada kunci', kode: 'tanpa-kunci' };
  /* kunci yang ditempel dari WhatsApp kadang membawa tanda kutip/baris baru */
  if (/["'`\r\n]/.test(kunci)) {
    return { ok: false, kode: 'format', alasan: 'kunci mengandung tanda kutip/baris baru — kirim ulang tanpa tanda kutip' };
  }
  const kendali = new AbortController();
  const jam = setTimeout(() => kendali.abort(), batasMs);
  const dasar = 'https://generativelanguage.googleapis.com/v1beta';
  const header = { 'x-goog-api-key': kunci };   /* kunci di header, bukan URL */
  try {
    /* 1. daftar model + pesan galat apa adanya */
    let daftar = [];
    const rl = await fetch(dasar + '/models?pageSize=200', { headers: header, signal: kendali.signal });
    if (rl.status === 400 || rl.status === 403) {
      const d = await rl.json().catch(() => ({}));
      const pesan = SAMPAH((d.error && d.error.message) || '');
      const mati = /SERVICE_DISABLED|has not been used|is disabled/i.test(pesan);
      return {
        ok: false,
        kode: mati ? 'api-mati' : 'kunci-ditolak',
        alasan: mati
          ? 'kunci sah, tetapi Generative Language API belum diaktifkan untuk proyek kunci itu'
          : 'kunci ditolak (HTTP ' + rl.status + '): ' + pesan,
      };
    }
    if (rl.status === 429) return { ok: false, kode: 'kuota', alasan: 'kuota penuh (429) — kunci sah, tunggu reset' };
    if (rl.status !== 200) return { ok: false, kode: 'http', alasan: 'daftar model menjawab HTTP ' + rl.status };
    const dl = await rl.json().catch(() => ({}));
    daftar = (Array.isArray(dl.models) ? dl.models : [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''));

    /* 2. model yang DIPAKAI bot — urutan sama dengan lib/ai.js */
    const dipakai = String(process.env.AI_VISI_GEMINI || 'gemini-flash-lite-latest,gemini-flash-latest')
      .split(',').map((x) => x.trim()).filter(Boolean);
    const target = dipakai.map((n) => cocokModel(daftar, n)).find(Boolean) || daftar[0] || '';

    /* 3. panggilan generateContent SUNGGUHAN (teks kecil, 8 token) */
    if (target) {
      const badan = JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Balas satu kata: siap' }] }],
        generationConfig: { maxOutputTokens: 8, temperature: 0 },
      });
      const rg = await fetch(dasar + '/models/' + encodeURIComponent(target) + ':generateContent', {
        method: 'POST',
        headers: { ...header, 'content-type': 'application/json' },
        body: badan,
        signal: kendali.signal,
      });
      if (rg.status === 200) {
        const dg = await rg.json().catch(() => ({}));
        const teks = String(((((dg.candidates || [])[0] || {}).content || {}).parts || [])
          .map((x) => x.text || '').join(' ')).trim().slice(0, 30);
        const catatan = dipakai.length && !dipakai.map((n) => cocokModel(daftar, n)).find(Boolean)
          ? ' (model pilihan bot belum tentu ini; AI_VISI_GEMINI=' + dipakai.join(',') + ')'
          : '';
        return { ok: true, kode: 'ok', model: target, alasan: 'kunci BERFUNGSI · model ' + target + ' menjawab' + (teks ? ' "' + teks + '"' : '') + catatan };
      }
      const dg = await rg.json().catch(() => ({}));
      const pesan = SAMPAH((dg.error && dg.error.message) || '');
      if (rg.status === 429) return { ok: false, kode: 'kuota', model: target, alasan: 'kuota penuh (429) untuk ' + target + ' — kunci sah, tunggu reset harian' };
      if (rg.status === 404) {
        return { ok: false, kode: 'model-hilang', model: target,
          alasan: 'model ' + target + ' tidak tersedia untuk kunci ini. Model yang ada: ' + daftar.slice(0, 6).join(', ')
            + (daftar.length > 6 ? ' …' : '') + ' → set AI_VISI_GEMINI ke salah satunya' };
      }
      if (rg.status === 400 || rg.status === 403) {
        return { ok: false, kode: 'kunci-ditolak', model: target,
          alasan: 'kunci ditolak saat generateContent (HTTP ' + rg.status + '): ' + pesan };
      }
      return { ok: false, kode: 'http', model: target, alasan: 'generateContent menjawab HTTP ' + rg.status + (pesan ? ': ' + pesan : '') };
    }

    /* daftar terbaca tetapi tidak ada model generateContent sama sekali */
    return { ok: false, kode: 'tanpa-model', alasan: 'kunci diterima, tetapi tidak ada model generateContent yang bisa dipakai' };
  } catch (e) {
    const putus = /abort/i.test(String((e && e.message) || ''));
    return { ok: false, kode: 'jaringan', alasan: (putus ? 'tidak menjawab dalam ' + Math.round(batasMs / 1000) + ' detik' : 'tidak bisa dihubungi: ' + SAMPAH((e && e.message) || e)) };
  } finally { clearTimeout(jam); }
}

module.exports = {
  PETA, muat, keCfg, simpanKunci, hapusKunci, simpanSandi,
  buatSekali, periksaSekali, status, ujiGemini, ujiSemua, samar,
  berkasKunci: BERKAS_KUNCI, berkasPanel: BERKAS_PANEL,
};
