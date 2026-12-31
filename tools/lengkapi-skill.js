'use strict';
/* ============================================================================
 * LENGKAPI SKILL HERMES — memasang SEMUA skill opsional di katalog resmi.
 *
 *   npm run lengkapi:skill                 # pasang semua yang belum ada
 *   npm run lengkapi:skill -- --batas 40   # pasang maksimal 40 (bisa diulang)
 *   npm run lengkapi:skill -- --kategori research
 *   npm run lengkapi:skill -- --daftar     # hanya tampilkan keadaan, tidak pasang
 *
 * Sumber kebenaran: hermes-pack/katalog-resmi.json lewat lib/katalog-hermes.js
 * (185 skill: 43 bundled + 142 opsional). Id sudah diverifikasi
 * `tools/cek-id-skill.js` → 142/142 dikenali Hermes.
 *
 * Skrip ini RAMAH ULANG: yang sudah terpasang dilewati, jadi aman dijalankan
 * berkali-kali. Hasil ditulis ke hermes-pack/hasil-lengkapi-skill.json (rekap resmi tetap
di hasil-pasang-skill.json, dibangun ulang oleh tools/rekap-pasang-skill.js).
 *
 *   npm run lengkapi:skill -- --tarball   # cara PASTI: ambil tarball repo resmi
 *
 * Kenapa ada --tarball: `hermes skills install` mengambil bundel per-skill dari
 * registry; untuk 25 skill, registry membalas "Could not fetch" walaupun id-nya
 * benar (berkasnya ada). Tarball resmi (codeload, sekali unduh) berisi SELURUH
 * 142 skill opsional, jadi mode ini menyalin folder skill langsung ke
 * $HERMES_HOME/skills — symlink & berkas >3 MB dilewati — lalu tetap
 * dibuktikan lewat `hermes skills list`.
 *
 * Butuh `hermes` di PATH. GITHUB_TOKEN tidak wajib (mode tarball tidak memakai
 * GitHub API, jadi tidak terkena batas 60/jam).
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
const katalog = require(path.join(AKAR, 'lib', 'katalog-hermes'));

const arg = process.argv.slice(2);
const ambilArg = (nama, bawaan) => {
  const i = arg.indexOf(nama);
  return i >= 0 ? (arg[i + 1] || bawaan) : bawaan;
};
const BATAS = Number(ambilArg('--batas', 0)) || 0;
const KATEGORI = ambilArg('--kategori', '');
const HANYA_DAFTAR = arg.includes('--daftar');
const PAKAI_TARBALL = arg.includes('--tarball');
const BERKAS_HASIL = path.join(AKAR, 'hermes-pack', 'hasil-lengkapi-skill.json');
const TAR_URL = 'https://codeload.github.com/NousResearch/hermes-agent/tar.gz/refs/heads/main';
const BATAS_BERKAS = 3 * 1024 * 1024;

function adaPerintah(nama) {
  try { execFileSync(nama, ['--version'], { stdio: 'pipe', timeout: 30000 }); return true; } catch (_) { return false; }
}

/** daftar skill yang sudah terpasang menurut hermes (parse tabel teks) */
function terpasang() {
  let keluaran = '';
  try {
    keluaran = execFileSync('hermes', ['skills', 'list'], { encoding: 'utf8', stdio: 'pipe', timeout: 120000 });
  } catch (e) { keluaran = String((e.stdout || '') + (e.stderr || '')); }
  const nama = new Set();
  for (const baris of keluaran.split('\n')) {
    if (!baris.includes('│')) continue;
    const sel = baris.split('│').map((s) => s.trim());
    if (sel.length < 6) continue;
    const n = sel[1];
    if (!n || /^name$/i.test(n) || /^─+$/.test(n)) continue;
    nama.add(n);
  }
  return nama;
}


/* ---------------------------------------------------------------------------
 * MODE TARBALL — sumber yang pasti, tanpa GitHub API.
 * ------------------------------------------------------------------------- */
function rumahSkills() {
  return path.join(process.env.HERMES_HOME || require('os').homedir() + '/.hermes', 'skills');
}

function unduhTarball(tujuan) {
  fs.mkdirSync(path.dirname(tujuan), { recursive: true });
  if (fs.existsSync(tujuan) && fs.statSync(tujuan).size > 1024 * 1024) return tujuan;
  console.log(`   mengunduh tarball resmi → ${tujuan} (±120 MB, sekali saja)`);
  execFileSync('curl', ['-sL', '--max-time', '600', '-o', tujuan, TAR_URL], { stdio: 'pipe', timeout: 620000 });
  const ukuran = fs.existsSync(tujuan) ? fs.statSync(tujuan).size : 0;
  if (ukuran < 1024 * 1024) throw new Error(`tarball gagal diunduh (${ukuran} byte)`);
  return tujuan;
}

/** salin satu folder skill, lewati symlink & berkas besar */
function salinSkill(dari, ke) {
  let berkas = 0, lewat = 0;
  const jelajah = (src, dst) => {
    for (const nama of fs.readdirSync(src)) {
      const asal = path.join(src, nama);
      const st = fs.lstatSync(asal);
      if (st.isSymbolicLink()) { lewat += 1; continue; }
      if (st.isDirectory()) { fs.mkdirSync(path.join(dst, nama), { recursive: true }); jelajah(asal, path.join(dst, nama)); continue; }
      if (st.size > BATAS_BERKAS) { lewat += 1; continue; }
      fs.mkdirSync(path.dirname(path.join(dst, nama)), { recursive: true });
      fs.copyFileSync(asal, path.join(dst, nama));
      berkas += 1;
    }
  };
  fs.mkdirSync(ke, { recursive: true });
  jelajah(dari, ke);
  return { berkas, lewat };
}

function pasangDariTarball() {
  const target = katalog.semuaSkill().filter((s) => s.jenis !== 'bundled')
    .filter((s) => !KATEGORI || s.kategori === KATEGORI);
  const tar = unduhTarball('/tmp/hermes-agent-main.tar.gz');
  const akarEkstrak = '/tmp/hermes-agent-ekstrak';
  fs.mkdirSync(akarEkstrak, { recursive: true });
  if (!fs.existsSync(path.join(akarEkstrak, 'optional-skills'))) {
    execFileSync('tar', ['-xzf', tar, '-C', akarEkstrak, '--strip-components=1', '--wildcards', '*/optional-skills/*'],
      { stdio: 'pipe', timeout: 300000 });
  }
  const sumberAkar = path.join(akarEkstrak, 'optional-skills');
  if (!fs.existsSync(sumberAkar)) throw new Error('folder optional-skills tidak ada di tarball');

  const hasil = { dipasang: [], tidakAda: [], gagal: [] };
  for (const s of target) {
    const kandidat = [
      path.join(sumberAkar, s.kategori, s.sub || '', s.nama),
      path.join(sumberAkar, s.kategori, s.nama),
    ];
    const sumber = kandidat.find((d) => fs.existsSync(path.join(d, 'SKILL.md')));
    if (!sumber) { hasil.tidakAda.push(s.id_resmi || s.id); continue; }
    const tujuan = path.join(rumahSkills(), s.kategori, s.nama);
    try {
      if (fs.existsSync(path.join(tujuan, 'SKILL.md'))) { hasil.dipasang.push(s.id_resmi || s.id); continue; }
      const r = salinSkill(sumber, tujuan);
      hasil.dipasang.push(`${s.id_resmi || s.id} (${r.berkas} berkas${r.lewat ? `, ${r.lewat} dilewati` : ''})`);
    } catch (e) {
      hasil.gagal.push(`${s.id_resmi || s.id}: ${e.message}`);
    }
  }
  return hasil;
}

function pasang(idResmi, nama) {
  const t0 = Date.now();
  try {
    /* --yes WAJIB: tanpa itu hermes menanyakan "Install 'x'? [y/N]" dan
       stdout yang tertutup membuat semuanya otomatis dibatalkan. */
    const keluaran = execFileSync('hermes', ['skills', 'install', `official/${idResmi}`, '--yes'], {
      encoding: 'utf8', stdio: 'pipe', timeout: 180000,
    });
    const ok = /install|installed|berhasil/i.test(keluaran) &&
      !/could not fetch/i.test(keluaran) &&
      !/installation cancelled/i.test(keluaran);
    return { ok, ms: Date.now() - t0, pesan: keluaran.trim().split('\n').slice(-2).join(' ').slice(0, 200) };
  } catch (e) {
    const pesan = String((e.stdout || '') + (e.stderr || '')).trim().replace(/\s+/g, ' ').slice(0, 200);
    return { ok: false, ms: Date.now() - t0, pesan: pesan || 'gagal tanpa pesan' };
  }
}

console.log('='.repeat(70));
console.log(' LENGKAPI SKILL HERMES');
console.log('='.repeat(70));

if (!adaPerintah('hermes')) {
  console.log('❌ `hermes` tidak ada di PATH. Pasang dulu: bash hermes-pack/pasang-hermes-ubuntu.sh');
  console.log('   (tanpa hermes, skrip ini tidak bisa memasang apa pun — bukan dilewati diam-diam)');
  process.exit(2);
}

const semua = katalog.semuaSkill();
const opsional = semua.filter((s) => s.jenis !== 'bundled' && (s.id_resmi || s.pasang));
const daftar = opsional.filter((s) => !KATEGORI || s.kategori === KATEGORI);
const sudah = terpasang();

console.log(`katalog   : ${semua.length} skill (${semua.filter((s) => s.jenis === 'bundled').length} bundled, ${opsional.length} opsional)`);
console.log(`terpasang : ${sudah.size} skill`);
if (KATEGORI) console.log(`kategori  : ${KATEGORI} (${daftar.length} skill)`);

const belum = daftar.filter((s) => !sudah.has(s.nama));
console.log(`belum     : ${belum.length} skill`);

if (HANYA_DAFTAR) {
  const per = {};
  for (const s of belum) per[s.kategori] = (per[s.kategori] || 0) + 1;
  console.log('\nBelum terpasang per kategori:');
  for (const [k, n] of Object.entries(per).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(3)}  ${k}`);
  process.exit(0);
}
if (!belum.length) {
  console.log('\n✅ Semua skill di katalog sudah terpasang. Tidak ada yang perlu dilakukan.');
  process.exit(0);
}

const target = BATAS ? belum.slice(0, BATAS) : belum;

/* ---- mode tarball: sumber pasti, tanpa registry & tanpa batas GitHub ---- */
if (PAKAI_TARBALL) {
  console.log(`\n[mode tarball] memasang ${target.length} skill dari tarball resmi...`);
  let r;
  try { r = pasangDariTarball(); }
  catch (e) { console.log(`❌ ${e.message}`); process.exit(1); }
  const sesudahTar = terpasang();
  const hasilTar = {
    waktu: new Date().toISOString(),
    mode: 'tarball',
    katalog: semua.length,
    opsional: opsional.length,
    terpasang_sebelum: sudah.size,
    dicoba: target.length,
    terpasang_baru: r.dipasang.length,
    gagal: r.gagal.length,
    yang_gagal: r.gagal.slice(0, 20),
    tidak_ada_di_tarball: r.tidakAda,
    total_terpasang: sesudahTar.size,
    catatan: 'dipasang dari tarball resmi (codeload) — bukti dihitung ulang lewat hermes skills list',
  };
  let lamaTar = {};
  try { lamaTar = JSON.parse(fs.readFileSync(BERKAS_HASIL, 'utf8')); } catch (_) {}
  hasilTar.riwayat = [...(Array.isArray(lamaTar.riwayat) ? lamaTar.riwayat : []), {
    waktu: hasilTar.waktu, mode: 'tarball', dicoba: target.length, baru: r.dipasang.length, gagal: r.gagal.length,
  }].slice(-10);
  fs.writeFileSync(BERKAS_HASIL, JSON.stringify(hasilTar, null, 1));

  console.log('='.repeat(70));
  console.log(` dipasang       : ${r.dipasang.length}`);
  console.log(` tidak ada      : ${r.tidakAda.length}${r.tidakAda.length ? ' → ' + r.tidakAda.slice(0, 5).join(', ') : ''}`);
  console.log(` gagal salin    : ${r.gagal.length}${r.gagal.length ? ' → ' + r.gagal.slice(0, 3).join(' | ') : ''}`);
  console.log(` total terpasang: ${sesudahTar.size} skill (sebelum ${sudah.size})`);
  console.log('='.repeat(70));
  process.exit(r.gagal.length && !r.dipasang.length ? 1 : 0);
}

console.log(`\nMemasang ${target.length} skill...\n`);

const berhasil = [];
const gagal = [];
for (let i = 0; i < target.length; i++) {
  const s = target[i];
  const id = s.id_resmi || String(s.pasang || '').replace(/^.*install\s+official\//, '');
  process.stdout.write(`\r  ${String(i + 1).padStart(3)}/${target.length}  ${s.nama.padEnd(38).slice(0, 38)}`);
  const r = pasang(id, s.nama);
  if (r.ok) berhasil.push({ nama: s.nama, kategori: s.kategori, id, ms: r.ms });
  else gagal.push({ nama: s.nama, kategori: s.kategori, id, pesan: r.pesan });
}
process.stdout.write('\n');

/* simpan hasil (juga dipakai panel/admin) */
let hasilLama = {};
try { hasilLama = JSON.parse(fs.readFileSync(BERKAS_HASIL, 'utf8')); } catch (_) {}
const hasil = {
  waktu: new Date().toISOString(),
  katalog: semua.length,
  opsional: opsional.length,
  terpasang_sebelum: sudah.size,
  dicoba: target.length,
  terpasang_baru: berhasil.length,
  gagal: gagal.length,
  yang_gagal: gagal.slice(0, 20),
  catatan: BATAS ? `dijalankan dengan --batas ${BATAS}; ulangi untuk melanjutkan` : 'jalankan penuh',
  riwayat: [...(Array.isArray(hasilLama.riwayat) ? hasilLama.riwayat : []), {
    waktu: new Date().toISOString(), dicoba: target.length, baru: berhasil.length, gagal: gagal.length,
  }].slice(-10),
};
fs.writeFileSync(BERKAS_HASIL, JSON.stringify(hasil, null, 1));

const sesudah = terpasang();
console.log('='.repeat(70));
console.log(` terpasang baru : ${berhasil.length}`);
console.log(` gagal          : ${gagal.length}`);
console.log(` total terpasang: ${sesudah.size} skill (sebelum ${sudah.size})`);
if (gagal.length) {
  console.log('\n Yang gagal (5 pertama):');
  for (const g of gagal.slice(0, 5)) console.log(`   • ${g.nama} — ${g.pesan}`);
  console.log(' Jalankan ulang perintah yang sama untuk mencoba lagi (yang sudah ada dilewati).');
}
console.log('='.repeat(70));
process.exit(gagal.length && !berhasil.length ? 1 : 0);
