'use strict';
/* ============================================================================
 * CEK KATALOG PLUGIN — memastikan setiap klaim "terpasang" di
 * plugins-manifest.json bisa dibuktikan, dan setiap klaim "belum" tidak
 * diam-diam sudah ada.
 *
 * Yang diperiksa untuk tiap baris "terpasang":
 *   1. berkas plugin-nya benar-benar ada
 *   2. id-nya benar-benar terdaftar di ALAT (bukan hanya di dokumen)
 *   3. pustaka yang disebut bisa dimuat (bukan nama karangan)
 * Yang diperiksa untuk tiap baris "belum":
 *   4. id-nya TIDAK terdaftar sebagai alat — kalau sudah ada, katalognya basi
 *
 * Jalankan: node tools/cek-plugin.js  [--json]
 * Exit 0 = semua klaim cocok dengan kenyataan.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.join(__dirname, '..');
const mauJson = process.argv.includes('--json');

function bisaDimuat(nama) {
  if (!nama || nama === '-' || /^\(/.test(nama)) return null;   /* tidak ada pustaka */
  /* entri bisa berisi beberapa pustaka dipisah " + " */
  const daftar = String(nama).split('+').map((x) => x.trim()).filter(Boolean);
  const gagal = [];
  for (const d of daftar) {
    try { require.resolve(d); } catch (_) { gagal.push(d); }
  }
  return gagal.length ? gagal : null;
}

function jalankan() {
  const manifest = JSON.parse(fs.readFileSync(path.join(AKAR, 'plugins-manifest.json'), 'utf8'));
  const alat = require(path.join(AKAR, 'lib/agen/alat'));
  const masalah = [];

  for (const p of manifest.terpasang || []) {
    if (!fs.existsSync(path.join(AKAR, p.plugin))) {
      masalah.push(`${p.id}: berkas ${p.plugin} tidak ada`);
    }
    if (!alat.ALAT[p.id]) {
      masalah.push(`${p.id}: klaim terpasang, tetapi tidak terdaftar di ALAT`);
    } else if (!alat.ALAT[p.id].plugin && !p.inti) {
      /* Entri bertanda `inti: true` memang kemampuan dari kode inti
         (lib/agen/alat-tambahan.js), bukan berkas di plugins/. Tanpa tanda
         ini, kemampuan inti tidak boleh ditulis di daftar "terpasang". */
      masalah.push(`${p.id}: terdaftar tetapi bukan plugin (dari kode inti) — tandai "inti": true bila memang inti`);
    }
    const kurang = bisaDimuat(p.pustaka);
    if (kurang) masalah.push(`${p.id}: pustaka tidak bisa dimuat — ${kurang.join(', ')}`);
  }

  for (const b of manifest.belum || []) {
    if (b.id && alat.ALAT[b.id]) masalah.push(`${b.kemampuan}: ditulis "belum" padahal alatnya sudah terdaftar (${b.id})`);
  }

  const terpasangNyata = Object.keys(alat.ALAT).filter((k) => alat.ALAT[k].plugin).length;
  if (Number(manifest.ringkasan && manifest.ringkasan.terpasang) !== terpasangNyata) {
    masalah.push(`ringkasan.terpasang ${manifest.ringkasan && manifest.ringkasan.terpasang} ≠ nyata ${terpasangNyata}`);
  }
  const totalNyata = Object.keys(alat.ALAT).length;
  if (Number(manifest.ringkasan && manifest.ringkasan.alat_total) !== totalNyata) {
    masalah.push(`ringkasan.alat_total ${manifest.ringkasan && manifest.ringkasan.alat_total} ≠ nyata ${totalNyata}`);
  }

  const hasil = { ok: masalah.length === 0, terpasang: terpasangNyata, total: totalNyata, belum: (manifest.belum || []).length, masalah };
  if (mauJson) { console.log(JSON.stringify(hasil, null, 2)); return hasil; }

  console.log(`Katalog plugin: ${terpasangNyata} terpasang · ${totalNyata} alat total · ${hasil.belum} belum siap`);
  /* Baris ringkas yang bisa dibaca gate (dan manusia): klaim yang diperiksa
     dihitung sebagai uji lulus/gagal, bukan sekadar "selesai". */
  const diperiksa = (manifest.terpasang || []).length + (manifest.belum || []).length + 2;
  console.log(`LULUS ${Math.max(0, diperiksa - masalah.length)} · GAGAL ${masalah.length}`);
  if (hasil.ok) console.log('✅ Semua klaim cocok dengan kenyataan.');
  else {
    console.log('❌ Klaim yang tidak cocok:');
    for (const m of masalah) console.log('   • ' + m);
  }
  return hasil;
}

if (require.main === module) process.exit(jalankan().ok ? 0 : 1);

module.exports = { jalankan };
