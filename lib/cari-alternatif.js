'use strict';
/* ============================================================================
 * CARI ALTERNATIF — sumber pencarian cadangan dari hermes-pack/ALTERNATIF.md
 *
 * Bot sudah punya Google News / Bing / Brave(siputzx) / Wikipedia di
 * lib/cari-web.js. Empat sumber di bawah ini DULU hanya ditulis sebagai rencana
 * di ALTERNATIF.md; sekarang benar-benar dipakai kalau kuncinya diisi:
 *
 *   tavily     → TAVILY_API_KEY      (4.000 kredit/bln dari Student Pack)
 *   brave      → BRAVE_API_KEY       (Brave Search API resmi, ±2.000/bulan)
 *   searxng    → SEARXNG_URL         (self-host, tanpa batas)
 *   firecrawl  → FIRECRAWL_API_KEY   (kredit terbatas)
 *   jina       → tanpa kunci         (r.jina.ai — ambil ISI halaman, bukan cari)
 *
 * Bentuk hasil disamakan dengan sumber lama: { judul, deskripsi, sumber, waktu, jenis }.
 * Semua fungsi menerima `kirim` opsional supaya bisa diuji tanpa internet.
 * ========================================================================== */

const UA = 'Mozilla/5.0 (compatible; EYANVERS/1.0)';

async function ambilTeks(url, opsi = {}, batasMs = 15000, kirim) {
  if (kirim) return kirim(url, opsi);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), batasMs);
  try {
    const r = await fetch(url, { ...opsi, signal: ctl.signal, headers: { 'User-Agent': UA, ...(opsi.headers || {}) } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(t); }
}

const rapikan = (x = {}) => ({
  judul: String(x.judul || '').trim(),
  deskripsi: String(x.deskripsi || '').slice(0, 260),
  sumber: String(x.sumber || ''),
  waktu: String(x.waktu || ''),
  jenis: 'web',
  url: String(x.url || ''),
});

/* ------------------------------- Tavily ------------------------------- */
async function tavily(q, maks = 5, kirim) {
  const kunci = process.env.TAVILY_API_KEY;
  if (!kunci) return [];
  const teks = await ambilTeks('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: kunci, query: q, max_results: maks, search_depth: 'basic' }),
  }, 15000, kirim);
  const j = JSON.parse(teks);
  return (j.results || []).slice(0, maks).map((r) => rapikan({
    judul: r.title, deskripsi: r.content, url: r.url, sumber: 'tavily',
  })).filter((x) => x.judul);
}

/* --------------------------- Brave API resmi --------------------------- */
async function brave(q, maks = 5, kirim) {
  const kunci = process.env.BRAVE_API_KEY;
  if (!kunci) return [];
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${maks}`;
  const teks = await ambilTeks(url, { headers: { 'X-Subscription-Token': kunci, Accept: 'application/json' } }, 15000, kirim);
  const j = JSON.parse(teks);
  return (j.web?.results || []).slice(0, maks).map((r) => rapikan({
    judul: r.title, deskripsi: r.description, url: r.url, sumber: 'brave', waktu: r.age,
  })).filter((x) => x.judul);
}

/* ------------------------------ SearXNG ------------------------------ */
async function searxng(q, maks = 5, kirim) {
  const dasar = process.env.SEARXNG_URL;
  if (!dasar) return [];
  const url = `${dasar.replace(/\/$/, '')}/search?q=${encodeURIComponent(q)}&format=json&language=id`;
  const teks = await ambilTeks(url, {}, 15000, kirim);
  const j = JSON.parse(teks);
  return (j.results || []).slice(0, maks).map((r) => rapikan({
    judul: r.title, deskripsi: r.content, url: r.url, sumber: 'searxng', waktu: r.publishedDate,
  })).filter((x) => x.judul);
}

/* ----------------------------- Firecrawl ----------------------------- */
async function firecrawl(q, maks = 5, kirim) {
  const kunci = process.env.FIRECRAWL_API_KEY;
  if (!kunci) return [];
  const teks = await ambilTeks('https://api.firecrawl.dev/v1/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kunci}` },
    body: JSON.stringify({ query: q, limit: maks }),
  }, 20000, kirim);
  const j = JSON.parse(teks);
  return (j.data || []).slice(0, maks).map((r) => rapikan({
    judul: r.title || r.metadata?.title, deskripsi: r.description || r.markdown, url: r.url, sumber: 'firecrawl',
  })).filter((x) => x.judul);
}

/* --------------------- Jina Reader (isi halaman) --------------------- */
async function jinaBaca(url, kirim) {
  if (!/^https?:\/\//i.test(String(url || ''))) return '';
  try {
    const teks = await ambilTeks(`https://r.jina.ai/${url}`, { headers: { Accept: 'text/plain' } }, 20000, kirim);
    return String(teks || '').slice(0, 4000);
  } catch (_) { return ''; }
}

/** daftar sumber yang siap dipakai sesuai kunci yang ada */
function sumberSiap(env = process.env) {
  const ada = [];
  if (String(env.TAVILY_API_KEY || '').length > 3) ada.push('tavily');
  if (String(env.BRAVE_API_KEY || '').length > 3) ada.push('brave');
  if (String(env.SEARXNG_URL || '').length > 3) ada.push('searxng');
  if (String(env.FIRECRAWL_API_KEY || '').length > 3) ada.push('firecrawl');
  return ada;
}

const PETA = { tavily, brave, searxng, firecrawl };

/**
 * Cari dari SEMUA sumber alternatif yang siap, digabung.
 * Tidak melempar error: sumber yang gagal dilewati (pencarian tidak boleh
 * menggagalkan jawaban bot).
 */
async function cariAlternatif(q, maks = 5, opsi = {}) {
  const siap = opsi.sumber || sumberSiap(opsi.env || process.env);
  const hasil = await Promise.allSettled(siap.map((nama) => PETA[nama](q, maks, opsi.kirim)));
  const keluar = [];
  for (const r of hasil) if (r.status === 'fulfilled' && Array.isArray(r.value)) keluar.push(...r.value);
  return keluar;
}

module.exports = { tavily, brave, searxng, firecrawl, jinaBaca, cariAlternatif, sumberSiap, PETA, rapikan };
