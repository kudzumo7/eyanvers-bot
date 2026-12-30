'use strict';
/* ============================================================================
 * REKAP PASANG SKILL — bangun ulang hermes-pack/hasil-pasang-skill.json
 * dari keadaan nyata di folder skill Hermes (bukan dari catatan lama)
 *
 *   node tools/rekap-pasang-skill.js            # tulis rekap
 *   node tools/rekap-pasang-skill.js --kering   # hanya tampilkan
 *
 * Dipakai kalau uji pasang dijalankan per-kategori (yang tidak menulis rekap
 * penuh) atau kalau ingin memastikan angka laporan masih sesuai disk.
 *
 * Keadaan yang dicatat:
 *   terpasang  → SKILL.md ada di <HERMES_HOME>/skills/<kategori>/<nama>
 *   manual     → id itu dikenal sebagai penolakan Hermes (lihat SEBAB di bawah)
 *   cadangan   → id yang dipasang lewat perintah curl
 *   gagal      → tidak ada di disk
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const kat = require('../lib/katalog-hermes');

const AKAR = path.resolve(__dirname, '..');
const BERKAS = path.join(AKAR, 'hermes-pack', 'hasil-pasang-skill.json');
const KERING = process.argv.includes('--kering');
const DASAR = path.join(process.env.HERMES_HOME || path.join(os.homedir(), '.hermes'), 'skills');

/* skill yang ditolak `hermes install` karena ISI repo resmi (hasil diagnosa
   tools/diagnosa-skill-gagal.py) lalu dipasang manual */
const SEBAB = {
  'official/creative/anatomy': 'symlink di examples/arcade-cabinet',
  'official/creative/creative-ideation': 'symlink di references/methods',
  'official/creative/brag': 'SKILL.md menunjuk references/format.md yang tidak ada',
  'official/creative/meme-generation': 'SKILL.md menunjuk scripts/.cache yang tidak ada',
  'official/devops/hermes-s6-container-supervision': 'SKILL.md menunjuk scripts/run_tests.sh yang tidak ada',
  'official/finance/3-statement-model': 'SKILL.md menunjuk references/native-mcp.md yang tidak ada',
  'official/finance/comps-analysis': 'SKILL.md menunjuk examples/comps_example.xlsx yang tidak ada',
  'official/finance/dcf-model': 'SKILL.md menunjuk references/native-mcp.md yang tidak ada',
  'official/finance/lbo-model': 'SKILL.md menunjuk examples/LBO_Model.xlsx yang tidak ada',
  'official/finance/merger-model': 'SKILL.md menunjuk references/native-mcp.md yang tidak ada',
  'official/mcp/fastmcp': 'SKILL.md menunjuk references/native-mcp.md yang tidak ada',
  'official/mcp/mcp-oauth-remote-gateway': 'SKILL.md menunjuk references/native-mcp.md yang tidak ada',
  'official/mlops/simpo': 'SKILL.md menunjuk scripts/run_simpo.py yang tidak ada',
  'official/mlops/slime': 'SKILL.md menunjuk examples/search-r1 yang tidak ada',
  'official/mlops/torchtitan': 'SKILL.md menunjuk scripts/download_hf_assets.py yang tidak ada',
  'official/productivity/memento-flashcards': 'SKILL.md menunjuk scripts/run_tests.sh yang tidak ada',
  'official/research/blogwatcher': 'SKILL.md menunjuk scripts/feed.py yang tidak ada',
  'official/research/research-paper-writing': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
  'official/security/unbroker': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
  'official/software-development/hermes-agent-skill-authoring': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
  'official/software-development/inspecting-hermes-desktop-dom': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
  'official/software-development/python-debugpy': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
  'official/web-development/scrollcraft': 'SKILL.md menunjuk berkas pendukung yang tidak ada',
};
const CADANGAN = { 'official/mlops/models/segment-anything-model': 'install Hermes gagal (Could not fetch) padahal berkas ada di repo' };

function adaSkill(s) {
  const kandidat = [
    path.join(DASAR, s.kategori, s.sub || '', s.nama, 'SKILL.md'),
    path.join(DASAR, s.kategori, s.nama, 'SKILL.md'),
    path.join(DASAR, s.nama, 'SKILL.md'),
  ];
  return kandidat.some((k) => fs.existsSync(k));
}

const katalog = kat.muatKatalog();
const rincian = katalog.optional.map((s) => {
  const id = s.pasang.replace('hermes skills install ', '');
  const ada = adaSkill(s);
  let keadaan = ada ? 'terpasang' : 'gagal';
  let pesan = ada ? 'SKILL.md ada di folder skill Hermes' : 'tidak ada di folder skill Hermes';
  if (SEBAB[id] && ada) { keadaan = 'manual'; pesan = `dipasang manual — ${SEBAB[id]}`; }
  if (CADANGAN[id] && ada) { keadaan = 'cadangan'; pesan = `dipasang lewat curl — ${CADANGAN[id]}`; }
  const item = { nama: s.nama, kategori: s.kategori, id, keadaan, pesan };
  if (SEBAB[id]) { item.sebab_asli = SEBAB[id]; item.temuan_upstream = [SEBAB[id]]; }
  if (CADANGAN[id]) { item.sebab_asli = CADANGAN[id]; item.temuan_upstream = [CADANGAN[id]]; }
  return item;
});

const hitung = (k) => rincian.filter((r) => r.keadaan === k).length;
const ringkas = {
  diambil: new Date().toISOString().slice(0, 16).replace('T', ' '),
  jumlah_diuji: rincian.length,
  terpasang_baru: hitung('terpasang'),
  manual: hitung('manual'),
  lewat_cadangan: hitung('cadangan'),
  gagal: hitung('gagal'),
  yang_gagal: rincian.filter((r) => r.keadaan === 'gagal').map((r) => ({ nama: r.nama, id: r.id, sebab: 'tidak ada di folder skill Hermes' })),
  catatan: 'Rekap dibangun dari keadaan folder skill Hermes (tools/rekap-pasang-skill.js). '
    + 'Skill yang ditolak `hermes install` karena isi repo resmi (symlink / berkas rujukan tidak ada) '
    + 'dipasang lewat tools/pasang-manual-skill.js dan tercatat sebagai "manual".',
  rincian,
};

console.log('='.repeat(66));
console.log(` REKAP: ${ringkas.jumlah_diuji} skill opsional · folder ${DASAR}`);
console.log(` terpasang ${ringkas.terpasang_baru} · manual ${ringkas.manual} · cadangan ${ringkas.lewat_cadangan} · GAGAL ${ringkas.gagal}`);
if (ringkas.gagal) for (const g of ringkas.yang_gagal) console.log(`   ✗ ${g.id}`);
console.log('='.repeat(66));

if (!KERING) {
  fs.writeFileSync(BERKAS, JSON.stringify(ringkas, null, 1) + '\n');
  console.log(` ditulis: ${path.relative(AKAR, BERKAS)}`);
}
process.exit(ringkas.gagal ? 1 : 0);
