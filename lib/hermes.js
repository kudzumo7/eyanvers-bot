'use strict';
/* ============================================================================
 * HERMES AGENT (Nous Research) — klien API server OpenAI-compatible
 *
 * Kenapa ada berkas ini:
 *   Hermes Agent (github.com/NousResearch/hermes-agent) adalah aplikasi Python
 *   terpisah — bukan paket npm — jadi TIDAK bisa di-`npm install` ke bot Node.js
 *   ini. Yang bisa disambungkan adalah **API server** miliknya: Hermes
 *   menyediakan endpoint OpenAI-compatible di http://127.0.0.1:8642/v1
 *   (aktifkan dengan API_SERVER_ENABLED=true + API_SERVER_KEY di ~/.hermes/.env,
 *   lalu jalankan `hermes gateway`).
 *
 *   Dengan berkas ini, bot memakai Hermes sebagai otak utama: satu permintaan
 *   chat dikirim ke /v1/chat/completions, Hermes yang menjalankan tool, memori
 *   dan skill-nya, lalu jawaban akhirnya dikembalikan ke WhatsApp.
 *
 * Aturan penting (supaya bot tidak pernah mati karena Hermes):
 *   • kalau HERMES_API_KEY belum diisi  → provider ini DILEWATI sepenuhnya
 *     (tidak ada panggilan jaringan, tidak ada tambahan waktu tunggu)
 *   • kalau Hermes tidak menjawab / menolak → dimatikan sementara
 *     (5 menit untuk gangguan jaringan, 30 menit untuk kunci ditolak),
 *     rantai AI lama tetap jalan seperti biasa
 *   • semua panggilan ber-timeout, semua galat ditangkap; tidak ada exception
 *     yang naik ke pemanggil
 *
 * Endpoint yang dipakai (sesuai dokumentasi Hermes Agent):
 *   POST /v1/chat/completions   → jawaban model (stateless, kirim messages)
 *   GET  /v1/models             → daftar model (di sini: hermes-agent)
 *   GET  /v1/health             → {"status":"ok"}
 *   header X-Hermes-Session-Id  → opsional, menyambung riwayat di sisi Hermes
 * ========================================================================== */
const cfg = require('../config');

const SEHAT_CACHE_MS = 60 * 1000;          /* hasil /health dipakai 1 menit */
const MATI_JARINGAN_MS = 5 * 60 * 1000;    /* tidak bisa dihubungi */
const MATI_KUNCI_MS = 30 * 60 * 1000;      /* kunci ditolak (401/403) */
const BATAS_JAWAB_MS = 90 * 1000;          /* Hermes menjalankan tool → lebih lama */

const state = {
  sehat: null,          /* true/false/null(belum diperiksa) */
  sehatPada: 0,
  matiSampai: 0,
  alasan: '',
  terakhirOk: 0,
  terakhirGagal: 0,
  jumlahOk: 0,
  jumlahGagal: 0,
};

/* ---------------------------------------------------------------------------
 * MODE CLI — untuk pemasangan TANPA API server.
 *
 * Kenyataan yang sering bikin "Hermes tidak aktif": alur HTTP butuh
 * HERMES_URL + `hermes gateway` yang berjalan. Banyak orang hanya memasang
 * aplikasi Hermes-nya (pip) tanpa menyalakan gateway, jadi provider `hermes`
 * selalu dilewati. Sekarang, kalau `hermes` ada di PATH dan HERMES_URL kosong,
 * bot memanggil CLI-nya langsung (`hermes -z "<prompt>" -m <model>`) — Hermes
 * tetap jadi otak utama, lengkap dengan skill-nya.
 *
 * Matikan: HERMES_CLI=0.  Atur model: HERMES_CLI_MODEL.
 * ------------------------------------------------------------------------- */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

let runnerUji = null;                 /* dipakai uji: (args, opsi) => Promise<{stdout}> */
function _uji(runner) { runnerUji = runner || null; }

function binerHermes() {
  if (runnerUji) return 'hermes';
  for (const kandidat of String(process.env.HERMES_BIN || 'hermes').split(':')) {
    if (!kandidat) continue;
    if (kandidat.includes('/')) { try { if (fs.existsSync(kandidat)) return kandidat; } catch (_) {} continue; }
    for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
      if (!dir) continue;
      const calon = path.join(dir, kandidat);
      try { if (fs.existsSync(calon)) return calon; } catch (_) {}
    }
  }
  return '';
}

/** 'http' | 'cli' | '' (tidak aktif) */
function mode() {
  if (urlDasar() && (kunci() || String(process.env.HERMES_AKTIF || '') === '1')) return 'http';
  if (String(process.env.HERMES_CLI ?? '1') === '0') return '';
  return binerHermes() ? 'cli' : '';
}

function modelCli() {
  return String(process.env.HERMES_CLI_MODEL || 'liquid/lfm-3-1.7b:free');
}

function bersihkanAnsi(t) {
  return String(t || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '').trim();
}

function rapikanUntukCli(messages) {
  /* CLI menerima satu prompt; gabungkan system + percakapan jadi teks yang jelas */
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const obrolan = messages.filter((m) => m.role !== 'system')
    .map((m) => (m.role === 'assistant' ? 'ASISTEN: ' : 'PENGGUNA: ') + String(m.content || ''))
    .join('\n\n');
  return [system, obrolan].filter(Boolean).join('\n\n---\n\n').slice(0, 12000);
}

function jalankanCli(prompt) {
  const args = ['-z', prompt, '-m', modelCli()];
  const batas = Number(process.env.HERMES_CLI_BATAS_MS || 90000);
  if (runnerUji) return runnerUji(args, { timeout: batas });
  return new Promise((selesai, gagal) => {
    execFile(binerHermes(), args, {
      timeout: batas, maxBuffer: 4 * 1024 * 1024, killSignal: 'SIGKILL',
      env: { ...process.env },
    }, (err, stdout, stderr) => {
      if (err) return gagal(new Error(String(stderr || err.message || 'hermes gagal').slice(0, 300)));
      selesai({ stdout });
    });
  });
}

async function chatCli(messages, maxTokens, opsi = {}) {
  const prompt = rapikanUntukCli(messages);
  if (!prompt) return null;
  try {
    const { stdout } = await jalankanCli(prompt);
    const teks = bersihkanAnsi(stdout);
    if (!teks) { matikanSementara(MATI_JARINGAN_MS, 'CLI tidak menjawab'); return null; }
    state.sehat = true;
    state.sehatPada = Date.now();
    state.terakhirOk = Date.now();
    state.jumlahOk += 1;
    return teks;
  } catch (e) {
    matikanSementara(MATI_JARINGAN_MS, `CLI: ${String((e && e.message) || e).slice(0, 100)}`);
    return null;
  }
}

function urlDasar() {
  return String((cfg.ai && cfg.ai.hermesUrl) || '').replace(/\/+$/, '');
}
function kunci() {
  return String((cfg.ai && cfg.ai.hermes) || '');
}
function model() {
  return String((cfg.ai && cfg.ai.hermesModel) || 'hermes-agent');
}
function sesi() {
  return String((cfg.ai && cfg.ai.hermesSesi) || '');
}

/** Aktif = sudah dikonfigurasi DAN tidak sedang dimatikan sementara. */
function aktif() {
  if (Date.now() < state.matiSampai) return false;
  return mode() !== '';
}

function matikanSementara(ms, alasan) {
  state.matiSampai = Date.now() + ms;
  state.alasan = String(alasan || '').slice(0, 120);
  state.terakhirGagal = Date.now();
  state.jumlahGagal += 1;
}

function hidupkan() {
  state.matiSampai = 0;
  state.alasan = '';
  return true;
}

function ringkasKunci(k) {
  const s = String(k || '');
  if (!s) return '(kosong)';
  if (s.length <= 10) return '••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function kepalaAuth() {
  const h = { 'Content-Type': 'application/json' };
  if (kunci()) h.Authorization = 'Bearer ' + kunci();
  return h;
}

async function minta(url, opsi = {}, timeout = 5000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(url, { ...opsi, signal: ctrl ? ctrl.signal : undefined });
    const teks = await res.text();
    let json = null;
    try { json = JSON.parse(teks); } catch (_) {}
    return { ok: res.ok, status: res.status, json, teks };
  } finally {
    if (t) clearTimeout(t);
  }
}

/** Periksa hidup/matinya API server Hermes (hasil disimpan 1 menit). */
async function sehat(opsi = {}) {
  if (!urlDasar()) return false;
  if (!opsi.paksa && state.sehat !== null && Date.now() - state.sehatPada < SEHAT_CACHE_MS) {
    return state.sehat;
  }
  let hasil = false;
  for (const jalur of ['/health', '/v1/health']) {
    try {
      const r = await minta(urlDasar().replace(/\/v1$/, '') + jalur, { method: 'GET', headers: kepalaAuth() }, 2500);
      if (r.ok) { hasil = true; break; }
    } catch (_) {}
  }
  state.sehat = hasil;
  state.sehatPada = Date.now();
  return hasil;
}

/** Daftar model yang dilayani Hermes (biasanya satu: hermes-agent). */
async function daftarModel(opsi = {}) {
  if (!urlDasar()) return [];
  try {
    const r = await minta(urlDasar() + '/models', { method: 'GET', headers: kepalaAuth() }, opsi.timeout || 4000);
    const isi = r.json && Array.isArray(r.json.data) ? r.json.data : [];
    return isi.map((m) => m && (m.id || m.name)).filter(Boolean);
  } catch (_) { return []; }
}

/**
 * Kirim percakapan ke Hermes.
 * @param {Array<{role:string,content:string}>} messages
 * @param {number} maxTokens
 * @param {{sesi?:string, suhu?:number}} opsi
 * @returns {Promise<string|null>} teks jawaban, atau null bila dilewati/gagal
 */
async function chat(messages, maxTokens = 1024, opsi = {}) {
  if (!aktif()) return null;
  if (!Array.isArray(messages) || !messages.length) return null;
  if (mode() === 'cli') return chatCli(messages, maxTokens, opsi);

  const badan = {
    model: model(),
    messages,
    stream: false,
    temperature: opsi.suhu == null ? 0.7 : opsi.suhu,
    max_tokens: Math.max(256, Number(maxTokens) || 1024),
  };
  const kepala = kepalaAuth();
  const idSesi = opsi.sesi || sesi();
  if (idSesi) kepala['X-Hermes-Session-Id'] = String(idSesi).slice(0, 80);

  try {
    const r = await minta(urlDasar() + '/chat/completions', {
      method: 'POST', headers: kepala, body: JSON.stringify(badan),
    }, BATAS_JAWAB_MS);

    if (r.status === 401 || r.status === 403) {
      matikanSementara(MATI_KUNCI_MS, `kunci ditolak (HTTP ${r.status})`);
      console.log('[HERMES] kunci ditolak — provider dimatikan 30 menit');
      return null;
    }
    if (!r.ok) {
      const pesan = (r.json && r.json.error && (r.json.error.message || r.json.error)) || `HTTP ${r.status}`;
      matikanSementara(MATI_JARINGAN_MS, String(pesan).slice(0, 100));
      console.log(`[HERMES] gagal: HTTP ${r.status}`);
      return null;
    }

    const pilihan = r.json && Array.isArray(r.json.choices) ? r.json.choices[0] : null;
    let teks = pilihan && pilihan.message ? pilihan.message.content : null;
    if (Array.isArray(teks)) teks = teks.map((x) => (x && x.text) || '').join('');
    teks = String(teks || '').trim();
    if (!teks) {
      /* Hermes bisa mengembalikan jawaban kosong kalau hanya memakai tool —
         jangan dimatikan, cukup lewati permintaan ini. */
      console.log('[HERMES] jawaban kosong (mungkin hanya tool) — dilewati');
      return null;
    }

    state.jumlahOk += 1;
    state.terakhirOk = Date.now();
    state.sehat = true;
    state.sehatPada = Date.now();
    return teks;
  } catch (e) {
    const pesan = String((e && e.message) || e);
    matikanSementara(MATI_JARINGAN_MS, pesan.slice(0, 100));
    console.log('[HERMES] tidak bisa dihubungi: ' + pesan.slice(0, 80));
    return null;
  }
}

function status() {
  const url = urlDasar();
  return {
    aktif: aktif(),
    mode: mode(),
    biner: binerHermes() || null,
    modelCli: modelCli(),
    terpasang: !!url,
    terkunci: !kunci() && String(process.env.HERMES_AKTIF || '') !== '1',
    url: url || '(belum diisi)',
    model: model(),
    kunci: ringkasKunci(kunci()),
    sehat: state.sehat,
    dimatikanSampai: state.matiSampai,
    alasan: state.alasan,
    terakhirOk: state.terakhirOk,
    jumlahOk: state.jumlahOk,
    jumlahGagal: state.jumlahGagal,
  };
}

module.exports = {
  aktif, chat, chatCli, mode, binerHermes, status, hidupkan, ringkasKunci, _uji,
  _state: state,   /* untuk uji */
};
