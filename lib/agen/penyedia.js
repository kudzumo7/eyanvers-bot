'use strict';
/* ============================================================================
 * DAFTAR PENYEDIA AI — satu sumber kebenaran untuk kunci, alamat, model, dan
 * status gratisnya.
 *
 * ATURAN DI BERKAS INI
 *   1. Hanya penyedia yang endpoint-nya SUDAH DIPERIKSA dari server ini yang
 *      masuk daftar. Kolom `diperiksa` mencatat tanggal & hasilnya — bukan
 *      klaim dari artikel.
 *   2. `gratis` menyebut KUOTA, bukan janji "unlimited". Kuota gratis selalu
 *      berubah; yang tercatat adalah keadaan saat diperiksa.
 *   3. Kunci TIDAK PERNAH ada di sini. Yang disimpan hanya NAMA variabel env.
 *      Kunci milik pemilik, dibuat di situs resmi masing-masing (lihat `daftar`).
 *
 * KENAPA BUKAN KUNCI DARI GITHUB
 *   Kunci yang bocor di repo publik adalah kunci milik orang lain: memakainya
 *   melanggar hukum & ketentuan layanan, bisa langsung dicabut penyedia, dan
 *   sering sudah dihabiskan bot orang lain sehingga jawabannya 429 terus.
 *   Yang lebih berbahaya: kunci "bocoran" terkadang sengaja ditanam untuk
 *   merekam siapa yang memakainya. Menambahkan kunci orang lain ke bot pribadi
 *   = menyerahkan seluruh isi chat ke pihak tak dikenal.
 *   Karena itu jalurnya: daftar gratis resmi di bawah → kunci sendiri, gratis,
 *   dalam satu menit.
 * ========================================================================== */

const DAFTAR = [
  {
    id: 'gemini',
    nama: 'Google Gemini',
    keyEnv: 'GEMINI_API_KEY',
    url: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-flash-lite-latest',
    modelVisi: 'gemini-flash-lite-latest',
    visi: true,
    daftar: 'https://aistudio.google.com/apikey',
    gratis: 'Kuota harian per proyek (bukan per kunci — kunci kedua di proyek sama tidak menambah kuota)',
    jebakan: 'Model berat (flash/pro penuh) sering 429; flash-lite paling stabil. Sebagian proyek wajib verifikasi HP.',
    diperiksa: '2026-12-31: flash-lite menjawab gambar ~2,6 dtk; flash/pro 429',
  },
  {
    id: 'openrouter',
    nama: 'OpenRouter',
    keyEnv: 'OPENROUTER_API_KEY',
    url: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
    modelVisi: 'google/gemma-4-26b-a4b-it:free',
    visi: true,
    daftar: 'https://openrouter.ai/keys',
    gratis: 'Model berakhiran :free — 20 permintaan/menit, 50/hari (1.000/hari setelah pernah beli kredit $10)',
    jebakan: 'Penyedia di balik model gratis bisa sibuk → 429 walau baru 1 permintaan. Saldo minus memblokir model gratis (402).',
    diperiksa: '2026-12-31: 357 model, 8 gratis, semua 429/503 saat diuji',
  },
  {
    id: 'groq',
    nama: 'Groq',
    keyEnv: 'GROQ_API_KEY',
    url: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
    modelVisi: null,
    visi: false,
    daftar: 'https://console.groq.com/keys',
    gratis: '10 permintaan/menit, 100/hari, 8.000 token/menit per model',
    jebakan: 'Tidak punya model gambar — hanya teks & audio. Batas dihitung per organisasi, bukan per kunci.',
    diperiksa: '2026-12-31: 31 model teks/audio, 0 model gambar',
  },
  {
    id: 'nvidia',
    nama: 'NVIDIA NIM',
    keyEnv: 'NVIDIA_API_KEY',
    url: 'https://integrate.api.nvidia.com/v1',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    modelVisi: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    visi: true,
    daftar: 'https://build.nvidia.com',
    gratis: 'Akses gratis untuk prototipe dengan akun NVIDIA Developer Program; batas per model tidak dipublikasikan',
    jebakan: 'Ketentuan uji: BUKAN untuk produksi, dan NVIDIA boleh memakai isi permintaan untuk memperbaiki produknya. Jangan kirim data pribadi.',
    diperiksa: '2026-12-31: katalog 33 model; llama-3.2-11b-vision EOL (410); nemotron-3.5-super-vl masih terdaftar',
  },
  {
    id: 'zai',
    nama: 'Z.ai (Zhipu GLM)',
    keyEnv: 'ZAI_API_KEY',
    url: 'https://api.z.ai/api/paas/v4',
    model: 'glm-4.7-flash',
    modelVisi: 'glm-4.6v-flash',
    visi: true,
    daftar: 'https://z.ai/manage-apikey/apikey-list',
    gratis: 'Model bertanda Flash dihargai $0 (GLM-4.7-Flash teks, GLM-4.6V-Flash gambar); batas laju tidak dipublikasikan',
    jebakan: 'Hanya 1 permintaan berjalan bersamaan. Kuota bisa berubah tanpa pemberitahuan.',
    diperiksa: '2026-12-31: endpoint menjawab 401 tanpa kunci (hidup & OpenAI-kompatibel)',
  },
  {
    id: 'requesty',
    nama: 'Requesty',
    keyEnv: 'REQUESTY_API_KEY',
    url: 'https://router.requesty.ai/v1',
    model: 'openrouter/free',
    modelVisi: 'openrouter/free',
    visi: true,
    daftar: 'https://app.requesty.ai/api-keys',
    gratis: 'Paket gratis: model bertanda $0 — 200 permintaan/hari, 20/menit',
    jebakan: 'Gateway di depan penyedia lain; kalau penyedia di baliknya sibuk, hasilnya 429 juga.',
    diperiksa: '2026-12-31: endpoint menjawab 401 tanpa kunci (hidup)',
  },
  {
    id: 'cloudflare',
    nama: 'Cloudflare Workers AI',
    keyEnv: 'CLOUDFLARE_API_TOKEN',
    keyTambahan: ['CLOUDFLARE_ACCOUNT_ID'],
    url: 'https://api.cloudflare.com/client/v4/accounts',
    model: '@cf/openai/gpt-oss-20b',
    modelVisi: '@cf/meta/llama-4-scout-17b-16e-instruct',
    visi: true,
    daftar: 'https://dash.cloudflare.com/profile/api-tokens',
    gratis: '10.000 Neuron/hari (reset 00:00 UTC), berlaku di paket gratis',
    jebakan: 'Butuh ACCOUNT_ID selain token. Neuron dipakai bersama semua model; sebagian model butuh tagihan aktif.',
    diperiksa: '2026-12-31: rute butuh account id sah (tidak bisa diperiksa tanpa akun)',
  },
  {
    id: 'mistral',
    nama: 'Mistral',
    keyEnv: 'MISTRAL_API_KEY',
    url: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
    modelVisi: 'pixtral-12b-latest',
    visi: true,
    daftar: 'https://console.mistral.ai/api-keys',
    gratis: 'Mode gratis dengan jatah kredit bulanan',
    jebakan: 'Mode gratis boleh memakai isi permintaan untuk pelatihan kecuali dimatikan.',
    diperiksa: 'belum diuji ulang dari server ini',
  },
  {
    id: 'ollama',
    nama: 'Ollama (lokal)',
    keyEnv: 'OLLAMA_URL',
    url: 'http://127.0.0.1:11434/v1',
    model: 'llama3.1',
    modelVisi: 'llava',
    visi: true,
    daftar: 'https://ollama.com/download',
    gratis: 'Sepenuhnya gratis — jalan di komputer sendiri, tanpa kuota & tanpa kunci',
    jebakan: 'Butuh komputer yang menyala. Bot di hosting tidak bisa memanggil 127.0.0.1 milikmu.',
    diperiksa: 'bukan layanan daring',
  },
];

const PETA = Object.fromEntries(DAFTAR.map((p) => [p.id, p]));

function cari(id) { return PETA[String(id || '').toLowerCase()] || null; }

/** Yang punya kunci pada lingkungan ini (array id). */
function terpasang() {
  return DAFTAR.filter((p) => String(process.env[p.keyEnv] || '').trim()).map((p) => p.id);
}

/** Yang bisa membaca gambar DAN kuncinya ada. */
function visiSiap() {
  return DAFTAR.filter((p) => p.visi && String(process.env[p.keyEnv] || '').trim()).map((p) => p.id);
}

/** Ringkasan untuk `.kunci`, status, dan dokumentasi. */
function ringkas() {
  return DAFTAR.map((p) => ({
    id: p.id, nama: p.nama, visi: p.visi,
    terpasang: !!String(process.env[p.keyEnv] || '').trim(),
    env: p.keyEnv, gratis: p.gratis, daftar: p.daftar,
  }));
}

module.exports = { DAFTAR, PETA, cari, terpasang, visiSiap, ringkas };
