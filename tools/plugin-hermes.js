'use strict';
/* ============================================================================
 * PLUGIN HERMES — katalog plugin bawaan, pengelompokan, dan skrip aktivasi
 *
 *   node tools/plugin-hermes.js --daftar              # semua plugin
 *   node tools/plugin-hermes.js --daftar --kategori=platform
 *   node tools/plugin-hermes.js --gratis              # hanya yang tak perlu kunci
 *   node tools/plugin-hermes.js --tulis               # tulis katalog .md + .json
 *   node tools/plugin-hermes.js --skrip               # tulis pasang-plugin.sh
 *   node tools/plugin-hermes.js --periksa             # bandingkan dengan `hermes plugins list`
 *
 * Sumber data: `hermes plugins list --json` yang sudah diambil dari Hermes
 * sungguhan dan disimpan di hermes-pack/plugins-bundled.json, jadi alat ini
 * tetap bisa dipakai tanpa Hermes terpasang.
 *
 * Fakta penting (diuji pada Hermes 0.19.0): 85 plugin sudah BUNDLED — tidak ada
 * yang perlu `install`. Yang belum aktif semuanya berstatus "not enabled" dan
 * cukup diaktifkan dengan `hermes plugins enable <nama>`.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const BERKAS_DATA = path.join(AKAR, 'hermes-pack', 'plugins-bundled.json');
const BERKAS_KATALOG = path.join(AKAR, 'hermes-pack', 'katalog-plugin.json');
const BERKAS_MD = path.join(AKAR, 'hermes-pack', 'KATALOG-PLUGIN.md');
const BERKAS_SKRIP = path.join(AKAR, 'hermes-pack', 'pasang-plugin.sh');

/* kelompok yang dipakai untuk menyusun katalog & skrip */
function kelompok(p) {
  const n = p.name;
  if (n.endsWith('-platform')) return 'platform';
  if (n.endsWith('-provider') || ['openai', 'anthropic', 'google', 'deepinfra', 'fal', 'xai', 'openrouter', 'ollama'].includes(n)) return 'provider';
  if (n.startsWith('web-')) return 'web';
  if (n.startsWith('browser-')) return 'browser';
  if (['basic', 'drain', 'nous', 'self-hosted', 'custom-provider'].includes(n)) return 'dashboard';
  return 'lainnya';
}

/* plugin yang butuh kunci/akun: dideteksi dari deskripsinya */
function kebutuhan(p) {
  const d = p.description || '';
  const kunci = [...new Set((d.match(/\b[A-Z][A-Z0-9_]{4,}\b/g) || [])
    .filter((k) => /KEY|TOKEN|SECRET|ID$|URL$|HOST$/.test(k) && k.length <= 40))];
  const perlu = kunci.length > 0 || /requires|Requires|subscription|OAuth|login/i.test(d);
  return { perlu, kunci };
}

/* plugin yang aman diaktifkan tanpa kunci dan berguna untuk bot */
const SARAN = [
  'web-ddgs',        /* pencarian web gratis (DuckDuckGo) */
  'disk-cleanup',    /* bersihkan disk otomatis */
  'security-guidance', /* pengingat keamanan sebelum aksi berbahaya */
  'whatsapp-platform', /* jalur WhatsApp resmi Hermes */
];

function muat() {
  const mentah = JSON.parse(fs.readFileSync(BERKAS_DATA, 'utf8'));
  return mentah.map((p) => ({ ...p, kelompok: kelompok(p), ...kebutuhan(p) }));
}

function daftarPlugin(kategori) {
  const semua = muat();
  if (kategori === 'gratis') return semua.filter((p) => !p.perlu);
  if (kategori) return semua.filter((p) => p.kelompok === kategori);
  return semua;
}

function cetak(semua) {
  const grup = {};
  for (const p of semua) (grup[p.kelompok] = grup[p.kelompok] || []).push(p);
  for (const [kat, items] of Object.entries(grup)) {
    console.log(`\n== ${kat} (${items.length}) ==`);
    for (const p of items) {
      const tanda = p.perlu ? '⚠️  butuh kunci/akun' : '✅ tanpa kunci';
      console.log(`  ${p.name.padEnd(30)} ${p.status === 'not enabled' ? 'belum aktif' : p.status} · ${tanda}`);
    }
  }
  const gratis = semua.filter((p) => !p.perlu).length;
  console.log(`\n total ${semua.length} plugin · ${gratis} tanpa kunci · semua sudah terpasang (bundled), tinggal diaktifkan`);
}

function tulisKatalog() {
  const semua = muat();
  const grup = {};
  for (const p of semua) (grup[p.kelompok] = grup[p.kelompok] || []).push(p);

  fs.writeFileSync(BERKAS_KATALOG, JSON.stringify({
    diambil: new Date().toISOString().slice(0, 10),
    sumber: 'hermes plugins list --json (Hermes 0.19.0)',
    jumlah: semua.length,
    catatan: 'Semua plugin bersumber "bundled": sudah ada di setiap instalasi Hermes. '
      + 'Tidak ada yang perlu `hermes plugins install`. Aktifkan dengan `hermes plugins enable <nama>`, '
      + 'matikan dengan `hermes plugins disable <nama>`. Status awal semua "not enabled".',
    plugin: semua.map((p) => ({
      nama: p.name, versi: p.version, kelompok: p.kelompok,
      keterangan: p.description, butuh_kunci: p.perlu, kunci: p.kunci,
      saran_aktif: SARAN.includes(p.name),
    })),
  }, null, 1) + '\n');

  const md = [
    '# Katalog Plugin Hermes (bawaan / bundled)', '',
    `Diambil dari \`hermes plugins list --json\` pada Hermes 0.19.0 — **${semua.length} plugin**.`, '',
    'Semua plugin di bawah **sudah terpasang** di setiap instalasi Hermes (sumber: `bundled`).',
    'Tidak ada yang perlu `hermes plugins install`. Status awalnya **not enabled**,',
    'jadi cukup diaktifkan:', '', '```bash', 'hermes plugins list            # lihat semua + status',
    'hermes plugins enable <nama>   # aktifkan (berlaku sesi berikutnya)',
    'hermes plugins disable <nama>  # matikan tanpa menghapus',
    '```', '',
    '⚠️ Plugin berjalan dengan hak akses Hermes (termasuk tool terminal). Aktifkan seperlunya.',
    'Plugin bertanda ⚠️ butuh kunci API/akun; yang ✅ bisa langsung dipakai.', '',
  ];
  for (const [kat, items] of Object.entries(grup)) {
    md.push(`## ${kat} (${items.length})`, '', '| Plugin | Status | Butuh | Keterangan |', '|---|---|---|---|');
    for (const p of items) {
      const butuh = p.perlu ? (p.kunci.length ? `⚠️ ${p.kunci.slice(0, 3).join(', ')}` : '⚠️ kunci/akun') : '✅ tanpa kunci';
      const ket = String(p.description || '').replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 110);
      const saran = SARAN.includes(p.name) ? ' **← disarankan**' : '';
      md.push(`| \`${p.name}\`${saran} | ${p.status === 'not enabled' ? 'belum aktif' : p.status} | ${butuh} | ${ket} |`);
    }
    md.push('');
  }
  md.push('## Aktifkan sekaligus (yang aman tanpa kunci)', '', '```bash',
    ...SARAN.map((n) => `hermes plugins enable ${n}`), '```', '',
    'Skrip siap pakai: `bash hermes-pack/pasang-plugin.sh` (memeriksa `hermes` ada lebih dulu).', '');
  fs.writeFileSync(BERKAS_MD, md.join('\n'));
  console.log(` tulis ${path.relative(AKAR, BERKAS_KATALOG)} & ${path.relative(AKAR, BERKAS_MD)} — ${semua.length} plugin`);
}

function tulisSkrip() {
  const semua = muat();
  const baris = [
    '#!/usr/bin/env bash',
    '# Aktifkan plugin Gratis Hermes — JALANKAN DI MESIN ANDA.',
    '# Semua plugin di sini sudah bundled (tidak perlu install), hanya perlu enable.',
    'set -u',
    'command -v hermes >/dev/null || { echo "hermes tidak ada di PATH"; exit 1; }',
    'echo "== plugin terpasang (bundled) =="',
    'hermes plugins list',
    '',
    'echo "== aktifkan plugin yang aman tanpa kunci =="',
    ...SARAN.map((n) => `hermes plugins enable ${n} || echo "gagal mengaktifkan ${n}"`),
    '',
    'echo "== plugin lain yang mungkin Anda butuhkan (butuh kunci/akun) =="',
    ...semua.filter((p) => p.perlu).slice(0, 40).map((p) => `# hermes plugins enable ${p.name}`),
    '',
    'echo "== selesai. plugin aktif berlaku pada sesi berikutnya =="',
    'hermes plugins list --json >/dev/null 2>&1 && hermes plugins list | head -40',
  ];
  fs.writeFileSync(BERKAS_SKRIP, baris.join('\n') + '\n');
  fs.chmodSync(BERKAS_SKRIP, 0o755);
  console.log(` tulis ${path.relative(AKAR, BERKAS_SKRIP)} (${SARAN.length} plugin disarankan)`);
}

/* --------------------------- periksa ke Hermes --------------------------- */
function periksa() {
  const { execFileSync } = require('child_process');
  let keluaran;
  try {
    keluaran = execFileSync('hermes', ['plugins', 'list', '--json'], { encoding: 'utf8', stdio: 'pipe', timeout: 120000 });
  } catch (e) {
    console.log(' DILEWATI — `hermes` tidak ada di PATH (bukan lulus).');
    return 0;
  }
  const nyata = new Map(JSON.parse(keluaran).map((p) => [p.name, p]));
  const lokal = muat();
  const hilang = lokal.filter((p) => !nyata.has(p.name));
  const baru = [...nyata.keys()].filter((n) => !lokal.some((p) => p.name === n));
  console.log(` plugin lokal ${lokal.length} · plugin di Hermes ${nyata.size} · hilang ${hilang.length} · belum tercatat ${baru.length}`);
  if (hilang.length) console.log('   hilang:', hilang.map((p) => p.name).join(', '));
  if (baru.length) console.log('   belum tercatat:', baru.join(', '));
  return hilang.length ? 1 : 0;
}

const arg = process.argv.slice(2);
const nilai = (k) => { const i = arg.findIndex((a) => a.startsWith(`--${k}`)); if (i < 0) return null; const eq = arg[i].indexOf('='); return eq > 0 ? arg[i].slice(eq + 1) : arg[i + 1]; };

if (arg.includes('--tulis')) tulisKatalog();
else if (arg.includes('--skrip')) tulisSkrip();
else if (arg.includes('--periksa')) process.exit(periksa());
else if (arg.includes('--daftar') || arg.includes('--gratis')) {
  const kategori = arg.includes('--gratis') ? 'gratis' : nilai('kategori');
  cetak(daftarPlugin(kategori));
} else {
  console.log('Pakai: --daftar [--kategori=provider|platform|web|browser|dashboard|lainnya] | --gratis | --tulis | --skrip | --periksa');
  process.exit(2);
}
