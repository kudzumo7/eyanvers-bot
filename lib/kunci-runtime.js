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
function simpanKunci(nama, nilai) {
  const env = PETA[String(nama || '').toLowerCase()];
  const isi = String(nilai || '').trim();
  if (!env) return { ok: false, alasan: 'nama kunci tidak dikenal (pakai: ' + Object.keys(PETA).join(', ') + ')' };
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

/* Uji kunci Gemini dengan panggilan sungguhan (jujur, bukan tebakan). */
async function ujiGemini(nilai, batasMs = 12000) {
  const kunci = String(nilai || process.env.GEMINI_API_KEY || '').trim();
  if (!kunci) return { ok: false, alasan: 'belum ada kunci' };
  const kendali = new AbortController();
  const jam = setTimeout(() => kendali.abort(), batasMs);
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(kunci), { signal: kendali.signal });
    if (r.status === 200) {
      const d = await r.json().catch(() => ({}));
      const jumlah = Array.isArray(d.models) ? d.models.length : 0;
      return { ok: true, alasan: jumlah + ' model terbaca' };
    }
    if (r.status === 400 || r.status === 403) return { ok: false, alasan: 'kunci ditolak (HTTP ' + r.status + ')' };
    return { ok: false, alasan: 'HTTP ' + r.status };
  } catch (e) {
    return { ok: false, alasan: 'tidak bisa dihubungi: ' + String((e && e.message) || e).slice(0, 60) };
  } finally { clearTimeout(jam); }
}

module.exports = {
  PETA, muat, keCfg, simpanKunci, hapusKunci, simpanSandi,
  buatSekali, periksaSekali, status, ujiGemini, samar,
  berkasKunci: BERKAS_KUNCI, berkasPanel: BERKAS_PANEL,
};
