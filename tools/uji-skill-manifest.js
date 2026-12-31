'use strict';
/* ============================================================================
 * UJI MANIFEST SKILL — memastikan daftar skill yang kita klaim
 *   (a) berbentuk benar, (b) dibangkitkan dari disk (bukan diketik tangan),
 *   (c) jumlahnya sama dengan yang tertulis, dan (d) alat pemeriksanya jujur:
 *       kalau `hermes` tidak ada, ia bilang DILEWATI, bukan lulus palsu.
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
/* Bentuk manifest: { jumlah, sumber, kategori: { <kategori>: [ {id, kategori, sumber, untuk} ] } }
   `kategori` di dalam entri adalah folder kategori Hermes tempat skill dipasang. */
const grup = manifest.kategori || {};
const daftar = Object.entries(grup).flatMap(([g, isi]) => isi.map((s) => ({ ...s, grup: g })));

cek('1. manifest bisa dibaca dan berisi banyak skill', () => {
  assert.ok(Array.isArray(daftar) && daftar.length > 0, 'manifest kosong');
  assert.ok(manifest.catatan && /DIBANGKITKAN/.test(manifest.catatan), 'tidak menyatakan dibangkitkan dari disk');
});

cek('2. jumlah tertulis = jumlah entri sebenarnya', () => {
  assert.strictEqual(manifest.jumlah, daftar.length, `tertulis ${manifest.jumlah}, nyata ${daftar.length}`);
});

cek('3. setiap entri punya id, kategori, sumber, untuk', () => {
  for (const s of daftar) {
    for (const k of ['id', 'kategori', 'sumber', 'untuk']) {
      assert.ok(String(s[k] || '').trim(), `${s.id || '?'} tidak punya "${k}"`);
    }
  }
});

cek('4. tidak ada id ganda', () => {
  const id = daftar.map((s) => s.id.toLowerCase());
  assert.strictEqual(new Set(id).size, id.length, 'ada id ganda');
});

cek('5. kategori di entri cocok dengan grupnya', () => {
  for (const s of daftar) assert.strictEqual(s.kategori, s.grup, `${s.id}: kategori ${s.kategori} ≠ grup ${s.grup}`);
});

cek('6. sumber hanya yang dikenal', () => {
  for (const s of daftar) assert.ok(['official', 'hub', 'lokal'].includes(s.sumber), `sumber asing: ${s.sumber} (${s.id})`);
  const jumlahSumber = Object.values(manifest.sumber || {}).reduce((a, b) => a + b, 0);
  assert.strictEqual(jumlahSumber, daftar.length, 'ringkasan sumber tidak cocok dengan isi');
});

cek('7. kemampuan inti bot tercakup', () => {
  const semua = daftar.map((s) => s.id).join(' ');
  for (const wajib of ['simple-english', 'auteur', 'excel-author', 'scrapling', 'pr-lens']) {
    assert.ok(semua.includes(wajib), 'skill inti hilang dari manifest: ' + wajib);
  }
});

cek('8. tidak ada id skill yang tidak ada di hub', () => {
  const terlarang = ['anti-slop', 'unslop'];
  for (const s of daftar) assert.ok(!terlarang.includes(String(s.id).toLowerCase()), 'id palsu: ' + s.id);
});

cek('9. alat pemeriksa melaporkan jujur saat hermes tidak ada', () => {
  const env = Object.assign({}, process.env);
  env.PATH = '/usr/bin:/bin';
  delete env.HERMES_HOME;
  let keluaran = '';
  try {
    keluaran = execFileSync(process.execPath, [path.join(AKAR, 'tools/cek-skill-lengkap.js')], { env, encoding: 'utf8' });
  } catch (e) { keluaran = String((e.stdout || '') + (e.stderr || '')); }
  assert.match(keluaran, /DILEWATI/i, 'tidak menyatakan DILEWATI: ' + keluaran.slice(0, 160));
});

cek('10. --json mengeluarkan JSON murni', () => {
  const env = Object.assign({}, process.env);
  env.PATH = '/usr/bin:/bin';
  delete env.HERMES_HOME;
  const out = execFileSync(process.execPath, [path.join(AKAR, 'tools/cek-skill-lengkap.js'), '--json'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const j = JSON.parse(out);
  assert.ok('dilewati' in j && 'wajib' in j && Array.isArray(j.kurang), 'JSON tanpa status jujur');
});

cek('11. pembangkit manifest tidak mengarang saat folder kosong', () => {
  const g = require('./buat-skill-manifest').jalankan;
  const asli = process.env.HERMES_HOME;
  process.env.HERMES_HOME = require('os').tmpdir() + '/hermes-kosong-uji';
  const hasil = (() => {
    const log = console.error; console.error = () => {};
    try { return g(); } finally { console.error = log; }
  })();
  if (asli === undefined) delete process.env.HERMES_HOME; else process.env.HERMES_HOME = asli;
  assert.strictEqual(hasil.ok, false, 'mengaku berhasil padahal folder tidak ada');
  assert.strictEqual(hasil.jumlah, 0);
});

cek('12. pembaca frontmatter menangani deskripsi multiline', () => {
  const { bacaFrontmatter, ringkas } = require('./buat-skill-manifest');
  const fm = bacaFrontmatter('---\nname: x\nkategori: y\ndescription: >\n  baris satu\n  baris dua\n---\nisi');
  assert.strictEqual(fm.name, 'x');
  assert.match(fm.description, /baris satu baris dua/);
  assert.match(ringkas('Kalimat pertama. Kalimat kedua.'), /^Kalimat pertama\.$/);
});

console.log('\n=================================================');
console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
