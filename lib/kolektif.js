'use strict';
/* ============================================================================
 * KOLEKTIF — banyak AI menjawab satu pertanyaan, lalu digabung
 *
 * Kenapa: satu model gratis gampang kena batas (rate limit) atau salah. Dengan
 * mengirim pertanyaan ke BEBERAPA model sekaligus lalu memilih/menggabungkan
 * jawaban terbaik, kualitas naik dan bot tidak "mati" saat satu penyedia habis.
 *
 * Alur:
 *   1. daftarTersedia()  — pilih penyedia yang kuncinya ada (gratis diutamakan)
 *   2. tanyaParalel()    — kirim bersamaan, tiap penyedia punya batas waktu
 *   3. gabungkan()       — satu penengah (juri) memilih/menyatukan jawaban
 *
 * Semua bagian menerima fungsi sebagai parameter supaya bisa diuji TANPA
 * internet dan tanpa kunci API (lihat tools/uji-kolektif.js).
 * ========================================================================== */

/* ---- catatan hasil terakhir tiap penyedia (dipakai panel web agent) ----
   Disimpan di RAM: cukup untuk "model mana yang barusan berhasil/gagal",
   dan sengaja tidak ditulis ke disk supaya tidak ada jejak prompt pengguna. */
const CATATAN = new Map();

function catat(nama, data) {
  CATATAN.set(nama, { ...data, waktu: Date.now() });
}

function statusTerakhir() {
  const keluaran = {};
  for (const [nama, d] of CATATAN) keluaran[nama] = d;
  return keluaran;
}

function kosongkanCatatan() { CATATAN.clear(); }

/* penyedia yang butuh kunci/URL di .env */
/* nilai boleh satu nama variabel atau daftar — SEMUA harus terisi supaya
   penyedia dianggap siap (mis. Azure butuh key + endpoint + deployment). */
const SYARAT = {
  groq: 'GROQ_API_KEY',
  gemini: 'GEMINI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  /* Hermes dianggap siap bila: (a) API server-nya diisi, ATAU (b) aplikasi
     hermes terpasang di PATH dan mode CLI tidak dimatikan. Sebelumnya hanya (a),
     sehingga pemasangan pip biasa selalu tampak "tidak aktif". */
  hermes: (env) => {
    if (String(env.HERMES_URL || '').trim().length > 3) return true;
    if (String(env.HERMES_CLI ?? '1') === '0') return false;
    const bin = String(env.HERMES_BIN || 'hermes');
    const cari = (dir) => {
      try { return require('fs').existsSync(require('path').join(dir, bin)); } catch (_) { return false; }
    };
    if (bin.includes('/')) return cari(bin.replace(/\/[^/]+$/, '')) || require('fs').existsSync(bin);
    return String(env.PATH || '').split(require('path').delimiter).some((d) => d && cari(d));
  },
  nvidia: 'NVIDIA_API_KEY',
  ollama: 'OLLAMA_URL',      /* model lokal: tanpa URL dianggap tidak ada */
  /* alternatif dari hermes-pack/ALTERNATIF.md yang kompatibel OpenAI */
  cerebras: 'CEREBRAS_API_KEY',
  together: 'TOGETHER_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  azure: ['AZURE_OPENAI_KEY', 'AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_DEPLOYMENT'],
  cloudflare: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
  /* ditambahkan 2026-12-31: penyedia gratis yang endpoint-nya sudah diperiksa
     hidup, lihat lib/agen/penyedia.js */
  zai: 'ZAI_API_KEY',
  requesty: 'REQUESTY_API_KEY',
};

/* urutan prioritas: yang gratis-dan-cepat dulu, cadangan belakangan */
const URUTAN = ['hermes', 'gemini', 'groq', 'openrouter', 'nvidia', 'cerebras', 'cloudflare',
  'zai', 'requesty', 'mistral', 'together', 'deepseek', 'azure', 'pollinations', 'kilo',
  'ollama', 'arena'];

/* Berapa model dipanggil untuk SATU pertanyaan. Bukan "semua" — setiap model
   tambahan menambah kuota terpakai & peluang kena 429. Bisa diubah:
   AGENT_MAKS_MODEL=6 (batas atas 10 = jumlah penyedia yang didukung). */
const BATAS_MAKS = 15; /* jumlah penyedia yang didukung */

function maksModel(env = process.env) {
  const n = Number(env.AGENT_MAKS_MODEL || 4);
  if (!Number.isFinite(n) || n < 1) return 4;
  return Math.min(Math.floor(n), BATAS_MAKS);
}

function daftarTersedia(penyedia, env = process.env) {
  const ada = Object.keys(penyedia || {});
  const siap = URUTAN.filter((nama) => {
    if (!ada.includes(nama)) return false;
    const kunci = SYARAT[nama];
    if (!kunci) return true;                       /* gratis tanpa kunci */
    if (typeof kunci === 'function') return !!kunci(env);
    const daftar = Array.isArray(kunci) ? kunci : [kunci];
    return daftar.every((k) => String(env[k] || '').trim().length > 3);
  });
  /* penyedia lain yang tidak ada di URUTAN tetap dipakai di belakang */
  const lain = ada.filter((n) => !URUTAN.includes(n));
  return [...siap, ...lain];
}

const denganBatas = (janji, ms) => new Promise((selesai) => {
  let beres = false;
  const t = setTimeout(() => {
    if (!beres) { beres = true; selesai({ ok: false, alasan: `lewat batas ${Math.round(ms / 1000)} dtk` }); }
  }, ms);
  Promise.resolve(janji).then(
    (teks) => { if (!beres) { beres = true; clearTimeout(t); selesai({ ok: true, teks }); } },
    (e) => { if (!beres) { beres = true; clearTimeout(t); selesai({ ok: false, alasan: String((e && e.message) || e).slice(0, 160) }); } },
  );
});

/* Batas tunggu setelah jawaban PERTAMA yang sah masuk. Selama jeda ini,
   model lain yang hampir selesai masih boleh ikut (jawaban jadi lebih kaya);
   lewat dari itu bot langsung menjawab, sisanya dibiarkan jalan di belakang.
   Bisa diubah: AGENT_JEDA_TENGGANG_MS=0 (langsung jawab) atau 6000 (sabar). */
function jedaTenggang(env = process.env) {
  const n = Number(env.AGENT_JEDA_TENGGANG_MS);
  if (!Number.isFinite(n) || n < 0) return 3500;
  return Math.min(Math.floor(n), 15000);
}

/* Tanya beberapa penyedia bersamaan. `penyedia` = { nama: async (messages) => teks }
 *
 * Mengembalikan secepat mungkin: begitu ADA satu jawaban sah dan jeda tenggang
 * lewat, hasil dikembalikan walau model lain belum selesai (`dipotong: true`).
 * Tanpa ini, satu model yang menggantung menahan seluruh balasan sampai
 * batasMs — bot terlihat diam 25 detik padahal model tercepat sudah menjawab
 * dalam seperempat detik. */
async function tanyaParalel({ penyedia, daftar, messages, batasMs = 25000, maksTokens = 900, maks,
  jeda = jedaTenggang() }) {
  const batas = maks || maksModel();
  const dipakai = (daftar || daftarTersedia(penyedia)).slice(0, batas);
  const mulai = Date.now();
  const hasil = [];
  let jumlahSelesai = 0;
  let pertamaSah = 0;

  const satu = (nama) => {
    const t0 = Date.now();
    let janji;
    try {
      janji = Promise.resolve(penyedia[nama](messages, maksTokens));
    } catch (e) {
      janji = Promise.reject(e);
    }
    return denganBatas(janji, batasMs).then((r) => {
      const catatan = r.ok === false
        ? { ok: false, alasan: r.alasan, ms: Date.now() - t0 }
        : { ok: true, ms: Date.now() - t0, cuplikan: String(r.teks || '').slice(0, 80) };
      catat(nama, catatan);
      return {
        penyedia: nama,
        ok: !!r.ok && typeof r.teks === 'string' && r.teks.trim().length > 0,
        teks: r.ok ? String(r.teks).trim() : '',
        alasan: r.ok ? '' : r.alasan,
        ms: Date.now() - t0,
      };
    });
  };

  await new Promise((selesai) => {
    let beres = false;
    let jamJeda = null;
    const akhiri = () => {
      if (beres) return;
      beres = true;
      if (jamJeda) clearTimeout(jamJeda);
      selesai();
    };
    dipakai.forEach((nama) => {
      satu(nama).then((item) => {
        hasil.push(item);
        jumlahSelesai += 1;
        if (item.ok && !pertamaSah) {
          pertamaSah = Date.now();
          if (jeda <= 0) akhiri();
          else jamJeda = setTimeout(akhiri, jeda);
        }
        /* semua sudah menjawab (tak ada satu pun yang sah) → tidak ada gunanya menunggu */
        if (jumlahSelesai === dipakai.length) akhiri();
      });
    });
    if (!dipakai.length) akhiri();
  });

  const berhasil = hasil.filter((h) => h.ok);
  return {
    totalMs: Date.now() - mulai,
    berhasil,
    gagal: hasil.filter((h) => !h.ok),
    semua: hasil.slice(),
    /* dipotong = masih ada model yang belum menjawab saat hasil dikembalikan */
    dipotong: jumlahSelesai < dipakai.length,
    masihJalan: dipakai.length - jumlahSelesai,
    dijawabSejak: pertamaSah ? pertamaSah - mulai : null,
  };
}

/* Heuristik kalau tidak ada juri: pilih jawaban paling informatif (bukan
   sekadar terpanjang — jawaban panjang bisa berisi basa-basi). Skor =
   panjang wajar + jumlah kata unik yang juga muncul di jawaban lain. */
function skorHeuristik(item, semua) {
  const teks = item.teks;
  const kata = new Set(teks.toLowerCase().split(/\s+/).filter((k) => k.length > 3));
  let dukung = 0;
  for (const lain of semua) {
    if (lain === item) continue;
    const kataLain = new Set(lain.teks.toLowerCase().split(/\s+/).filter((k) => k.length > 3));
    for (const k of kata) if (kataLain.has(k)) dukung += 1;
  }
  const panjangWajar = Math.min(teks.length, 1200) / 1200;
  return dukung + panjangWajar * 2;
}

async function gabungkan({ hasil, juri, promptJuri }) {
  const berhasil = (hasil && hasil.berhasil) || [];
  if (!berhasil.length) return { teks: null, cara: 'tidak ada model yang menjawab', sumber: [] };
  if (berhasil.length === 1) {
    return { teks: berhasil[0].teks, cara: 'satu model', sumber: [berhasil[0].penyedia] };
  }

  if (typeof juri === 'function') {
    try {
      const daftar = berhasil
        .map((h, i) => `--- Jawaban ${i + 1} (${h.penyedia}) ---\n${h.teks.slice(0, 1500)}`)
        .join('\n\n');
      const teks = await juri(promptJuri(daftar), 700);
      if (teks && String(teks).trim().length > 20) {
        return { teks: String(teks).trim(), cara: 'juri', sumber: berhasil.map((h) => h.penyedia) };
      }
    } catch (_) { /* jatuh ke heuristik */ }
  }

  const pilih = berhasil.slice().sort((a, b) => skorHeuristik(b, berhasil) - skorHeuristik(a, berhasil))[0];
  return { teks: pilih.teks, cara: 'pilih terbaik (heuristik)', sumber: [pilih.penyedia] };
}

const PROMPT_JURI = (daftar) => `Beberapa AI menjawab pertanyaan pengguna yang sama.
Tugasmu: tulis SATU jawaban terbaik untuk pengguna — ambil bagian yang benar dari
semua jawaban, buang yang salah/bertele-tele. Bahasa Indonesia, ringkas, maksimal
8 baris, tanpa menyebut nama model.

${daftar}

Jawaban terbaik:`;

module.exports = { daftarTersedia, tanyaParalel, gabungkan, skorHeuristik, PROMPT_JURI, SYARAT, URUTAN,
  statusTerakhir, kosongkanCatatan, catat, maksModel, jedaTenggang, BATAS_MAKS };
