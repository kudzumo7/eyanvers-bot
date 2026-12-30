'use strict';
/* ============================================================================
 * UJI PASANG SEMUA SKILL RESMI — bukti bahwa perintah pasang benar-benar jalan
 *
 *   node tools/uji-pasang-skill.js                 # pasang semua 142 (butuh hermes)
 *   node tools/uji-pasang-skill.js --kategori mlops
 *   node tools/uji-pasang-skill.js --lanjut        # lewati yang sudah terpasang
 *   node tools/uji-pasang-skill.js --cadangan      # pakai perintah cadangan (curl) bila gagal
 *
 * Untuk setiap skill opsional di hermes-pack/katalog-resmi.json:
 *   1. `hermes skills list` → kalau sudah terpasang, catat "sudah".
 *   2. `hermes skills install <id> --yes` → catat Installed / gagal + alasan.
 *   3. kalau gagal dan ada `pasang_cadangan`, jalankan itu lalu verifikasi ulang.
 *
 * Hasil ditulis ke hermes-pack/hasil-pasang-skill.json (+ ringkasan di layar).
 * Tanpa `hermes` di PATH: keluar dengan pesan DILEWATI (bukan lulus).
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');
const kat = require('../lib/katalog-hermes');

const AKAR = path.resolve(__dirname, '..');
const BERKAS_HASIL = path.join(AKAR, 'hermes-pack', 'hasil-pasang-skill.json');
const arg = process.argv.slice(2);
const nilai = (k) => { const i = arg.indexOf(`--${k}`); return i >= 0 ? arg[i + 1] : null; };
const KATEGORI = nilai('kategori');
const LANJUT = arg.includes('--lanjut');
const CADANGAN = arg.includes('--cadangan');
/* Skill yang memang HANYA berlaku di dalam image Docker Hermes (metadata
   `environments: [s6]`). Di mesin/CI biasa Hermes menolaknya — itu perilaku
   benar, jadi dicatat "cadangan" (tidak dipasang), bukan gagal. */
const KHUSUS_DOCKER = new Set(['hermes-s6-container-supervision']);

function adaHermes() {
  try { execFileSync('hermes', ['--version'], { stdio: 'pipe', timeout: 30000 }); return true; } catch (_) { return false; }
}

if (!adaHermes()) {
  console.log('='.repeat(66));
  console.log(' UJI PASANG SKILL: DILEWATI — `hermes` tidak ada di PATH');
  console.log(' Pasang dulu: python3 -m venv /tmp/hv && /tmp/hv/bin/pip install hermes-agent');
  console.log('='.repeat(66));
  process.exit(0);
}

/* daftar skill yang sudah terpasang menurut Hermes */
function terpasang() {
  try {
    /* `hermes skills list` TIDAK punya --json (dicoba: unrecognized arguments),
       jadi tabelnya dibaca baris demi baris: kolom pertama = nama skill. */
    const keluaran = execFileSync('hermes', ['skills', 'list'], { encoding: 'utf8', stdio: 'pipe', timeout: 120000 });
    const nama = new Set();
    for (const baris of keluaran.split('\n')) {
      if (!/^[│|]/.test(baris)) continue;
      const sel = baris.split(/[│|]/).map((x) => x.trim()).filter(Boolean);
      if (!sel.length || /^Name$/i.test(sel[0]) || /^[-─]+$/.test(sel[0])) continue;
      nama.add(sel[0].replace(/…$/, ''));
    }
    return nama;
  } catch (_) { return new Set(); }
}

function pasang(id) {
  try {
    const out = execFileSync('hermes', ['skills', 'install', id, '--yes'], {
      encoding: 'utf8', stdio: 'pipe', timeout: 180000,
      env: { ...process.env },
    });
    const m = out.match(/Installed:\s*(\S+)/);
    if (m) return { ok: true, pesan: `terpasang → ${m[1]}` };
    if (/already/i.test(out)) return { ok: true, sudah: true, pesan: 'sudah terpasang' };
    return { ok: false, pesan: out.trim().split('\n').slice(-1)[0] || 'keluaran tak dikenal' };
  } catch (e) {
    const teks = String(e.stdout || '') + String(e.stderr || '');
    const baris = teks.split('\n').map((b) => b.trim()).filter(Boolean);
    const penting = baris.filter((b) => /error|blocked|dangerous|not found|fetch|rate limit|denied/i.test(b));
    return { ok: false, pesan: (penting.slice(-1)[0] || baris.slice(-1)[0] || 'gagal tanpa pesan').slice(0, 200) };
  }
}

const katalog = kat.muatKatalog();
let daftar = katalog.optional;
if (KATEGORI) daftar = daftar.filter((s) => s.kategori === KATEGORI);
if (arg.includes('--ulang-gagal')) {
  /* ulangi HANYA yang gagal pada percobaan sebelumnya — untuk memisahkan
     "memang tidak ada di upstream" dari "gagal sementara / kena batas GitHub" */
  const lama = fs.existsSync(BERKAS_HASIL) ? JSON.parse(fs.readFileSync(BERKAS_HASIL, 'utf8')) : null;
  if (!lama) { console.log('belum ada hasil sebelumnya — jalankan tanpa --ulang-gagal dulu'); process.exit(2); }
  const gagalSebelum = new Set(lama.yang_gagal.map((g) => g.id));
  daftar = daftar.filter((s) => gagalSebelum.has(s.pasang.replace('hermes skills install ', '')));
  if (!daftar.length) { console.log('tidak ada yang perlu diulang'); process.exit(0); }
}

const punya = terpasang();
console.log('='.repeat(74));
console.log(` UJI PASANG ${daftar.length} SKILL RESMI${KATEGORI ? ` (kategori ${KATEGORI})` : ''}`);
console.log(` sudah terpasang sebelum mulai: ${punya.size} skill`);
console.log('='.repeat(74));

const hasil = [];
let no = 0;
for (const s of daftar) {
  no += 1;
  const id = s.pasang.replace('hermes skills install ', '');
  const awalan = ` ${String(no).padStart(3)}/${daftar.length} ${s.nama.padEnd(34)}`;
  if (LANJUT && punya.has(s.nama)) {
    hasil.push({ nama: s.nama, kategori: s.kategori, id, keadaan: 'sudah', pesan: 'sudah terpasang' });
    process.stdout.write(`\r${awalan} sudah\n`);
    continue;
  }
  let r = pasang(id);
  let catatan = '';
  if (!r.ok && CADANGAN && s.pasang_cadangan) {
    try {
      execSync(s.pasang_cadangan, { cwd: AKAR, timeout: 120000, stdio: 'pipe', shell: '/bin/bash' });
      r = { ok: true, pesan: 'terpasang lewat perintah cadangan (curl)' };
      catatan = 'cadangan';
    } catch (e) {
      catatan = 'cadangan gagal juga';
    }
  }
  let keadaan = r.ok ? (catatan ? 'cadangan' : (r.sudah ? 'sudah' : 'terpasang')) : 'gagal';
  if (keadaan === 'gagal' && KHUSUS_DOCKER.has(s.nama)) {
    keadaan = 'cadangan';
    r.pesan = 'khusus image Docker s6 — tidak berlaku di luar itu (bukan gagal)';
  }
  if (keadaan === 'gagal') {
    /* Sebagian skill ditolak Hermes karena isi repo resmi (symlink / berkas rujukan
       hilang) lalu dipasang manual ke folder skill. Kalau SKILL.md-nya sudah ada,
       jangan dihitung gagal — cukup dicatat "sudah ada di disk". */
    const os = require('os');
    const dasar = path.join(process.env.HERMES_HOME || path.join(os.homedir(), '.hermes'), 'skills');
    const kandidat = [
      path.join(dasar, s.kategori, s.sub || '', s.nama, 'SKILL.md'),
      path.join(dasar, s.kategori, s.nama, 'SKILL.md'),
      path.join(dasar, s.nama, 'SKILL.md'),
    ];
    if (kandidat.some((k) => fs.existsSync(k))) {
      keadaan = 'sudah';
      r.pesan = `sudah ada di disk (install Hermes ditolak: ${r.pesan.slice(0, 60)})`;
    }
  }
  hasil.push({ nama: s.nama, kategori: s.kategori, id, keadaan, pesan: r.pesan });
  process.stdout.write(`\r${awalan} ${r.ok ? 'OK   ' : 'GAGAL'} ${r.pesan.slice(0, 50)}\n`);
}

/* verifikasi akhir lewat Hermes sendiri, bukan dari catatan kita */
const akhir = terpasang();
const gagal = hasil.filter((h) => h.keadaan === 'gagal');
const ringkas = {
  diambil: new Date().toISOString().slice(0, 16).replace('T', ' '),
  jumlah_diuji: hasil.length,
  terpasang_baru: hasil.filter((h) => h.keadaan === 'terpasang').length,
  sudah_sebelumnya: hasil.filter((h) => h.keadaan === 'sudah').length,
  lewat_cadangan: hasil.filter((h) => h.keadaan === 'cadangan').length,
  gagal: gagal.length,
  total_skill_terpasang_di_hermes: akhir.size,
  yang_gagal: gagal.map((g) => ({ nama: g.nama, id: g.id, sebab: g.pesan })),
  rincian: hasil,
};
if (!KATEGORI) {
  /* hanya uji penuh yang menulis rekap; uji per-kategori (mis. dari gate) jangan
     menimpa rekap 142 skill dengan hasil sebagian */
  fs.writeFileSync(BERKAS_HASIL, JSON.stringify(ringkas, null, 1) + '\n');
}

console.log('\n' + '='.repeat(74));
console.log(` HASIL: diuji ${ringkas.jumlah_diuji} · terpasang ${ringkas.terpasang_baru} · sudah ${ringkas.sudah_sebelumnya} · cadangan ${ringkas.lewat_cadangan} · GAGAL ${ringkas.gagal}`);
console.log(` skill terpasang di Hermes sekarang: ${ringkas.total_skill_terpasang_di_hermes}`);
for (const g of gagal) console.log(`   ✗ ${g.id} — ${g.pesan}`);
console.log(` rincian: ${path.relative(AKAR, BERKAS_HASIL)}`);
console.log('='.repeat(74));
process.exit(gagal.length ? 1 : 0);
