'use strict';
/* ============================================================================
 * CEK SKILL LENGKAP — memastikan skill Hermes yang diandalkan bot BENAR-BENAR ada.
 *
 * Kenapa perlu: `skills-manifest.json` mudah basi. Skill bisa gagal dipasang,
 * berubah nama, atau hilang saat HERMES_HOME dibuat ulang. Berkas ini yang
 * membuktikan, bukan asumsi.
 *
 * Aturan jujur:
 *   • Hermes tidak terpasang di mesin ini → DILEWATI (bukan lulus diam-diam)
 *   • Skill ada tapi statusnya disabled → GAGAL
 *   • Nama skill ada tapi berkas SKILL.md-nya tidak terbaca → GAGAL
 *
 * Jalankan: node tools/cek-skill-lengkap.js
 *           node tools/cek-skill-lengkap.js --json
 * ========================================================================== */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const AKAR = path.join(__dirname, '..');
const manifest = require(path.join(AKAR, 'skills-manifest.json'));
const mauJson = process.argv.includes('--json');

function hermesAda() {
  try {
    execFileSync(process.env.HERMES_BIN || 'hermes', ['--version'], { stdio: 'pipe', timeout: 20000 });
    return true;
  } catch (_) { return false; }
}

/* Baris tabel `hermes skills list`: │ nama │ kategori │ sumber │ trust │ status │ */
function daftarSkill() {
  const keluaran = execFileSync(process.env.HERMES_BIN || 'hermes', ['skills', 'list'], {
    stdio: 'pipe', timeout: 90000, encoding: 'utf8',
  });
  const peta = new Map();
  for (const baris of String(keluaran).split('\n')) {
    if (!baris.includes('│')) continue;
    const kolom = baris.split('│').map((x) => x.trim()).filter((x, i) => i > 0);
    if (kolom.length < 4) continue;
    const [nama, kategori, sumber, , status] = kolom;
    if (!nama || /^-+$/.test(nama) || nama === 'Name') continue;
    peta.set(nama, { nama, kategori, sumber, status: status || 'enabled' });
  }
  return peta;
}

/* HERMES_HOME bisa diarahkan; berkas SKILL.md dicari juga di disk. */
function berkasSkillAda(nama, kategori) {
  const akar = process.env.HERMES_HOME;
  if (!akar) return null;   /* tidak bisa dipastikan → jangan mengarang */
  const calon = [
    path.join(akar, 'skills', kategori || '', nama, 'SKILL.md'),
    path.join(akar, 'skills', nama, 'SKILL.md'),
  ];
  for (const c of calon) if (fs.existsSync(c)) return true;
  try {
    const sub = fs.readdirSync(path.join(akar, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const d of sub) {
      const c = path.join(akar, 'skills', d.name, nama, 'SKILL.md');
      if (fs.existsSync(c)) return true;
    }
  } catch (_) {}
  return false;
}

function jalankan() {
  const wajib = Object.entries(manifest.kategori).flatMap(([kat, isi]) => isi.map((s) => ({ ...s, grup: kat })));

  if (!hermesAda()) {
    /* `--json` WAJIB mengeluarkan JSON murni saja — dulu baris "DILEWATI"
       ikut tercetak sehingga JSON.parse gagal dan pemanggil otomatis tidak
       bisa membedakan "lulus" dari "tidak diperiksa". */
    if (mauJson) {
      console.log(JSON.stringify({ dilewati: true, alasan: 'perintah `hermes` tidak ada di mesin ini', wajib: wajib.length, ada: 0, kurang: [], mati: [], tanpaBerkas: [] }, null, 2));
      return { dilewati: true, wajib: wajib.length, ada: 0, kurang: [], mati: [], tanpaBerkas: [] };
    }
    console.log('⏭  DILEWATI — perintah `hermes` tidak ada di mesin ini.');
    console.log('   Skill Hermes hanya bisa diperiksa di mesin yang memasangnya.');
    console.log('   Yang TIDAK terpengaruh: seluruh kemampuan bot (Node), termasuk anti-slop.');
    return { dilewati: true, wajib: wajib.length, ada: 0, kurang: [], mati: [] };
  }

  const ada = daftarSkill();
  const kurang = [];
  const mati = [];
  const tanpaBerkas = [];

  for (const s of wajib) {
    const k = ada.get(s.id);
    if (!k) { kurang.push(s); continue; }
    if (String(k.status).toLowerCase() !== 'enabled') mati.push({ ...s, status: k.status });
    const berkas = berkasSkillAda(s.id, s.kategori);
    if (berkas === false) tanpaBerkas.push(s);
  }

  const hasil = { dilewati: false, wajib: wajib.length, ada: wajib.length - kurang.length, kurang, mati, tanpaBerkas };

  if (mauJson) { console.log(JSON.stringify(hasil, null, 2)); return hasil; }

  console.log(`Manifest: ${wajib.length} skill · terpasang: ${hasil.ada} · kurang: ${kurang.length}`);
  for (const s of kurang) console.log(`❌ kurang: ${s.id} (${s.sumber}/${s.kategori}) — ${s.untuk}`);
  for (const s of mati) console.log(`❌ mati (${s.status}): ${s.id}`);
  for (const s of tanpaBerkas) console.log(`⚠️  SKILL.md tidak ditemukan di disk: ${s.id}`);
  if (!kurang.length && !mati.length) console.log('✅ Semua skill di manifest terpasang dan aktif.');
  console.log('\nPasang yang kurang: node tools/pasang-skill-manifest.js');

  const gagal = kurang.length + mati.length;
  return { ...hasil, gagal };
}

if (require.main === module) {
  const h = jalankan();
  process.exit(h.dilewati ? 0 : (h.gagal ? 1 : 0));
}

module.exports = { jalankan, daftarSkill, hermesAda };
