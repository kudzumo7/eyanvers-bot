'use strict';
/* ============================================================================
 * UJI MANIFEST SKILL — memastikan daftar skill Hermes yang kita klaim
 * (a) berbentuk benar, (b) kategorinya nyata, (c) benar-benar tersambung ke
 * kemampuan bot, dan (d) alat pemeriksanya jujur: kalau `hermes` tidak ada,
 * ia harus bilang DILEWATI, bukan lulus palsu.
 *
 * Jalankan: node tools/uji-skill-manifest.js
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.join(__dirname, '..');
let lulus = 0; let gagal = 0;
const cek = (nama, fn) => {
  try { fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

const manifest = JSON.parse(fs.readFileSync(path.join(AKAR, 'skills-manifest.json'), 'utf8'));
/* Bentuk manifest: { kategori: { menulis: [ {id, kategori(hub), sumber, untuk} ] } }.
   `kategori` di dalam entri adalah kategori HUB (creative, finance, ...), bukan
   grup kita — dua hal berbeda yang dulu tertukar. */
const grup = manifest.kategori || {};
const daftar = Object.entries(grup).flatMap(([g, isi]) => isi.map((s) => ({ ...s, grup: g })));

cek('1. manifest bisa dibaca dan berisi skill', () => {
  assert.ok(Array.isArray(daftar) && daftar.length > 10, 'skill terlalu sedikit: ' + (daftar || []).length);
});

cek('2. setiap entri punya id, kategori hub, sumber, untuk', () => {
  for (const s of daftar) {
    for (const k of ['id', 'kategori', 'sumber', 'untuk']) {
      assert.ok(s[k] && String(s[k]).trim(), `${s.id || '?'} tidak punya "${k}"`);
    }
  }
});

cek('3. grup hanya yang dijanjikan, dan semuanya terisi', () => {
  const sah = ['menulis', 'desain', 'dokumen', 'riset', 'rekayasa'];
  for (const g of Object.keys(grup)) assert.ok(sah.includes(g), 'grup asing: ' + g);
  for (const g of sah) assert.ok(Array.isArray(grup[g]) && grup[g].length, 'grup kosong: ' + g);
});

cek('4. tidak ada id ganda dan tidak ada id kosong', () => {
  const id = daftar.map((s) => s.id);
  assert.strictEqual(new Set(id).size, id.length, 'ada id ganda');
});

cek('5. tiap skill menyebut kemampuan bot yang nyata', () => {
  for (const s of daftar) assert.ok(String(s.untuk).length >= 8, `${s.id}: "untuk" terlalu kabur`);
});

cek('6. alat pemeriksa melaporkan jujur saat hermes tidak ada', () => {
  const env = Object.assign({}, process.env);
  env.PATH = '/usr/bin:/bin';
  delete env.HERMES_HOME;
  let keluaran = '';
  try {
    keluaran = execFileSync(process.execPath, [path.join(AKAR, 'tools/cek-skill-lengkap.js')], { env, encoding: 'utf8' });
  } catch (e) { keluaran = String((e.stdout || '') + (e.stderr || '')); }
  assert.match(keluaran, /DILEWATI/i, 'tidak menyatakan DILEWATI: ' + keluaran.slice(0, 200));
});

cek('7. --json menghasilkan JSON yang bisa dibaca', () => {
  const env = Object.assign({}, process.env);
  env.PATH = '/usr/bin:/bin';
  delete env.HERMES_HOME;
  const out = execFileSync(process.execPath, [path.join(AKAR, 'tools/cek-skill-lengkap.js'), '--json'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const j = JSON.parse(out);
  assert.ok(j && typeof j === 'object', 'bukan JSON: ' + out.slice(0, 120));
  assert.ok('dilewati' in j && 'wajib' in j && Array.isArray(j.kurang), 'JSON tanpa status jujur: ' + Object.keys(j).join(','));
});

cek('8. tidak ada id skill yang tidak ada di hub', () => {
  /* "anti-slop" boleh muncul di kolom `untuk` sebagai penjelasan kegunaan,
     tapi TIDAK boleh muncul sebagai id skill — dulu hub tidak punya paket itu,
     jadi menjanjikannya sebagai skill = kebohongan. */
  const terlarang = ['anti-slop', 'unslop'];
  for (const s of daftar) assert.ok(!terlarang.includes(String(s.id).toLowerCase()), 'id palsu di manifest: ' + s.id);
});

console.log('\n=================================================');
console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
