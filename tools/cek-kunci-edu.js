'use strict';
/* ============================================================================
 * CEK KUNCI EDU — kunci mana yang sudah ada, provider/plugin mana yang siap
 *
 *   node tools/cek-kunci-edu.js            # baca env + .env + ~/.hermes/.env
 *   node tools/cek-kunci-edu.js --json     # keluaran mesin
 *
 * Alat ini TIDAK menghubungi internet dan tidak mencetak nilai kunci —
 * hanya "ada / belum" (dan 6 karakter awal untuk memastikan bukan salah tempel).
 *
 * Nama variabel diambil dari kode Hermes 0.19.0 yang terpasang
 * (plugins/model-providers/*), jadi bukan karangan.
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const JSONOUT = process.argv.includes('--json');

/* kunci → { plugin, manfaat, perintah }
   `plugin` = nama plugin Hermes yang perlu di-enable; null = tidak perlu plugin */
const PETA = [
  { kunci: 'NVIDIA_API_KEY', plugin: 'nvidia-provider', manfaat: 'Model utama gratis (NVIDIA NIM)', edu: true },
  { kunci: 'GEMINI_API_KEY', plugin: 'gemini-provider', manfaat: 'Model gratis + vision (Gemini free tier)', edu: false },
  { kunci: 'AZURE_FOUNDRY_API_KEY', plugin: 'azure-foundry-provider', manfaat: 'Azure for Students $100/tahun', edu: true, tambahan: ['AZURE_FOUNDRY_BASE_URL'] },
  { kunci: 'OPENROUTER_API_KEY', plugin: 'openrouter-provider', manfaat: 'Cadangan model :free', edu: false },
  { kunci: 'UPSTAGE_API_KEY', plugin: 'upstage-provider', manfaat: 'Solar Pro (program edukasi Upstage)', edu: true },
  { kunci: 'XAI_API_KEY', plugin: 'xai-provider', manfaat: 'Grok (berbayar, opsional)', edu: false },
  { kunci: 'DEEPSEEK_API_KEY', plugin: 'deepseek-provider', manfaat: 'DeepSeek (murah, opsional)', edu: false },
  { kunci: 'ZAI_API_KEY', plugin: 'zai-provider', manfaat: 'GLM (opsional)', edu: false },
  { kunci: 'NOUS_API_KEY', plugin: 'nous-provider', manfaat: 'Nous Portal (pembuat Hermes)', edu: false },
  { kunci: 'TAVILY_API_KEY', plugin: 'web-tavily', manfaat: 'Pencarian web — Tavily Student 4.000 kredit/bln', edu: true },
  { kunci: 'FIRECRAWL_API_KEY', plugin: 'web-firecrawl', manfaat: 'Ambil isi halaman (berbayar)', edu: false },
  { kunci: 'BRAVE_SEARCH_API_KEY', plugin: 'web-brave-free', manfaat: 'Pencarian Brave free tier', edu: false },
  { kunci: 'SEARXNG_URL', plugin: 'web-searxng', manfaat: 'Pencarian self-host (gratis penuh)', edu: false },
  { kunci: 'PUBLIC_URL', plugin: null, manfaat: 'Alamat publik bot (wajib untuk cek-media & dashboard)', edu: false },
  { kunci: 'MONGODB_URI', plugin: null, manfaat: 'MongoDB Atlas $50 dari Student Pack', edu: true },
];

function bacaBerkasEnv(berkas) {
  const hasil = {};
  if (!fs.existsSync(berkas)) return hasil;
  for (const baris of fs.readFileSync(berkas, 'utf8').split('\n')) {
    const m = baris.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    hasil[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return hasil;
}

const sumber = [
  { nama: 'proses (env)', isi: process.env },
  { nama: '.env repo', isi: bacaBerkasEnv(path.join(AKAR, '.env')) },
  { nama: '~/.hermes/.env', isi: bacaBerkasEnv(path.join(os.homedir(), '.hermes', '.env')) },
];

function nilai(kunci) {
  for (const s of sumber) {
    const v = s.isi[kunci];
    if (v && String(v).trim()) return { ada: true, dari: s.nama, cuplikan: String(v).trim().slice(0, 6) + '…' };
  }
  return { ada: false };
}

const baris = PETA.map((p) => ({ ...p, ...nilai(p.kunci) }));

if (JSONOUT) {
  console.log(JSON.stringify({
    diperiksa: baris.length,
    siap: baris.filter((b) => b.ada).map((b) => b.kunci),
    belum: baris.filter((b) => !b.ada).map((b) => b.kunci),
  }, null, 1));
  process.exit(0);
}

const lebar = Math.max(...baris.map((b) => b.kunci.length));
console.log('='.repeat(74));
console.log(' KUNCI UNTUK HERMES & BOT — dari akun edu / gratis');
console.log('='.repeat(74));
for (const b of baris) {
  const status = b.ada ? `ADA     (${b.dari}, ${b.cuplikan})` : 'belum ada';
  console.log(` ${b.kunci.padEnd(lebar)}  ${status}`);
  console.log(` ${' '.repeat(lebar)}  ${b.edu ? '[edu]' : '[gratis berbayar-opsional]'} ${b.manfaat}`);
  if (!b.ada && b.plugin) {
    const tambahan = (b.tambahan || []).join(' + ');
    console.log(` ${' '.repeat(lebar)}  → isi ${b.kunci}${tambahan ? ' + ' + tambahan : ''} lalu: hermes plugins enable ${b.plugin}`);
  }
  console.log('');
}
const siap = baris.filter((b) => b.ada).length;
console.log('='.repeat(74));
console.log(` siap ${siap} · belum ${baris.length - siap} dari ${baris.length} kunci`);
const pluginSiap = baris.filter((b) => b.ada && b.plugin).map((b) => b.plugin);
if (pluginSiap.length) {
  console.log(' plugin yang bisa langsung diaktifkan:');
  for (const p of pluginSiap) console.log(`   hermes plugins enable ${p}`);
}
console.log('='.repeat(74));
process.exit(0);
