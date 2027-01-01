'use strict';
/* ============================================================================
 * UJI GATE — satu perintah untuk menjalankan SEMUA uji di repo ini
 *
 *   npm run uji:semua           # gate cepat (±1 menit)
 *   npm run uji:semua -- --penuh  # + audit-isi-menu (2355 perintah, ±6 menit)
 *
 * Alasan dibuat: banyak skrip uji, dan mudah lupa menjalankan salah satunya.
 * Alat ini menjalankan semuanya dengan batas waktu masing-masing, membaca angka
 * ringkasan dari tiap skrip, lalu mencetak tabel + keluar dengan kode 1 kalau
 * ada yang gagal.
 *
 * Tidak ada klaim "lulus" tanpa proses benar-benar dijalankan: kalau skrip
 * melewati batas waktu atau tidak mengeluarkan angka, statusnya BUKAN lulus.
 * ========================================================================== */
const { execFileSync } = require('child_process');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const PENUH = process.argv.includes('--penuh');

/* [nama, berkas, batasDetik] */
const GATE = [
  ['hermes pack',        'uji-hermes-pack.js', 240],
  ['hermes cli',         'uji-hermes-cli.js', 120],
  ['migrasi hermes',     'uji-migrasi-hermes.js', 120],
  ['kode bersih',        'cek-kode-bersih.js', 120],
  ['bot bisa start',     'uji-start.js', 60],
  ['baca pesan WA',      'uji-serialize.js', 60],
  ['jalur kirim balasan', 'uji-kirim.js', 60],
  ['kesegaran jawaban',  'uji-kesegaran.js', 60],
  ['kartu AIRich',       'uji-airich.js', 60],
  ['pembaca gambar',     'uji-visi.js', 60],
  ['baca gambar lokal', 'uji-baca-gambar.js', 60],
  ['kode mati',          'cek-kode-mati.js', 180],
  ['alat tambahan',      'uji-alat-tambahan.js', 90],
  ['audit fitur',        'audit-fitur.js', 180],
  ['panel & kunci',      'uji-panel.js', 60],
  ['penyedia gratis',    'uji-penyedia.js', 90],
  ['anti-slop',          'uji-antislop.js', 60],
  ['verifikasi klaim',   'uji-verifikasi.js', 60],
  ['ketahanan agen',     'uji-ketahanan.js', 90],
  ['plugin alat',        'uji-plugin.js', 120],
  ['katalog plugin bot', 'cek-plugin.js', 60],
  ['dokumen',            'uji-dokumen.js', 60],
  ['avatar vtuber',      'uji-avatar.js', 120],
  ['vtuber interaktif',  'uji-vtuber.js', 150],
  ['mode agent',         'uji-agent.js', 120],
  ['panel agent',        'uji-panel-agent.js', 120],
  ['cari alternatif',    'uji-cari-alternatif.js', 90],
  ['panel pairing',      'uji-panel-pairing.js', 120],
  ['penanda deploy',      'uji-versi.js', 60],
  ['tautan masuk',        'uji-masuk.js', 90],
  ['uji kunci gemini',   'uji-uji-kunci.js', 60],
  ['agen total',         'uji-agen-total.js', 180],
  ['konteks pesan',      'uji-konteks.js', 90],
  ['fuzz arena',         'uji-fuzz-arena.js', 180],
  ['sfx semua',          'uji-sfx-semua.js', 180],
  ['html premium',       'uji-html-premium.js', 120],
  ['halaman sandbox',    'uji-halaman-sandbox.js', 120],
  ['dino',               'uji-dino-nyata.js', 120],
  ['biliar',             'uji-biliar-inti.js', 90],
  ['tetris',             'uji-tetris-inti.js', 90],
  ['ludo',               'uji-ludo-solo.js', 90],
  ['monopoli',           'uji-monopoli-solo.js', 90],
  ['dom mini',           'uji-dom-mini.js', 90],
  ['katalog resmi',      'cek-katalog-resmi.js', 120],
  ['katalog plugin',     'plugin-hermes.js', 120, ['--periksa']],
  ['berkas deploy',      'cek-deploy.js', 60],
  ['sesi persisten',     'uji-sesi-mongo.js', 120],
  ['cek sesi',           'cek-sesi.js', 60],
  ['panel pairing',      'uji-statuspage.js', 90],
  ['diagnosa bot',       'uji-diagnosa.js', 180],
  ['migrasi sesi',       'uji-migrasi-sesi.js', 120],
  ['jejak koneksi',      'uji-jejak.js', 120],
  ['skrip hermes ubuntu','uji-hermes-ubuntu.js', 300],
  ['mongo sungguhan',    'uji-mongo-nyata.js', 300],
  /* sampel cepat supaya gate tetap ~3 menit; 142 id penuh (±9 menit) saat --penuh */
  ['id skill (hermes)',  'cek-id-skill.js', 300, ['--contoh', '6']],
  /* uji pasang nyata, satu kategori saja supaya gate tetap cepat */
  ['pasang skill (devops)', 'uji-pasang-skill.js', 420, ['--kategori', 'devops', '--lanjut']],
];
if (PENUH) {
  GATE.push(['id skill penuh', 'cek-id-skill.js', 1200, []]);
  GATE.push(['audit isi menu', 'audit-isi-menu.js', 900]);
}

const POLA = [
  /LULUS (\d+) · GAGAL (\d+)/i,
  /(\d+) lulus, (\d+) gagal/i,
  /TOTAL FITUR = (\d+)/i,
  /mati\s*:\s*(\d+).*?rusak\s*:\s*(\d+)/is,
  /SAMA dengan dokumentasi resmi/i,
  /HASIL: (\d+) perbedaan/i,
  /(\d+) id diperiksa · (\d+) tidak dikenali/i,
  /plugin lokal (\d+) · plugin di Hermes (\d+) · hilang (\d+)/i,
  /HASIL: diuji (\d+) · terpasang (\d+) · sudah (\d+) · cadangan (\d+) · GAGAL (\d+)/i,
];

function bacaAngka(keluaran) {
  for (const pola of POLA) {
    const m = keluaran.match(pola);
    if (!m) continue;
    if (pola.source.includes('TOTAL FITUR')) return { utama: Number(m[1]), gagal: 0, label: `${m[1]} fitur` };
    if (pola.source.includes('mati')) return { utama: Number(m[1]), gagal: Number(m[1]) + Number(m[2]), label: `${m[1]} mati / ${m[2]} rusak` };
    if (pola.source.includes('SAMA dengan')) return { utama: 1, gagal: 0, label: 'sama dengan dokumentasi resmi' };
    if (pola.source.includes('HASIL: diuji')) return { utama: Number(m[1]), gagal: Number(m[5]), label: `${m[1]} skill · ${m[5]} gagal` };
    if (pola.source.includes('plugin lokal')) return { utama: Number(m[1]), gagal: Number(m[3]), label: `${m[1]} plugin · ${m[3]} hilang` };
    if (pola.source.includes('id diperiksa')) return { utama: Number(m[1]), gagal: Number(m[2]), label: `${m[1]} id · ${m[2]} salah` };
    if (pola.source.includes('perbedaan')) return { utama: 0, gagal: Number(m[1]), label: `${m[1]} perbedaan` };
    return { utama: Number(m[1]), gagal: Number(m[2]), label: `${m[1]} lulus · ${m[2]} gagal` };
  }
  return null;
}

const hasil = [];
console.log('='.repeat(72));
console.log(' UJI GATE' + (PENUH ? ' (penuh)' : '') + ` — ${GATE.length} skrip`);
console.log(` GITHUB_TOKEN: ${process.env.GITHUB_TOKEN ? 'ada' : 'TIDAK ADA — cek id skill bisa gagal karena batas GitHub 60/jam'}`);
console.log('='.repeat(72));

for (const [nama, berkas, batas, argsTambahan] of GATE) {
  const mulai = Date.now();
  let keluaran = '', kode = 0, lewat = false;
  try {
    keluaran = execFileSync(process.execPath, [path.join('tools', berkas), ...(argsTambahan || [])], {
      cwd: AKAR, encoding: 'utf8', timeout: batas * 1000, stdio: 'pipe',
      env: { ...process.env }, /* jangan menimpa env: SESSION_DIR tiruan pernah bikin uji arena flaky */
    });
  } catch (e) {
    kode = typeof e.status === 'number' ? e.status : 1;
    lewat = e.killed === true || e.signal === 'SIGTERM';
    keluaran = String(e.stdout || '') + String(e.stderr || '');
  }
  const detik = ((Date.now() - mulai) / 1000).toFixed(1);
  const angka = bacaAngka(keluaran);

  let status;
  if (lewat) status = 'TIMEOUT';
  else if ((/DILEWATI/.test(keluaran)) && kode === 0) status = 'DILEWATI';
  else if (kode !== 0) status = 'GAGAL';
  else if (angka && angka.gagal > 0) status = 'GAGAL';
  else if (!angka) status = 'TANPA ANGKA';
  else status = 'LULUS';

  /* simpan baris kegagalan supaya kelakian (flaky) bisa langsung ditunjuk,
     bukan cuma "1 gagal" tanpa nama pemeriksaan */
  const rincianGagal = (keluaran.match(/^.*❌.*$/gm) || []).slice(0, 3).map((t) => t.trim());
  hasil.push({
    nama, berkas, status, detik, rincianGagal,
    label: status === 'DILEWATI'
      ? ((keluaran.match(/DILEWATI[^\n]*/) || [])[0] || 'dilewati').replace(/\s+/g, ' ').slice(0, 80)
      : (angka ? angka.label : (lewat ? `> ${batas} dtk` : 'ringkasan tidak dikenali')),
  });
  console.log(` ${status.padEnd(11)} ${nama.padEnd(20)} ${String(detik).padStart(6)} dtk  ${hasil[hasil.length - 1].label}`);
  if (status === 'GAGAL' && rincianGagal.length) {
    for (const baris of rincianGagal) console.log(`             ↳ ${baris.slice(0, 150)}`);
  }
}

const gagal = hasil.filter((h) => ['GAGAL', 'TIMEOUT', 'TANPA ANGKA'].includes(h.status));
const dilewati = hasil.filter((h) => h.status === 'DILEWATI');

console.log('='.repeat(72));
console.log(` LULUS ${hasil.length - gagal.length - dilewati.length} · GAGAL ${gagal.length} · DILEWATI ${dilewati.length} · total ${hasil.length} skrip`);
if (gagal.length) {
  console.log('');
  console.log(' Yang perlu diperbaiki:');
  for (const g of gagal) console.log(`   • ${g.nama} (${g.berkas}) — ${g.status}: ${g.label}`);
}
if (dilewati.length) {
  console.log(' Dilewati karena syaratnya tidak ada (bukan lulus):');
  for (const d of dilewati) console.log(`   • ${d.nama} — ${d.label}`);
}
console.log('='.repeat(72));
process.exit(gagal.length ? 1 : 0);
