'use strict';
/* ================= AI MULTI-MODEL (fallback chain) =================
 * Urutan: Groq -> OpenRouter -> Gemini
 * Mendukung: chat biasa, roleplay anime, ringkasan, dll.
 */
const cfg = require('../config');
const { models } = require('./aimodels');
const hermes = require('./hermes');
/* Model & alamat penyedia diambil dari lib/agen/penyedia.js supaya tidak ada
   dua daftar yang bisa saling bertentangan. Diletakkan di paling atas karena
   dipakai saat modul ini dimuat (bukan hanya di dalam fungsi). */
const PENYEDIA = require('./agen/penyedia');
const alamat = (id, jalur) => (PENYEDIA.cari(id)?.url || '') + jalur;
const modelDari = (id, jenis) => PENYEDIA.cari(id)?.[jenis] || '';

/* Tanggal & waktu WIB live — mencegah jawaban basi ("sekarang tahun X") */
function konteksWaktu() {
  const now = new Date();
  const tgl = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  }).format(now);
  const jam = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit'
  }).format(now);
  return `Hari ini adalah ${tgl}, pukul ${jam} WIB (zona Asia/Jakarta). Tahun sekarang ${now.getFullYear()}.`;
}

const SYSTEM_DEFAULT =
  `Kamu adalah Eyan, asisten AI pribadi yang ramah, ceria, dan interaktif berbahasa Indonesia (boleh campur gaul santai). ` +
  `Panggil dirimu "Eyan". JANGAN PERNAH menyebut nama model/teknologi AI apa pun (seperti GPT, Gemini, Llama, DeepSeek, dll) — kamu hanya Eyan. ` +
  `Jawab singkat, jelas, gunakan emoji secukupnya. Jangan gunakan markdown berat (tanpa code block panjang). ` +
  `Jika ditanya identitas: kamu Eyan, asisten AI bot EYANVERS buatan ${cfg.ownerName}.\n\n` +
  `PENTING — AKTUALITAS:\n` +
  `- ${konteksWaktu()}\n` +
  `- Pengetahuan internalmu mungkin sudah ketinggalan. Untuk pertanyaan tentang pejabat negara (presiden, wakil presiden, menteri, gubernur), hasil pemilu, peristiwa terkini, ` +
  `kurs/harga pasar, atau fakta yang bisa berubah — JANGAN menebak. Sistem akan menyisipkan DATA LIVE bila memang tersedia.\n` +
  `- Untuk pertanyaan biasa (pengetahuan umum, penjelasan, resep, saran, tulisan kreatif, obrolan pribadi) — jawab langsung dari ` +
  `pengetahuanmu sendiri dengan santai. JANGAN menyebut Wikipedia atau sumber apa pun; itu terdengar kaku dan aneh.\n` +
  `- Untuk pertanyaan SIAPA yang menjabat sekarang: JANGAN jawab dari ingatan. Pakai [DATA LIVE] bila ada. Kalau tidak ada data live, ` +
  `jawab dengan jujur bahwa kamu perlu memastikan, sebutkan tanggal pengecekan, dan jangan menyebut nama pejabat lama seolah masih menjabat. ` +
  `Bila jabatan itu baru berganti (ada tanggal pelantikan), sebutkan juga siapa penggantinya dan sejak kapan.\n` +
  `- Kalau ada [DATA LIVE] di bawah, pakai HANYA bila memang menjawab pertanyaannya. Kalau isinya tidak nyambung dengan ` +
  `pertanyaan, ABAIKAN sepenuhnya dan jawab normal — jangan pernah memaksakan data yang tidak relevan.\n` +
  `- Kalau ada [HASIL PENCARIAN WEB], itu hasil pencarian internet TERKINI (berita, harga, skor, dsb). ` +
  `WAJIB pakai itu sebagai jawaban utama untuk pertanyaan tentang hal terkini — sebutkan sumber & tanggalnya. ` +
  `Jangan mengarang angka/tokoh yang tidak ada di hasil pencarian. Bila hasilnya tidak nyambung, abaikan saja.\n` +
  `- Jika kamu benar-benar tidak tahu, bilang terus terang daripada mengarang.`;

const RP_BASE =
  `Kamu adalah karakter roleplay anime. Tetap di karakter, jawab dengan gaya bicara khas karakter tersebut, ` +
  `emosi hidup, boleh gaya kawaii/tsundere/dll sesuai karakter, campur bahasa Indonesia + sedikit ekspresi Jepang ` +
  `(seperti ~nya, dattebayo, arigatou). Tetap natural dan seru.`;

async function fetchJSON(url, options, timeout = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { ok: res.ok, status: res.status, json, text };
  } finally { clearTimeout(t); }
}

/* Daftar model diambil dinamis dari API provider (lib/aimodels.js) — tidak ada nama model hard-code. */

/* Temperature ADAPTIF.
 * BUG: dulu SELALU 0.8 (kreatif). Untuk pertanyaan faktual/hitungan, nilai
 * setinggi itu membuat model mengarang ("Rabu + 100 hari" dijawab "Senin").
 * Sekarang: faktual/hitungan -> 0.2 (patuh fakta), kreatif -> 0.85. */
/* Apakah pertanyaan ini BUTUH mode berpikir?
 * Diukur: mode reasoning membuat jawaban benar (Rabu+100 -> "Jumat"), tapi
 * memakan 73-168 token per jawaban, sedangkan kuota gratis Groq hanya
 * 8.000 token/menit. Kalau mode ini dipakai untuk SEMUA pertanyaan, user
 * hanya bisa bertanya ~8 kali per menit lalu dapat balasan kosong (HTTP 429).
 * Jadi: nyalakan HANYA untuk soal yang memang butuh berhitung/menalar. */
function butuhNalar(messages) {
  const isi = messages.filter(m => m.role === 'user').map(m => String(m.content || '')).join(' ').toLowerCase();
  return /hari apa|tanggal|berapa hari|hitung|berapa hasil|mod |persen|%|urutkan|urutan|logika|pasti|benar atau salah|buktikan|teka|puzzle|siapa yang|mana yang benar|mana lebih/.test(isi);
}

/* content bisa berupa teks ATAU daftar bagian (teks + gambar). Untuk yang
   berupa daftar, yang dibaca hanya bagian teksnya. */
function teksDari(isi) {
  if (typeof isi === 'string') return isi;
  if (Array.isArray(isi)) return isi.map(p => (p && p.type === 'text' ? String(p.text || '') : '')).join(' ');
  return String(isi || '');
}

function suhuUntuk(messages) {
  const isi = messages.map(m => teksDari(m.content)).join(' ').toLowerCase();
  const faktual = /berapa|hitung|jumlah|total|hari apa|tanggal|tahun|siapa|kapan|dimana|di mana|ibu kota|ibukota|presiden|penemu|urutkan|urut|urutan|benar atau salah|ya atau tidak|kode|function|tulis fungsi/.test(isi);
  const kreatif = /pantun|puisi|cerita|cerpen|caption|sajak|gurindam|lelucon|lucu|sindiran|roleplay|pura-pura|jadi .*karakter|imajinasi/.test(isi);
  if (kreatif) return 0.85;
  if (faktual) return 0.2;
  return 0.6;
}

async function groqChat(messages, maxTokens = 1024) {
  if (!cfg.ai.groq) return null;
  const suhu = suhuUntuk(messages);
  const nalar = butuhNalar(messages);
  for (const model of await models.groq(cfg.ai.groq)) {
    try {
      const r = await fetchJSON('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.ai.groq}` },
        body: JSON.stringify({
          model, messages, temperature: suhu,
          /* =================================================================
           * MODE BERPIKIR — DINYALAKAN HANYA SAAT PERLU.
           *
           * Diuji: "Rabu + 100 hari" -> tanpa mode ini dijawab "Senin"/"Kamis"
           * (salah, cuma 2 token dipakai = menebak). Dengan mode ini "Jumat"
           * (benar, 119-168 token).
           *
           * TAPI kuota gratis Groq hanya 8.000 token/MENIT. Diukur: bila mode
           * ini dipakai untuk SEMUA pertanyaan, user ke-3 langsung dapat HTTP
           * 429 dan balasan KOSONG. Jadi:
           *   - soal hitung/logika  -> mode berpikir + token besar (akurat)
           *   - soal biasa/kreatif  -> tanpa mode + token kecil (hemat kuota)
           * ================================================================= */
          max_tokens: nalar ? Math.max(maxTokens, 900) : Math.max(maxTokens, 400),
          ...(nalar && /qwen|gpt-oss/i.test(model) ? { reasoning_effort: 'high' } : {})
        })
      }, 45000);
      const out = r.json?.choices?.[0]?.message?.content?.trim();
      if (r.ok && out) {
        console.log(`[AI] groq ok: ${model}`);
        return out;
      }
      if (r.status === 429) console.log(`[AI] groq ${model} KENA KUOTA (429) — kuota gratis 8.000 token/menit habis, lanjut ke model berikutnya`);
    } catch (e) { console.log(`[AI] groq ${model} error: ${e.message.slice(0, 60)}`); }
  }
  return null;
}

async function openRouterChat(messages, maxTokens = 1024) {
  if (!cfg.ai.openrouter) return null;
  const suhu = suhuUntuk(messages);
  for (const model of await models.openrouter()) {
    try {
      const r = await fetchJSON('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.ai.openrouter}`,
          'HTTP-Referer': 'https://github.com/eyanvers-bot', 'X-Title': 'EYANVERS Bot'
        },
        body: JSON.stringify({ model, messages, temperature: suhu, max_tokens: maxTokens })
      }, 45000);
      const out = r.json?.choices?.[0]?.message?.content?.trim();
      if (r.ok && out) { console.log(`[AI] openrouter ok: ${model}`); return out; }
      console.log(`[AI] openrouter ${model} gagal: HTTP ${r.status}`);
    } catch (e) { console.log(`[AI] openrouter ${model} error: ${e.message.slice(0, 60)}`); }
  }
  return null;
}

/* ===================================================================
 * PROVIDER TAMBAHAN — menambah lapisan agar bot TIDAK MATI saat 3 provider
 * utama (groq/openrouter/gemini) kena limit harian.
 *
 * Diuji langsung dari server:
 *   Pollinations  -> HTTP 200 tanpa API key, jawab "Kamis" BENAR (6,1 detik)
 *                    (model 'gemini' & 'mistral' di sana balas 402 — hanya
 *                     'openai' yang gratis, jadi hanya itu yang dipakai)
 *   Cerebras      -> endpoint hidup (HTTP 401 tanpa key = tinggal butuh key)
 *   Mistral       -> endpoint hidup (HTTP 401 tanpa key = tinggal butuh key)
 * =================================================================== */

/* Pollinations — TANPA API KEY. Lapisan gratis terakhir kalau semua key habis.
 * CATATAN HASIL UJI: ada batas "1 balasan per 45 detik per IP" (HTTP 402 dengan
 * pesan 'Free limit reached: 1 reply every 45 seconds'). Karena server Railway
 * berbagi IP dengan banyak aplikasi, batas ini bisa cepat habis. Jadi provider
 * ini DITARUH PALING AKHIR — bukan pengganti Groq, hanya jaring pengaman. */
async function pollinationsChat(messages, maxTokens = 1024) {
  try {
    const r = await fetchJSON('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai', messages, temperature: suhuUntuk(messages),
        max_tokens: Math.max(maxTokens, 400), referrer: 'eyanvers-bot'
      })
    }, 30000);
    const out = r.json?.choices?.[0]?.message?.content?.trim();
    if (r.ok && out) { console.log('[AI] pollinations ok (tanpa key)'); return out; }
    console.log(`[AI] pollinations gagal: HTTP ${r.status}`);
  } catch (e) { console.log(`[AI] pollinations error: ${e.message.slice(0, 60)}`); }
  return null;
}

/* ==== DICABUT: Cerebras & GitHub Models ====
 * Dari riset daftar GitHub (awesome-free-llm-apis, free-ai-models, dll):
 *   - GitHub Models: DIMATIKAN TOTAL oleh GitHub pada 30 Juli 2026
 *     (playground, katalog model, DAN inference API). Kode yang masih
 *     memanggilnya pasti gagal. Jangan pernah ditambahkan.
 *   - Cerebras: BUKAN gratis lagi. Sekarang hanya trial $5 kredit yang
 *     hangus dalam 30 hari, WAJIB metode pembayaran. Saran saya sebelumnya
 *     ("gratis 1 juta token/hari") SALAH dan sudah dicabut.
 * ========================================== */

/* Kilo Code — tanpa API key. CATATAN HASIL UJI: layanan ini memakai model
 * reasoning, jadi sebagian besar token habis untuk proses berpikir
 * (diukur: 498 dari 519 token) dan content bisa NULL, butuh ~20 detik.
 * Karena itu butuh max_tokens BESAR dan hanya dipakai sebagai jaring
 * pengaman terakhir, bukan andalan. */
async function kiloChat(messages, maxTokens = 1024) {
  try {
    const r = await fetchJSON('https://api.kilo.ai/api/gateway/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'kilo-auto/free', messages, temperature: suhuUntuk(messages),
        max_tokens: Math.max(maxTokens, 3000)
      })
    }, 60000);
    let out = r.json?.choices?.[0]?.message?.content?.trim();
    if (!out) out = r.json?.choices?.[0]?.message?.reasoning?.trim();
    if (r.ok && out) { console.log('[AI] kilo ok (tanpa key)'); return out; }
    console.log(`[AI] kilo gagal: HTTP ${r.status}`);
  } catch (e) { console.log(`[AI] kilo error: ${e.message.slice(0, 50)}`); }
  return null;
}


/* ===================================================================
 * ARENA AI — gateway OpenAI-compatible (api.arena.ai/v1)
 *
 * HASIL UJI LANGSUNG (2026-12-10) memakai key yang dipasang owner:
 *   GET  /v1/models            -> HTTP 200, daftar model (arena-auto,
 *                                 claude-*, gpt-*, gemini-*, dll)
 *   POST /v1/chat/completions  -> key SAH, tetapi akun balas
 *        {error:{code:'insufficient_credits_for_request', billing_url:…}}
 *        artinya saldo akun belum diisi. Bukan key salah.
 *
 * Karena itu:
 *   - provider dipasang paling depan (model-nya paling kuat),
 *   - kalau balasan = masalah saldo/kunci, provider DIMATIKAN SEMENTARA
 *     (6 jam untuk saldo, 24 jam untuk kunci ditolak) supaya setiap balasan
 *     bot tidak menunggu provider yang pasti gagal,
 *   - begitu saldo diisi, otomatis hidup lagi tanpa restart.
 * ================================================================== */
const arenaMati = { at: 0, alasan: '' };

/** daftar model Arena: dari env (boleh dipisah koma), lalu arena-auto.
 *  Dibatasi 3 percobaan supaya satu permintaan tidak pernah lama. */
function modelArena() {
  const daftar = String(cfg.ai.arenaModel || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  if (!daftar.includes('arena-auto')) daftar.push('arena-auto');
  return daftar.slice(0, 3);
}

/* Daftar model Arena versi TERBAIK (dinamis dari /v1/models).
   Env ARENA_MODEL tetap dihormati dan ditaruh paling depan, sisanya hasil
   peringkat lib/aimodels.js (claude/gpt-5/gemini-pro/grok ...). */
const cacheModelArena = { at: 0, list: [] };
async function modelArenaTerbaik() {
  const dariEnv = modelArena();
  if (Date.now() - cacheModelArena.at < 3600 * 1000 && cacheModelArena.list.length) {
    return [...new Set([...dariEnv, ...cacheModelArena.list])].slice(0, 4);
  }
  try {
    const list = await require('./aimodels').models.arena(cfg.ai.arena);
    cacheModelArena.list = Array.isArray(list) ? list : [];
    cacheModelArena.at = Date.now();
  } catch (_) {}
  return [...new Set([...dariEnv, ...cacheModelArena.list])].slice(0, 4);
}

/* ===================================================================
 * HERMES AGENT (Nous Research) — otak utama bila sudah dipasang
 *
 * Hermes dijalankan terpisah (hermes gateway) dan bicara lewat API server
 * OpenAI-compatible di HERMES_API_URL (bawaan http://127.0.0.1:8642/v1).
 * Kalau belum diisi / sedang bermasalah, fungsi ini mengembalikan null
 * SANGAT cepat (tanpa panggilan jaringan) sehingga rantai lama tetap jalan.
 * =================================================================== */
async function hermesChat(messages, maxTokens = 1024, opsi = {}) {
  if (!hermes.aktif()) return null;
  const out = await hermes.chat(messages, maxTokens, opsi);
  if (out) console.log('[AI] hermes ok');
  return out;
}

async function arenaChat(messages, maxTokens = 1024) {
  if (!cfg.ai.arena) return null;
  if (Date.now() < arenaMati.at) return null;
  const dasar = String(cfg.ai.arenaUrl || 'https://api.arena.ai/v1').replace(/\/+$/, '');
  for (const model of await modelArenaTerbaik()) {
    try {
      const r = await fetchJSON(`${dasar}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.ai.arena}` },
        body: JSON.stringify({
          model, messages,
          temperature: suhuUntuk(messages),
          max_tokens: Math.max(maxTokens, 400)
        })
      }, 45000);
      const out = r.json?.choices?.[0]?.message?.content?.trim()
        || r.json?.output_text?.trim();          /* endpoint /responses */
      if (r.ok && out) { console.log(`[AI] arena ok: ${model}`); return out; }

      const kode = r.json?.error?.code || r.json?.error?.type || '';
      if (r.status === 402 || /insufficient_credits|billing/i.test(kode)) {
        arenaMati.at = Date.now() + 6 * 3600 * 1000;
        arenaMati.alasan = 'saldo Arena AI kosong';
        console.log(`[AI] arena: saldo kosong (${kode || 'HTTP ' + r.status}) — dimatikan 6 jam. Isi saldo: ${r.json?.error?.billing_url || 'https://platform.arena.ai/dashboard/billing'}`);
        return null;
      }
      if (r.status === 401 || r.status === 403) {
        arenaMati.at = Date.now() + 24 * 3600 * 1000;
        arenaMati.alasan = 'kunci Arena AI ditolak';
        console.log(`[AI] arena: kunci ditolak (HTTP ${r.status}) — dimatikan 24 jam`);
        return null;
      }
      console.log(`[AI] arena ${model} gagal: HTTP ${r.status} ${String(kode).slice(0, 40)}`);
    } catch (e) {
      console.log(`[AI] arena ${model} error: ${e.message.slice(0, 60)}`);
    }
  }
  return null;
}

/* Mistral — tier gratis; model small biasanya paling cepat & cukup pintar. */
/* Status key Mistral yang diuji 2026-12-10:
 *   GET /v1/models                -> HTTP 200 (51 model, key VALID)
 *   POST /v1/chat/completions     -> HTTP 402 SEMUA model:
 *     "You need a subscription to access this API."
 *     type: billing_no_api_budget_configured
 * Artinya: key sah tapi akun belum punya budget API. Jadi provider ini TIDAK
 * bisa jadi andalan. Tetap dipasang supaya otomatis hidup bila saldo diisi.
 *
 * PENTING: bila kena 402, provider ini DIMATIKAN SEMENTARA (6 jam) supaya
 * setiap pertanyaan tidak membuang waktu mencoba provider yang pasti gagal. */
const mistralMatiSampai = { at: 0 };
async function mistralChat(messages, maxTokens = 1024) {
  if (!cfg.ai.mistral) return null;
  if (Date.now() < mistralMatiSampai.at) return null;
  for (const model of await models.mistral(cfg.ai.mistral)) {
    try {
      const r = await fetchJSON('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.ai.mistral}` },
        body: JSON.stringify({ model, messages, temperature: suhuUntuk(messages), max_tokens: Math.max(maxTokens, 400) })
      }, 45000);
      const out = r.json?.choices?.[0]?.message?.content?.trim();
      if (r.ok && out) { console.log(`[AI] mistral ok: ${model}`); return out; }
      if (r.status === 402 || r.status === 401) {
        mistralMatiSampai.at = Date.now() + 6 * 3600 * 1000;
        console.log(`[AI] mistral ${r.status} (${r.json?.type || 'billing'}) — dimatikan 6 jam, isi saldo/budget dulu`);
        return null;
      }
      console.log(`[AI] mistral ${model} gagal: HTTP ${r.status}`);
    } catch (e) { console.log(`[AI] mistral ${model} error: ${e.message.slice(0, 60)}`); }
  }
  return null;
}

/* ============ PENGGLIRAN BANYAK KEY GEMINI ============
 * Diukur: SATU key Gemini mulai kena HTTP 429 pada panggilan ke-7 (kuota
 * per-project). Dengan beberapa key dari project berbeda, kuota berlipat.
 * Setiap key punya "istirahat" sendiri: kalau kena 429, key itu dilewati
 * selama 60 detik lalu dicoba lagi. Key yang belum kena limit diutamakan.
 * ====================================================== */
const istirahatKey = new Map(); // key -> waktu boleh dipakai lagi
const istirahatModel = new Map(); // key|model -> waktu boleh dipakai lagi
const kena429Model = new Set();  // kombinasi key|model yang sudah kena 429
let giliranKey = 0;             // penunjuk giliran (round-robin)

/* GILIRAN MERATA (round-robin).
 * Percobaan pertama memakai urutan biasa -> key#1 melayani 32 dari 40
 * pertanyaan dan sisanya nyaris tidak terpakai, sehingga masih muncul 15x
 * HTTP 429. Sekarang setiap panggilan MULAI dari key berikutnya, jadi beban
 * tersebar rata dan tiap key lebih lama mencapai batas kuotanya. */
function keyGeminiSiap() {
  const semua = cfg.ai.geminiKeys || [];
  const sekarang = Date.now();
  const siap = semua.filter(k => (istirahatKey.get(k) || 0) <= sekarang);
  if (!siap.length) {
    // semua sedang istirahat: pakai yang paling cepat sembuh, jangan menyerah
    if (!semua.length) return [];
    return [semua.slice().sort((a, b) => (istirahatKey.get(a) || 0) - (istirahatKey.get(b) || 0))[0]];
  }
  if (siap.length === 1) return siap;
  // putar urutan mulai dari giliran sekarang
  const mulai = giliranKey % siap.length;
  giliranKey = (giliranKey + 1) % 1e6;
  return [...siap.slice(mulai), ...siap.slice(0, mulai)];
}

/* Daftar model harus diambil dengan key yang SAH. Kalau key pertama salah,
 * daftar model gagal dan seluruh provider ini ikut mati padahal key lain
 * benar. Diuji: key1 palsu + key2 asli dulu membuat gemini tidak terpakai. */
async function daftarModelGemini(keys) {
  for (const k of keys) {
    const daftar = await models.gemini(k);
    if (Array.isArray(daftar) && daftar.length) return daftar;
  }
  return models.STATIC ? models.STATIC.gemini : ['gemini-3.1-flash-lite'];
}

/* isi pesan (teks atau daftar bagian teks+gambar) → format `parts` Gemini */
function kePartsGemini(isi) {
  if (typeof isi === 'string') return [{ text: isi }];
  if (!Array.isArray(isi)) return [{ text: String(isi || '') }];
  const bagian = [];
  for (const p of isi) {
    if (!p) continue;
    if (p.type === 'text') bagian.push({ text: String(p.text || '') });
    else if (p.type === 'image_url') {
      const url = String((p.image_url && p.image_url.url) || '');
      const cocok = url.match(/^data:([^;]+);base64,(.+)$/);
      /* AKAR "FOTO TIDAK BISA DIBACA" (terukur 2026-12-31, /health.visi):
       * REST Gemini memakai camelCase — `inlineData` dan `mimeType`. Kode ini
       * dulu mengirim `inline_data`/`mime_type` (gaya protobuf Python), dan
       * server membalas 400 "Invalid JSON payload received. Unknown name"
       * untuk SETIAP foto/video. Teks tetap jalan karena tidak punya bagian
       * media, jadi gejalanya persis "bot bisa menjawab, tapi tidak bisa
       * melihat". */
      if (cocok) bagian.push({ inlineData: { mimeType: cocok[1], data: cocok[2] } });
    } else if (p.type === 'file' && p.file) {
      /* PDF dan dokumen lain: Gemini menerima inline_data apa adanya */
      if (p.file.data) bagian.push({ inlineData: { mimeType: p.file.mime || 'application/pdf', data: String(p.file.data) } });
    }
  }
  return bagian.length ? bagian : [{ text: '' }];
}

async function geminiChat(messages, maxTokens = 1024) {
  const keys = keyGeminiSiap();
  if (!keys.length) return null;
  const sys = messages.find(m => m.role === 'system')?.content || '';
  /* satu pesan bisa berisi teks + GAMBAR. Gemini memakai `parts`, jadi isi
     berbentuk daftar (format OpenAI: {type:'image_url'}) diterjemahkan ke
     inline_data(base64) di sini — tanpa ini foto dari WhatsApp tidak pernah
     terbaca oleh model. */
  const contents = messages.filter(m => m.role !== 'system').map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: kePartsGemini(m.content)
  }));
  /* ============ PINDAH MODEL SAAT KUOTA HABIS ============
   * Kuota Gemini dihitung PER MODEL per project (dibaca dari pesan 429):
   *   gemini-3.1-flash-lite : 15 permintaan/MENIT/project
   *   gemini-3-flash        : 20 permintaan/HARI/project
   * Jadi kalau satu model habis, model LAIN masih punya kuota sendiri.
   * ====================================================== */
  /* BATAS PERCOBAAN: dulu 7 kunci x 3 model = 21 percobaan, dan model pro
     yang memang 429 di semua kunci membuat satu balasan bisa menggantung
     >180 detik. Sekarang: maksimal 8 percobaan, dan model yang gagal 429 di
     3 kunci berbeda dianggap tidak tersedia (dilewati 30 menit). */
  let percobaan = 0;
  const MAKS_PERCOBAAN = 5;
  const gagal429 = new Map();   // model -> jumlah kunci yang 429
  const gagalTimeout = new Map();
  const mulaiGemini = Date.now();
  const BATAS_WAKTU_GEMINI = 12000;   // total; lewat ini jangan tahan balasan lagi
  for (const model of await daftarModelGemini(keys)) {
    if (percobaan >= MAKS_PERCOBAAN) break;
    if ((istirahatModel.get('MODEL|' + model) || 0) > Date.now()) continue;
    if (Date.now() - mulaiGemini > BATAS_WAKTU_GEMINI) break;
    for (const key of keys) {
      if (percobaan >= MAKS_PERCOBAAN) break;
      // kombinasi key+model ini baru saja kena kuota -> langsung lewati
      if ((istirahatModel.get(key + '|' + model) || 0) > Date.now()) continue;
      percobaan++;
      try {
        const r = await fetchJSON(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
            contents,
            generationConfig: {
              maxOutputTokens: Math.max(maxTokens, 1024),
              temperature: suhuUntuk(messages),
              /* BUG YANG DIPERBAIKI: thinkingConfig TIDAK didukung model 'lite'.
                 Diuji: gemini-flash-lite-latest -> HTTP 400 "Request contains an
                 invalid argument". Sekarang hanya dikirim untuk model non-lite.
                 (Model 'thinking' tetap diberi budget 0 supaya tidak menggantung.) */
              ...(/lite/i.test(model) ? {} : { thinkingConfig: { thinkingBudget: 0 } })
            }
          })
        }, 15000
        );
        const out = r.json?.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
        if (r.ok && out.trim()) {
          console.log(`[AI] gemini ok: ${model} (key ke-${(cfg.ai.geminiKeys || []).indexOf(key) + 1})`);
          return out.trim();
        }
        if (r.status === 429) {
          /* kuota habis untuk MODEL ini -> catat per (key+model), lalu pindah
             key. Model lain di key yang sama belum tentu habis (kuota per
             model), jadi key tidak dimatikan total. */
          istirahatModel.set(key + '|' + model, Date.now() + 60000);
          kena429Model.add(key + '|' + model);
          const n = (gagal429.get(model) || 0) + 1;
          gagal429.set(model, n);
          if (n >= 3) {   // 429 di 3 kunci berbeda = model ini memang tidak tersedia untuk kita
            istirahatModel.set('MODEL|' + model, Date.now() + 30 * 60000);
            console.log(`[AI] gemini ${model} dilewati 30 menit (429 di ${n} kunci)`);
            break;
          }
          console.log(`[AI] gemini ${model} 429 di key ke-${(cfg.ai.geminiKeys || []).indexOf(key) + 1} — pindah key/model`);
        } else if (r.status === 404) {
          break; // model tidak ada, tidak perlu coba key lain
        } else if (r.status === 400 || r.status === 401 || r.status === 403) {
          /* key salah/tidak valid -> istirahatkan lama supaya tidak dicoba terus */
          istirahatKey.set(key, Date.now() + 24 * 3600 * 1000);
          console.log(`[AI] gemini key ke-${(cfg.ai.geminiKeys || []).indexOf(key) + 1} DITOLAK (HTTP ${r.status}) — dimatikan 24 jam, pindah key`);
        }
      } catch (e) {
        console.log(`[AI] gemini ${model} error: ${e.message.slice(0, 60)}`);
        /* model yang timeout 2 kali (mis. lambat/geblok di jaringan server)
           langsung dilewati supaya tidak menghabiskan seluruh jatah waktu */
        const nt = (gagalTimeout.get(model) || 0) + 1;
        gagalTimeout.set(model, nt);
        if (nt >= 2) {
          istirahatModel.set('MODEL|' + model, Date.now() + 10 * 60000);
          console.log(`[AI] gemini ${model} dilewati 10 menit (timeout ${nt}x)`);
          break;
        }
      }
    }
  }
  return null;
}

/**
 * Chat AI dengan fallback antar provider.
 * @param {string} prompt
 * @param {{system?:string, history?:Array<{role,content}>, maxTokens?:number}} opts
 */
/* ====== DATA LIVE: Wikipedia (gratis, tanpa key) ====== */
/* =====================================================================
 * DETEKSI PERTANYAAN FAKTUAL — DIPERKETAT
 *
 * Pola lama terlalu longgar: kata "siapa", "sekarang", "harga", "kapan"
 * MEMICU Wikipedia untuk pertanyaan apa pun. Akibatnya:
 *   "siapa aku?"            -> Wikipedia mengembalikan artikel acak
 *   "sekarang jam berapa"   -> artikel "Sekarang" masuk sebagai DATA LIVE
 *   "kapan aku bisa move on"-> artikel tokoh bernama "Kapan"
 * lalu prompt memerintahkan AI WAJIB memakai data itu -> jawaban absurd.
 *
 * Sekarang: hanya entitas/istilah yang wajar punya artikel ensiklopedia.
 * Pertanyaan tentang diri user, waktu, perasaan, dan opini TIDAK memicu.
 * ===================================================================== */
const POLA_FAKTUAL = new RegExp(
  [
    // jabatan & politik
    'presiden', 'wakil presiden', 'perdana menteri', 'gubernur', 'wali ?kota', 'bupati',
    'menteri', 'kabinet', 'dpr\b', 'mpr\b', 'pemilu', 'pilpres', 'pilkada', 'partai politik',
    // organisasi & tokoh terkenal (bukan "siapa aku")
    '(siapa|siapakah) (itu |tokoh |pendiri |penemu |pencipta |penggagas |bapak )',
    '(tokoh|pendiri|penemu|pencipta|penggagas) ',
    // geografi & sejarah (wajar ada di ensiklopedia)
    'ibu ?kota', 'ibukota', 'negara ', 'provinsi', 'sejarah ', 'berdiri tahun', 'didirikan',
    'perang ', 'kerajaan ', 'dinasti ', 'revolusi ',
    // sains & definisi istilah
    'apa itu (fotosintesis|gravitasi|relativitas|evolusi|vulkan|mitosis|quantum|entropi)',
    'teori ', 'hukum (newton|ohm|termodinamika)',
    // peristiwa besar
    'gempa (bumi )?(di|tahun)', 'bencana ', 'tsunami ', 'gunung meletus',
    // ekonomi (yang datanya bisa berubah)
    'kurs (dolar|rupiah)', 'suku bunga', 'inflasi', 'harga emas', 'harga bitcoin'
  ].join('|'), 'i');

/* Jangan pernah mencari Wikipedia untuk hal-hal ini, walau ada kata pemicu. */
const POLA_BUKAN_FAKTUAL = /\b(aku|saya|gue|gw|kamu|km|kita|diriku|dirimu|perasaanku|hatiku|jodohku|move on|sedih|senang|galau|bosan)\b|jam berapa|hari apa|pukul berapa|tanggal berapa|menurutmu|saran|rekomendasi|buatkan|tulis|pantun|puisi|cerita|canda|lelucon|resep|cara (buat|bikin|masak)/i;

/* =====================================================================
 * WIKIPEDIA — DIPERBAIKI
 *
 * BUG ASLI: User-Agent "EyanversBot/1.0" DITOLAK Wikimedia (HTTP 429
 * "You are making too many requests"). Akibatnya wikiSearch SELALU
 * mengembalikan [] dan wikiCari selalu null -> AI tidak pernah mendapat
 * data live, lalu menjawab dari ingatan yang ketinggalan = jawaban absurd.
 *
 * Perbaikan:
 *   1. User-Agent sesuai kebijakan Wikimedia (identitas + kontak).
 *   2. Cache 10 menit: pertanyaan sama tidak memanggil API berulang.
 *   3. Backoff: saat 429, berhenti memanggil selama 5 menit (tidak spam).
 *   4. Bahasa: coba 'id' lalu 'en' bila kosong.
 * ===================================================================== */
const UA_WIKI = 'EyanversBot/2.0 (https://github.com/eyaneyan717-png/eyanvers-bot; bot WhatsApp) node-fetch';
const cacheWiki = new Map();          // kueri -> { waktu, hasil }
const CACHE_TTL = 10 * 60 * 1000;     // 10 menit
let wikiDiblokirSampai = 0;           // backoff saat 429

function dariCache(kunci) {
  const c = cacheWiki.get(kunci);
  if (c && Date.now() - c.waktu < CACHE_TTL) return c.hasil;
  return undefined;
}
function keCache(kunci, hasil) {
  cacheWiki.set(kunci, { waktu: Date.now(), hasil });
  if (cacheWiki.size > 300) {                 // batasi memori
    const pertama = cacheWiki.keys().next().value;
    cacheWiki.delete(pertama);
  }
}

async function wikiCari(judul, bahasa = 'id') {
  const kunci = 'cari:' + bahasa + ':' + judul;
  const c = dariCache(kunci);
  if (c !== undefined) return c;
  if (Date.now() < wikiDiblokirSampai) return null;
  try {
    const url = `https://${bahasa}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(judul.replace(/ /g, '_'))}`;
    const r = await fetch(url, { headers: { 'User-Agent': UA_WIKI, 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (r.status === 429) { wikiDiblokirSampai = Date.now() + 5 * 60 * 1000; keCache(kunci, null); return null; }
    if (!r.ok) { keCache(kunci, null); return null; }
    const j = await r.json();
    const hasil = j.extract ? { judul: j.title, ringkas: j.extract.slice(0, 800), url: j.content_urls?.desktop?.page } : null;
    keCache(kunci, hasil);
    return hasil;
  } catch (_) { keCache(kunci, null); return null; }
}

async function wikiSearch(q, bahasa = 'id') {
  const kunci = 'cari2:' + bahasa + ':' + q;
  const c = dariCache(kunci);
  if (c !== undefined) return c;
  if (Date.now() < wikiDiblokirSampai) return [];
  try {
    const url = `https://${bahasa}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=3&origin=*`;
    const r = await fetch(url, { headers: { 'User-Agent': UA_WIKI, 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (r.status === 429) { wikiDiblokirSampai = Date.now() + 5 * 60 * 1000; keCache(kunci, []); return []; }
    if (!r.ok) { keCache(kunci, []); return []; }
    const j = await r.json();
    const hasil = (j.query?.search || []).map(x => x.title);
    keCache(kunci, hasil);
    return hasil;
  } catch (_) { keCache(kunci, []); return []; }
}

/** Ambil konteks live untuk pertanyaan faktual (presiden, pejabat, dll) */
async function konteksFaktual(prompt) {
  if (!POLA_FAKTUAL.test(prompt)) return null;
  if (POLA_BUKAN_FAKTUAL.test(prompt)) return null;   // pertanyaan pribadi/opini/kreatif

  // kata bermakna dari pertanyaan (buang kata tanya & kata sambung)
  const SEPELE = new Set(['siapa','siapakah','apa','itu','yang','adalah','ialah','sekarang','terbaru',
    'tahun','ini','berapa','kapan','dimana','di','mana','dari','ke','dan','atau','untuk','dengan',
    'tentang','tolong','jelaskan','sebutkan','cari','carikan','info','informasi','dong','ya','kah',
    'adalah','merupakan','bisa','boleh','apakah','bagaimana','kenapa','mengapa']);
  const kata = String(prompt).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/)
    .filter(w => w.length >= 4 && !SEPELE.has(w));

  /* FIX: kata tanya membuat pencarian Wikipedia KOSONG
     ("siapa presiden indonesia" -> [] padahal "presiden indonesia" -> ada).
     Buang kata tanya dulu, dan coba beberapa variasi kueri. */
  const bersihkan = (q) => String(q)
    .replace(/^(siapa|siapakah|apa|apakah|bagaimana|jelaskan|sebutkan|carikan|tolong|cari|info)\s+/i, '')
    .replace(/\b(itu|adalah|dong|ya|kah|sih|deh)\b/gi, ' ')
    .replace(/[?!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const kueri = [bersihkan(prompt), kata.slice(0, 3).join(' ')].filter((q, i, a) => q && a.indexOf(q) === i);
  let kandidat = [];
  for (const k of kueri) {
    for (const bhs of ['id', 'en']) {
      kandidat = await wikiSearch(k, bhs);
      if (kandidat.length) break;
    }
    if (kandidat.length) break;
  }
  if (!kandidat.length) return null;

  for (const judul of kandidat.slice(0, 3)) {
    const w = await wikiCari(judul);
    if (!w) continue;
    /* VALIDASI RELEVANSI yang LONGAR-TAPI-CUKUP:
       Jangan mensyaratkan kata kunci ada di JUDUL (artikel "Tokyo" itu sah
       untuk "ibu kota jepang"), tapi pastikan ringkasannya benar-benar
       membahas topiknya: minimal SATU kata kunci muncul, ATAU judulnya
       sendiri sudah mirip dengan kueri. */
    const ringkasKecil = (String(w.judul) + ' ' + String(w.ringkas)).toLowerCase();
    const kena = kata.filter(x => ringkasKecil.includes(x)).length;
    const judulMirip = kata.some(x => String(w.judul).toLowerCase().includes(x));
    if (kata.length === 0 || kena >= 1 || judulMirip) return w;
  }
  return null;
}

async function chatAI(prompt, opts = {}) {
  const messages = [];
  let sys = opts.system || SYSTEM_DEFAULT;
  // WAJIB: tanggal live & aturan aktualitas SELALU ditempel, termasuk saat command
  // memakai system custom (16+ command). Tanpa ini AI bilang "data saya 2023/2024".
  if (!sys.includes('Hari ini adalah')) {
    sys = `[KONTEKS WAKTU] ${konteksWaktu()}\n` +
      `Jangan pernah bilang datamu berhenti di tahun tertentu. Bila ditanya tanggal/waktu, jawab sesuai konteks di atas.\n\n` + sys;
  }
  // otomatis tempel data live untuk pertanyaan faktual
  if (opts.faktual !== false) {
    /* =================================================================
     * PENCARIAN WEB (BARU) — "kenapa AI tidak bisa search informasi".
     *
     * Dulu: cuma Wikidata (presiden) + Wikipedia bila POLA_FAKTUAL cocok.
     * Pertanyaan "berita hari ini", "harga emas", "skor bola", "juara ..."
     * tidak pernah memicu pencarian apa pun -> AI menjawab dari ingatan.
     * Sekarang: bila pertanyaan menandakan info TERBARU (lib/cari-web.js
     * butuhCari), AI diberi hasil pencarian nyata dari Google News RSS +
     * Bing News RSS + Brave + Wikipedia, lengkap dengan sumber & tanggal.
     * Dijalankan PARALEL dengan fallback Wikidata/Wikipedia lama.
     * ================================================================= */
    let cariWeb = null;
    try {
      const { konteksCariWeb } = require('./cari-web');
      cariWeb = await Promise.race([
        konteksCariWeb(prompt),
        new Promise(res => setTimeout(() => res(null), 9000))   // jangan tahan AI > 9 dtk
      ]);
    } catch (_) {}
    if (cariWeb && cariWeb.teks) {
      sys += `\n\n[HASIL PENCARIAN WEB — "${cariWeb.query || prompt.slice(0, 80)}"] (${cariWeb.jumlah} hasil, dicari ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB):\n${cariWeb.teks}\n` +
        `${cariWeb.aturan || 'Pakai hasil ini bila relevan; sebut sumber/tanggalnya.'}`;
    }
    // 1) Wikidata: presiden/kepala negara petahana (paling akurat & live).
    //    Tetap dijalankan walau pencarian web ada — polanya sempit (pejabat).
    let live = null;
    try {
      const { faktaUntukPrompt } = require('./fakta-live');
      live = await faktaUntukPrompt(prompt);
    } catch (_) {}
    if (live) {
      sys += `\n\n[DATA LIVE — ${live.sumber}]: ${live.teks}\n` +
        `DATA LIVE ini MENANG atas hasil pencarian web maupun ingatanmu untuk urusan nama pejabat & tanggal mulai menjabat. ` +
        `Jangan mengarang tanggal pelantikan dari berita; pakai tanggal di DATA LIVE.\n` +
        `Pakai data ini HANYA jika relevan dengan pertanyaan. Bila tidak nyambung, abaikan dan jawab normal.`;
    } else if (!(cariWeb && cariWeb.teks)) {
      // 2) fallback: ringkasan Wikipedia untuk topik umum (hanya bila tidak ada hasil web)
      const w = await konteksFaktual(prompt);
      if (w) {
        sys += `\n\n[DATA LIVE dari Wikipedia — "${w.judul}"]:\n${w.ringkas}\n` +
          `Pakai hanya bila relevan. Jika tidak menjawab pertanyaan, ABAIKAN dan jawab normal tanpa menyebut sumber.`;
      }
    }
  }
  messages.push({ role: 'system', content: sys });
  if (Array.isArray(opts.history)) messages.push(...opts.history.slice(-12));
  messages.push({ role: 'user', content: prompt });

  // ===== KHUSUS OWNER: jawaban tanpa titik & tanda seru (ref: permintaan owner) =====
  const bersihkan = (t) => {
    if (!opts.tanpaSimbol) return t;
    try { return require('./ai-owner').tanpaSimbol(t); } catch (_) { return t; }
  };
  const errors = [];
  /* ================= URUTAN RANTAI AI =================
   * Disusun dari HASIL UKUR, bukan dugaan (uji 5 soal: kalender, hitung,
   * fakta, logika, bahasa Indonesia):
   *
   *   Gemini 3.1 Flash Lite : 5/5 BENAR, 746 ms, kuota 250.000 token/MENIT
   *   Groq Qwen 3.8 27B     : 6/6 BENAR, 635 ms, kuota HANYA 8.000 token/menit
   *   Gemini 3 Flash        : 5/5 BENAR, 1537 ms
   *
   * Kuota Groq yang 8.000 token/menit itulah penyebab balasan KOSONG (429)
   * yang dikeluhkan. Gemini punya kuota 31x lebih besar DAN sama akuratnya.
   * Jadi GEMINI DIPAKAI LEBIH DULU, Groq jadi cadangan cepat.
   * ==================================================== */
  /* ARENA ditaruh paling depan: model paling kuat; kalau saldo/kunci
     bermasalah, arenaChat() langsung null (dimatikan sementara) sehingga
     tidak memperlambat provider berikutnya. */
  /* BATAS TOTAL RANTAI: dulu tanpa batas, sehingga satu pertanyaan bisa
     ditahan 40-60 detik kalau beberapa provider lambat/timeout berturut-turut.
     Sekarang setelah 30 detik kita berhenti mencoba provider lambat dan
     langsung ke percobaan terakhir. */
  const mulaiRantai = Date.now();
  const BATAS_RANTAI = 15000;
  for (const fn of [hermesChat, arenaChat, geminiChat, groqChat, openRouterChat, mistralChat, pollinationsChat, kiloChat]) {
    if (Date.now() - mulaiRantai > BATAS_RANTAI) {
      console.log('[AI] batas waktu rantai 15 dtk tercapai — lanjut percobaan terakhir');
      break;
    }
    try {
      const out = await fn(messages, opts.maxTokens || 1024);
      if (out) return bersihkan(out);
    } catch (e) { errors.push(e.message); }
  }
  console.error('[AI] semua provider gagal:', errors.join(' | ').slice(0, 300));
  // WAJIB: AI harus selalu berusaha menjawab — jangan pernah menyerah tanpa jawaban
  const cobaTerakhir = await (async () => {
    for (const fn of [hermesChat, arenaChat, groqChat, pollinationsChat, kiloChat, openRouterChat]) {
      try {
        const out = await fn(messages, opts.maxTokens || 600);
        if (out) return out;
      } catch (_) {}
    }
    return null;
  })();
  if (cobaTerakhir) return bersihkan(cobaTerakhir);
  return bersihkan('Maaf ya, aku sedang sangat sibuk — semua model AI menolak sebentar.\n\n' +
    'Coba lagi 10-30 detik lagi. Kalau terus begini, owner perlu cek kuota API.\n' +
    'Sementara itu kamu masih bisa pakai .wiki <topik> untuk fakta terbaru.');
}

/** Roleplay karakter anime */
async function roleplay(character, prompt, history = []) {
  const sys = `${RP_BASE}\nKarakter yang kamu perankan: ${character}. ` +
    `Panggil lawan bicara dengan natural. Jawab maksimal 120 kata.`;
  return chatAI(prompt, { system: sys, history, maxTokens: 512 });
}

/* ====== STT: Whisper via Groq (voice chat) ====== */
async function sttTranskripsi(audioBuffer, bahasa = 'id') {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY tidak ada');
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: 'audio/ogg' }), 'vn.ogg');
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', bahasa);
  form.append('response_format', 'json');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key },
    body: form,
    signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error('STT gagal: HTTP ' + r.status + ' ' + (j?.error?.message || ''));
  return (j?.text || '').trim();
}

/* Pecah teks jadi potongan <=190 karakter TANPA memotong kata/kalimat */
function pecahTeksTts(teks, maks = 190) {
  const bersih = String(teks || '')
    .replace(/[*_~`]/g, '')          // buang markdown WA
    .replace(/https?:\/\/\S+/g, 'tautan') // URL bikin TTS aneh
    .replace(/\s+/g, ' ')
    .trim();
  if (!bersih) return [];
  const kalimat = bersih.match(/[^.!?]+[.!?]?/g) || [bersih];
  const potong = [];
  let cur = '';
  for (let k of kalimat) {
    k = k.trim();
    if (!k) continue;
    while (k.length > maks) {           // kalimat super panjang -> potong per kata
      let i = k.lastIndexOf(' ', maks);
      if (i < 60) i = maks;
      potong.push(k.slice(0, i).trim());
      k = k.slice(i).trim();
    }
    if ((cur + ' ' + k).trim().length <= maks) cur = (cur + ' ' + k).trim();
    else { if (cur) potong.push(cur); cur = k; }
  }
  if (cur) potong.push(cur);
  return potong;
}

/* satu potongan -> mp3 buffer */
async function ttsPotong(teks, lang) {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(teks)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('TTS gagal: HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

/** TTS via Google Translate (gratis, tanpa key).
 *  Teks panjang dibaca UTUH: dipecah per kalimat, tiap potongan
 *  disintesis lalu digabung. (Dulu hanya 200 char pertama.) */
async function tts(text, lang = 'id') {
  const potongan = pecahTeksTts(text);
  if (!potongan.length) throw new Error('Teks kosong');
  if (potongan.length === 1) return ttsPotong(potongan[0], lang);
  const bagian = [];
  for (const p of potongan) {
    try { bagian.push(await ttsPotong(p, lang)); }
    catch (_) { if (!bagian.length) throw _; }  // kalau satu gagal, lanjut sisanya
    await new Promise(r => setTimeout(r, 120)); // sopan ke server
  }
  if (!bagian.length) throw new Error('TTS gagal semua');
  return Buffer.concat(bagian);
}

/* Translate otomatis — BERANTAI & DIVERIFIKASI
 *
 * BUG YANG DIPERBAIKI (dua lapis):
 * 1) Dulu HANYA memakai Google endpoint `client=gtx`. Diuji 3x berturut-turut:
 *    SELALU HTTP 429 (bukan sesekali) -> .translate MATI TOTAL.
 *    Endpoint lain diuji: libretranslate 400 (butuh key), lingva 403
 *    (Cloudflare), simplytranslate 200 tapi translated_text KOSONG.
 * 2) MyMemory ternyata HIDUP tetapi TIDAK BISA DIPERCAYA: "good morning
 *    everyone" -> cerita panti asuhan (padahal match=0.98), dan source=auto
 *    ditolak. Jadi ia TIDAK boleh jadi pilihan utama.
 *
 * Solusi: AI bot sendiri (Groq/Gemini/OpenRouter) sudah hidup dan menerjemahkan
 * dengan benar dalam ~400 ms. Itu dijadikan jalur utama; API terjemahan hanya
 * cadangan. Hasil MyMemory diperiksa kewajarannya sebelum dipakai.
 */
const BAHASA = { id: 'Indonesia', en: 'Inggris', ja: 'Jepang', ko: 'Korea', ar: 'Arab',
  zh: 'Mandarin', es: 'Spanyol', fr: 'Prancis', de: 'Jerman', ru: 'Rusia',
  ms: 'Melayu', th: 'Thailand', vi: 'Vietnam', hi: 'Hindi', tr: 'Turki', pt: 'Portugis' };

async function translate(text, to = 'id', from = 'auto') {
  const sumber = String(text || '').slice(0, 2500);
  if (!sumber.trim()) throw new Error('Teks kosong');
  const galat = [];

  /* ---- 1) AI (paling akurat, terbukti benar) ---- */
  try {
    const nama = BAHASA[to] || to;
    const hasil = await chatAI(
      `Terjemahkan teks berikut ke bahasa ${nama}. ` +
      `Balas HANYA hasil terjemahannya, tanpa penjelasan, tanpa tanda kutip:\n\n${sumber}`,
      { maxTokens: Math.min(1200, Math.max(200, sumber.length)) }
    );
    const bersih = String(hasil || '').trim().replace(/^["'`]|["'`]$/g, '');
    if (bersih && bersih.length > 1) return bersih;
    galat.push('ai:kosong');
  } catch (e) { galat.push('ai:' + e.message.slice(0, 18)); }

  /* ---- 2) Google gtx (mungkin hidup lagi) ---- */
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(sumber)}`;
    const r = await fetchJSON(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, 12000);
    if (r.ok && r.json?.[0]) return r.json[0].map(x => x[0]).join('');
    galat.push('google:' + r.status);
  } catch (e) { galat.push('google:' + e.message.slice(0, 18)); }

  /* ---- 3) MyMemory (cadangan terakhir, hasilnya diperiksa) ---- */
  try {
    const asal = (from === 'auto' || !from) ? 'en' : from;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(sumber.slice(0, 480))}&langpair=${asal}|${to}`;
    const r = await fetchJSON(url, {}, 12000);
    const hasil = String(r.json?.responseData?.translatedText || '').trim();
    const rusak = !hasil || /INVALID|QUERY LENGTH|SELECT TWO DISTINCT/i.test(hasil);
    // MyMemory kadang mengembalikan paragraf ngawur; buang bila jauh lebih panjang
    const ngawur = hasil.length > sumber.length * 3 + 60;
    if (r.ok && !rusak && !ngawur) return hasil;
    galat.push('mymemory:ngawur');
  } catch (e) { galat.push('mymemory:' + e.message.slice(0, 18)); }

  throw new Error('Semua layanan terjemahan gagal (' + galat.join(', ') + ')');
}


/* ============================ NVIDIA NIM ============================
 * Gratis dengan kunci NVIDIA_API_KEY (build.nvidia.com), endpoint
 * OpenAI-compatible. Dipakai oleh lib/kolektif.js sebagai anggota kolektif.
 * Sengaja TIDAK dimasukkan ke rantai chatAI utama supaya perilaku lama tidak
 * berubah tanpa sepengetahuan pemilik bot.                              */
async function nvidiaChat(messages, maxTokens = 1024) {
  const kunci = process.env.NVIDIA_API_KEY;
  if (!kunci) return null;
  /* model lama 'meta/llama-3.1-70b-instruct' SUDAH TIDAK ADA di katalog NVIDIA
     (diperiksa 2026-12-31: GET /v1/models hanya 33 id, tidak ada llama-3.1-70b;
     memanggilnya membalas 410 "end of life"). Bawaan dipindah ke model yang
     benar-benar terdaftar. */
  const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';  /* terdaftar di katalog 2026-12-31 */
  try {
    const r = await fetchJSON('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kunci}` },
      body: JSON.stringify({ model, messages, temperature: suhuUntuk(messages), max_tokens: maxTokens }),
    }, 45000);
    const out = r.json?.choices?.[0]?.message?.content?.trim();
    return (r.ok && out) ? out : null;
  } catch (_) { return null; }
}

/* ============================== OLLAMA ==============================
 * Model lokal (gratis total, tanpa kuota) — hanya kalau server Ollama
 * dijalankan sendiri. Aktif bila OLLAMA_URL diisi, mis.
 *   OLLAMA_URL=http://127.0.0.1:11434  OLLAMA_MODEL=llama3.1
 * Tanpa OLLAMA_URL, penyedia ini dianggap tidak tersedia.              */
async function ollamaChat(messages, maxTokens = 1024) {
  const dasar = process.env.OLLAMA_URL;
  if (!dasar) return null;
  const model = process.env.OLLAMA_MODEL || 'llama3.1';
  try {
    const r = await fetchJSON(`${dasar.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: suhuUntuk(messages), max_tokens: maxTokens, stream: false }),
    }, 120000);
    const out = r.json?.choices?.[0]?.message?.content?.trim();
    return (r.ok && out) ? out : null;
  } catch (_) { return null; }
}


/* ==================== PENYEDIA OPENAI-KOMPATIBEL ====================
 * Semua layanan "alternatif" di hermes-pack/ALTERNATIF.md yang API-nya
 * kompatibel OpenAI cukup ditangani satu pembuat fungsi. Tidak perlu
 * menunggu plugin resmi Hermes.
 *
 * `kirim` bisa diganti saat uji, jadi bentuk permintaan (URL, header, model)
 * bisa diperiksa tanpa memanggil internet.                            */
function openaiKompatibel({ nama, url, keyEnv, modelEnv, modelDefault, batasMs = 45000, kirim }) {
  const kirimAsli = kirim || fetchJSON;
  return async function (messages, maxTokens = 1024) {
    const kunci = process.env[keyEnv];
    if (!kunci) return null;
    const model = process.env[modelEnv] || modelDefault;
    const r = await kirimAsli(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kunci}` },
      body: JSON.stringify({ model, messages, temperature: suhuUntuk(messages), max_tokens: maxTokens }),
    }, batasMs);
    const out = r.json?.choices?.[0]?.message?.content?.trim();
    if (r.ok && out) return out;
    if (r.status === 429) console.log(`[AI] ${nama} kena kuota (429)`);
    return null;
  };
}

const cerebrasChat = openaiKompatibel({ nama: 'cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', keyEnv: 'CEREBRAS_API_KEY', modelEnv: 'CEREBRAS_MODEL', modelDefault: 'llama-3.3-70b' });
const togetherChat = openaiKompatibel({ nama: 'together', url: 'https://api.together.xyz/v1/chat/completions', keyEnv: 'TOGETHER_API_KEY', modelEnv: 'TOGETHER_MODEL', modelDefault: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' });
const deepseekChat = openaiKompatibel({ nama: 'deepseek', url: 'https://api.deepseek.com/v1/chat/completions', keyEnv: 'DEEPSEEK_API_KEY', modelEnv: 'DEEPSEEK_MODEL', modelDefault: 'deepseek-chat' });
/* Penyedia gratis yang endpoint-nya sudah diperiksa hidup 2026-12-31:
   Z.ai (401 tanpa kunci = endpoint ada), Requesty (401), NVIDIA NIM
   (/v1/models membalas 33 id). Model bawaan dipilih dari daftar resmi mereka. */
const zaiChat = openaiKompatibel({ nama: 'zai', url: alamat('zai', '/chat/completions'), keyEnv: PENYEDIA.cari('zai').keyEnv, modelEnv: 'ZAI_MODEL', modelDefault: modelDari('zai', 'model') });
const requestyChat = openaiKompatibel({ nama: 'requesty', url: alamat('requesty', '/chat/completions'), keyEnv: PENYEDIA.cari('requesty').keyEnv, modelEnv: 'REQUESTY_MODEL', modelDefault: modelDari('requesty', 'model') });

/* Azure Foundry / Azure OpenAI — dari kredit edu $100.
 * Butuh endpoint + nama deployment, bukan nama model. */
async function azureChat(messages, maxTokens = 1024) {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const kunci = process.env.AZURE_OPENAI_KEY;
  const dep = process.env.AZURE_OPENAI_DEPLOYMENT;
  if (!endpoint || !kunci || !dep) return null;
  const versi = process.env.AZURE_OPENAI_API_VERSION || '2024-10-21';
  const url = `${endpoint.replace(/\/$/, '')}/openai/deployments/${dep}/chat/completions?api-version=${versi}`;
  try {
    const r = await fetchJSON(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': kunci },
      body: JSON.stringify({ messages, temperature: suhuUntuk(messages), max_tokens: maxTokens }),
    }, 45000);
    const out = r.json?.choices?.[0]?.message?.content?.trim();
    return (r.ok && out) ? out : null;
  } catch (_) { return null; }
}

/* Cloudflare Workers AI — punya endpoint kompatibel OpenAI. */
async function cloudflareChat(messages, maxTokens = 1024) {
  const akun = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!akun || !token) return null;
  const model = process.env.CLOUDFLARE_MODEL || '@cf/meta/llama-3.1-8b-instruct';
  try {
    const r = await fetchJSON(`https://api.cloudflare.com/client/v4/accounts/${akun}/ai/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ model, messages, temperature: suhuUntuk(messages), max_tokens: maxTokens }),
    }, 45000);
    const out = r.json?.choices?.[0]?.message?.content?.trim() || r.json?.result?.response;
    return (r.ok && out) ? String(out).trim() : null;
  } catch (_) { return null; }
}

/** Ringkas teks panjang */
async function summarize(text) {
  return chatAI(`Ringkas teks berikut jadi 3-5 poin penting dalam bahasa Indonesia:\n\n${text.slice(0, 6000)}`, { maxTokens: 400 });
}

/* ------------------------------- GAMBAR ----------------------------------
 * Membaca foto yang dikirim pengguna.
 *
 * Penting: penyedia teks biasa TIDAK bisa membuka gambar. Diuji langsung di
 * penyedia sungguhan:
 *   - groq hanya punya model teks (qwen3.8, gpt-oss). Saat dikirimi gambar,
 *     modelnya tetap membalas "latar hitam tulisan putih" untuk gambar merah —
 *     artinya gambar TIDAK dibaca, jawabannya karangan. Jadi groq tidak dipakai.
 *   - openrouter: hanya model yang `input_modalities` memuat "image" yang layak;
 *     yang gratis sering HTTP 429/503 (kuota bersama habis).
 *   - gemini: model flash bisa gambar, tapi bisa 503 "high demand" / menggantung.
 *
 * Maka: rantai penyedia + batas waktu pendek per percobaan, dan ALASAN kegagalan
 * disimpan (statusVisi) supaya bot bisa jujur "pembaca gambar sedang tidak
 * tersedia" — bukan pura-pura melihat lalu mengarang.
 * ----------------------------------------------------------------------- */
const VISI_BAWAAN = ['google/gemma-4-26b-a4b-it:free', 'nvidia/nemotron-3.5-super-vl:free'];
let visiTerakhir = { alasan: [], at: 0, berhasil: '' };

function statusVisi() { return { ...visiTerakhir, alasan: visiTerakhir.alasan.slice() }; }

/* gambar boleh satu objek { data, mime } ATAU daftar (frame video). */
function normalisasiGambar(gambar) {
  const daftar = Array.isArray(gambar) ? gambar : (gambar ? [gambar] : []);
  return daftar.filter((g) => g && g.data).slice(0, 6);
}

/* dokumen (PDF) dikirim utuh — Gemini membacanya sebagai dokumen, bukan gambar */
function normalisasiDokumen(dokumen) {
  const daftar = Array.isArray(dokumen) ? dokumen : (dokumen ? [dokumen] : []);
  return daftar.filter((d) => d && d.data).slice(0, 2);
}

function pesanVisi(prompt, gambar, dokumen = null) {
  const daftar = normalisasiGambar(gambar);
  const berkas = normalisasiDokumen(dokumen);
  return [
    { role: 'user', content: [
      { type: 'text', text: String(prompt || 'Jelaskan isi lampiran ini.') },
      ...daftar.map((g) => ({ type: 'image_url', image_url: { url: 'data:' + (g.mime || 'image/jpeg') + ';base64,' + g.data } })),
      ...berkas.map((d) => ({ type: 'file', file: { mime: d.mime || 'application/pdf', data: String(d.data) } })),
    ] },
  ];
}

async function visiGemini(messages, maksTokens, alasan) {
  const keys = keyGeminiSiap();
  if (!keys.length) { alasan.push('gemini: tanpa kunci'); return null; }
  /* Diukur di kunci sungguhan (2026-12): 'gemini-flash-latest' & 'gemini-pro-latest'
     membalas 429 (kuota), sedangkan 'gemini-flash-lite-latest' menjawab benar
     dalam ~2,6 dtk ("latar merah, tulisan putih" untuk gambar uji). Jadi lite
     dicoba lebih dulu, lalu naik ke flash kalau lite habis. */
  const daftarModel = String(process.env.AI_VISI_GEMINI || 'gemini-flash-lite-latest,gemini-flash-latest')
    .split(',').map(x => x.trim()).filter(Boolean);
  const sys = messages.find(m => m.role === 'system')?.content || '';
  for (const model of daftarModel) for (const key of keys.slice(0, 2)) {
    try {
      const r = await fetchJSON(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: sys ? { parts: [{ text: String(sys) }] } : undefined,
            contents: messages.filter(m => m.role !== 'system').map(m => ({ role: 'user', parts: kePartsGemini(m.content) })),
            generationConfig: { maxOutputTokens: Math.max(maksTokens, 400), temperature: 0.2 },
          }),
        }, 20000);
      const out = r.json?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join(' ').trim();
      if (r.ok && out) return out;
      /* Cuplikan pesan server: kode 400 saja tidak memberi tahu APA yang salah
         (dulu butuh dua kali deploy hanya untuk menemukan salah nama field). */
      let cuplik = '';
      try { cuplik = String((r.json && (r.json.error?.message || r.json.error)) || r.text || '').slice(0, 120); } catch (_) {}
      alasan.push(model.replace('gemini-', '') + ' ' + (r.status || 'gagal') + (cuplik ? ': ' + cuplik : ''));
      if (r.status === 429) { istirahatKey.set(key, Date.now() + 10 * 60 * 1000); break; }  /* kunci ini habis */
      if (r.status === 503) break;               /* model sedang sibuk: pindah model */
    } catch (e) {
      alasan.push(model.replace('gemini-', '') + ' ' + (e && e.name === 'AbortError' ? 'timeout' : 'error'));
    }
  }
  return null;
}

/* ============ PEMBACA GAMBAR OPENAI-KOMPATIBEL ============
 * Satu pembuat fungsi untuk semua penyedia yang memakai format
 * { messages: [{ role, content: [{type:'image_url'...}] }] }.
 * Dipakai NVIDIA NIM, Z.ai (GLM-V), dan Requesty.
 *
 * Patokan mengapa berlapis: kuota gratis tiap penyedia kecil dan habis tanpa
 * pemberitahuan (Gemini 429, OpenRouter 50 permintaan/hari). Dengan beberapa
 * kunci MILIK SENDIRI, foto tetap bisa dibaca walau satu penyedia habis. */
function visiOpenAIKompatibel({ nama, url, keyEnv, modelEnv, modelBawaan, butuh = [], keyDariEnv }) {
  return async function (messages, maksTokens, alasan) {
    for (const env of butuh) if (!process.env[env]) { alasan.push(nama + ': tanpa ' + env.toLowerCase()); return null; }
    const kunci = (keyDariEnv ? process.env[keyDariEnv] : process.env[keyEnv]) || '';
    if (!kunci) { alasan.push(nama + ': tanpa kunci'); return null; }
    const model = process.env[modelEnv] || modelBawaan;
    try {
      const r = await fetchJSON(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + kunci },
        body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: Math.max(maksTokens, 400) }),
      }, 30000);
      const out = r.json?.choices?.[0]?.message?.content;
      const teks = Array.isArray(out) ? out.map((x) => x.text || '').join(' ').trim() : String(out || '').trim();
      if (r.ok && teks) return teks;
      alasan.push(nama + ' ' + (r.status || 'gagal'));
      return null;
    } catch (e) {
      alasan.push(nama + ' ' + (e && e.name === 'AbortError' ? 'timeout' : 'error'));
      return null;
    }
  };
}

const visiNvidia = visiOpenAIKompatibel({
  nama: 'nvidia', keyEnv: PENYEDIA.cari('nvidia').keyEnv,
  url: alamat('nvidia', '/chat/completions'),
  modelEnv: 'NVIDIA_VISI_MODEL', modelBawaan: modelDari('nvidia', 'modelVisi'),
});

const visiZai = visiOpenAIKompatibel({
  nama: 'zai', keyEnv: PENYEDIA.cari('zai').keyEnv,
  url: alamat('zai', '/chat/completions'),
  modelEnv: 'ZAI_VISI_MODEL', modelBawaan: modelDari('zai', 'modelVisi'),
});

const visiRequesty = visiOpenAIKompatibel({
  nama: 'requesty', keyEnv: PENYEDIA.cari('requesty').keyEnv,
  url: alamat('requesty', '/chat/completions'),
  modelEnv: 'REQUESTY_VISI_MODEL', modelBawaan: modelDari('requesty', 'modelVisi'),
});

const visiCloudflare = (messages, maksTokens, alasan) => visiOpenAIKompatibel({
  nama: 'cloudflare', keyEnv: 'CLOUDFLARE_API_TOKEN',
  url: 'https://api.cloudflare.com/client/v4/accounts/' + (process.env.CLOUDFLARE_ACCOUNT_ID || '') + '/ai/v1/chat/completions',
  modelEnv: 'CLOUDFLARE_VISI_MODEL', modelBawaan: '@cf/meta/llama-4-scout-17b-16e-instruct',
})(messages, maksTokens, alasan);

async function visiOpenRouter(messages, maksTokens, alasan) {
  if (!cfg.ai.openrouter) { alasan.push('openrouter: tanpa kunci'); return null; }
  const daftar = String(process.env.AI_VISI_MODEL || VISI_BAWAAN.join(','))
    .split(',').map(x => x.trim()).filter(Boolean);
  for (const model of daftar) {
    try {
      const r = await fetchJSON('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', Authorization: `Bearer ${cfg.ai.openrouter}`,
          'HTTP-Referer': 'https://github.com/eyanvers-bot', 'X-Title': 'EYANVERS Bot',
        },
        body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: Math.max(maksTokens, 300) }),
      }, 20000);
      const out = r.json?.choices?.[0]?.message?.content?.trim();
      if (r.ok && out) { console.log('[AI] gambar dibaca oleh ' + model); return out; }
      alasan.push(model.split('/').pop() + ' ' + (r.status || 'gagal'));
      if (r.status === 429 || r.status === 503) break;   /* kuota gratis habis: jangan buang waktu */
    } catch (e) {
      alasan.push(model.split('/').pop() + ' ' + (e && e.name === 'AbortError' ? 'timeout' : 'error'));
    }
  }
  return null;
}

/**
 * lihatGambar({ gambar:{data,mime}, prompt, sistem, maksTokens, penyedia })
 * → { teks, penyedia } kalau ada yang berhasil, null kalau tidak ada
 *   (alasan tiap percobaan ada di statusVisi()).
 */
async function lihatGambar({ gambar, dokumen = null, prompt = '', sistem = '', maksTokens = 700, penyedia = null } = {}) {
  if (!normalisasiGambar(gambar).length && !normalisasiDokumen(dokumen).length) return null;
  const alasan = [];
  const messages = [
    ...(sistem ? [{ role: 'system', content: String(sistem) }] : []),
    ...pesanVisi(prompt, gambar, dokumen),
  ];
  /* Urutan = dari yang paling cepat & paling bagus ke cadangan.
     Semua hanya dipakai bila kuncinya ADA; yang tidak ada kuncinya hanya
     menyumbang satu baris alasan, tidak memperlambat. */
  const daftar = penyedia || {
    gemini: visiGemini, openrouter: visiOpenRouter, nvidia: visiNvidia,
    zai: visiZai, requesty: visiRequesty, cloudflare: visiCloudflare,
  };
  for (const [nama, fn] of Object.entries(daftar)) {
    if (typeof fn !== 'function') continue;
    try {
      const teks = await fn(messages, maksTokens, alasan);
      if (teks && String(teks).trim()) {
        visiTerakhir = { alasan, at: Date.now(), berhasil: nama };
        return { teks: String(teks).trim(), penyedia: nama };
      }
    } catch (e) {
      alasan.push(nama + ' error');
    }
  }
  visiTerakhir = { alasan, at: Date.now(), berhasil: '' };
  return null;
}

module.exports = {
  lihatGambar, statusVisi, kePartsGemini,
  visiRantai: () => ['gemini', 'openrouter', 'nvidia', 'zai', 'requesty', 'cloudflare'],
  /* peta penyedia untuk orkestrasi banyak model (lib/kolektif.js).
     Dipisah per penyedia supaya bisa dipanggil paralel lalu digabung. */
  penyedia: { groq: groqChat, gemini: geminiChat, openrouter: openRouterChat, mistral: mistralChat,
    pollinations: pollinationsChat, kilo: kiloChat, hermes: hermesChat, arena: arenaChat,
    nvidia: nvidiaChat, ollama: ollamaChat,
    cerebras: cerebrasChat, together: togetherChat, deepseek: deepseekChat,
    zai: zaiChat, requesty: requestyChat,
    azure: azureChat, cloudflare: cloudflareChat },
  openaiKompatibel,
  nvidiaChat, ollamaChat,
  hermesChat,
  statusHermes: () => hermes.status(),
  resetHermes: () => hermes.hidupkan(),
  cekHermes: () => hermes.sehat({ paksa: true }),
  modelHermes: () => hermes.daftarModel(),
  arenaChat,
  resetArena: () => { arenaMati.at = 0; arenaMati.alasan = ''; return true; },
  statusArena: () => ({ aktif: !!cfg.ai.arena, dimatikanSampai: arenaMati.at, alasan: arenaMati.alasan,
    url: cfg.ai.arenaUrl, model: cfg.ai.arenaModel }),
  konteksFaktual, POLA_FAKTUAL, POLA_BUKAN_FAKTUAL, chatAI, roleplay, tts, translate, summarize, wikiCari, wikiSearch, konteksWaktu, sttTranskripsi };
