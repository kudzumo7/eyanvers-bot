'use strict';
/* ============================================================================
 * CEK HERMES — diagnosa "kenapa Hermes tidak aktif", dengan bukti.
 *
 *   npm run cek:hermes            # periksa saja
 *   npm run cek:hermes -- --nyata # + kirim satu prompt sungguhan ke Hermes
 *
 * Yang diperiksa (semua dibuktikan, bukan ditebak):
 *   1. biner `hermes` ada di PATH? versinya berapa?
 *   2. mode yang dipakai bot: HTTP (HERMES_URL) atau CLI (`hermes -z`)
 *   3. model & provider yang dipakai Hermes
 *   4. jumlah skill terpasang (dan berapa yang belum dari katalog 142)
 *   5. apakah provider `hermes` dianggap siap oleh lib/kolektif
 *   6. (--nyata) satu prompt benar-benar dijawab
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
const arg = process.argv.slice(2);
const NYATA = arg.includes('--nyata');

let lulus = 0, gagal = 0;
const cek = (nama, ok, ket = '') => {
  if (ok) lulus += 1; else gagal += 1;
  console.log(`${ok ? '✅' : '❌'} ${nama}${ket ? ' — ' + ket : ''}`);
};
const info = (teks) => console.log(`   ${teks}`);

function jalan(args, timeout = 60000) {
  try {
    return { ok: true, out: execFileSync('hermes', args, { encoding: 'utf8', stdio: 'pipe', timeout }) };
  } catch (e) {
    return { ok: false, out: String((e.stdout || '') + (e.stderr || '')).trim() };
  }
}

console.log('='.repeat(70));
console.log(' CEK HERMES — kenapa aktif / tidak aktif');
console.log('='.repeat(70));

/* 1. biner */
const versi = jalan(['--version'], 30000);
cek('biner `hermes` ada di PATH', versi.ok, versi.ok ? versi.out.split('\n')[0].trim() : 'tidak ditemukan — pasang: bash hermes-pack/pasang-hermes-ubuntu.sh');
if (!versi.ok) {
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(1);
}

/* 2. mode */
const hermesLib = require(path.join(AKAR, 'lib', 'hermes'));
const mode = hermesLib.mode();
cek('mode provider Hermes terdeteksi', !!mode, mode === 'http' ? 'HTTP (HERMES_URL)' : mode === 'cli' ? 'CLI (`hermes -z`)' : 'tidak aktif');
if (!mode) {
  info('Perbaiki salah satu: (a) isi HERMES_URL + jalankan `hermes gateway`,');
  info('atau (b) pastikan `hermes` ada di PATH dan HERMES_CLI tidak diset 0.');
}

/* 3. model & provider */
const model = jalan(['config', 'get', 'model'], 30000);
const provider = jalan(['config', 'get', 'provider'], 30000);
const modelDipakai = /not set/i.test(model.out) || !model.out.trim() ? '(belum diset — pakai -m saat dipanggil)' : model.out.trim();
info(`model Hermes   : ${modelDipakai}`);
info(`provider Hermes: ${/not set/i.test(provider.out) || !provider.out.trim() ? '(auto)' : provider.out.trim()}`);
info(`model CLI bot  : ${String(process.env.HERMES_CLI_MODEL || 'liquid/lfm-3-1.7b:free')}`);

/* 4. skill */
const daftarSkill = jalan(['skills', 'list'], 120000);
const ringkas = (daftarSkill.out.match(/(\d+) hub-installed/i) || [])[1];
const terpasang = Number(ringkas || 0);
cek('skill Hermes terpasang', terpasang > 0, `${terpasang} skill`);
let katalog = null;
try {
  katalog = require(path.join(AKAR, 'lib', 'katalog-hermes')).semuaSkill();
} catch (_) {}
if (katalog) {
  const opsional = katalog.filter((s) => s.jenis !== 'bundled').length;
  const sisa = Math.max(0, opsional - terpasang);
  info(`katalog        : ${katalog.length} skill (${opsional} opsional) → belum terpasang ${sisa}`);
  if (sisa > 0) info('lengkapi       : npm run lengkapi:skill   (butuh GITHUB_TOKEN bila kena batas)');
}

/* 5. kesiapan di bot */
const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
const ai = require(path.join(AKAR, 'lib', 'ai'));
const siap = kolektif.daftarTersedia(ai.penyedia);
cek('provider `hermes` dianggap siap oleh bot', siap.includes('hermes'),
  siap.length ? `siap: ${siap.join(', ')}` : 'tidak ada penyedia siap sama sekali');

/* 6. uji nyata */
if (NYATA) {
  const t0 = Date.now();
  hermesLib.chat([{ role: 'user', content: 'Balas satu kata saja: siap' }], 64)
    .then((jawab) => {
      cek('Hermes menjawab prompt sungguhan', !!(jawab && jawab.trim()),
        jawab ? `"${String(jawab).trim().slice(0, 60)}" · ${Date.now() - t0} ms` : 'tidak menjawab');
      selesai();
    })
    .catch((e) => { cek('Hermes menjawab prompt sungguhan', false, String(e.message).slice(0, 80)); selesai(); });
} else {
  info('tambah --nyata untuk mengirim satu prompt sungguhan (memakai kuota)');
  selesai();
}

function selesai() {
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
}
