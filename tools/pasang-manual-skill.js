'use strict';
/* ============================================================================
 * PASANG-MANUAL-SKILL — cadangan untuk skill resmi yang DITOLAK `hermes install`
 *
 *   node tools/pasang-manual-skill.js official/finance/dcf-model
 *   node tools/pasang-manual-skill.js --gagal        # semua yang gagal di hasil uji
 *   node tools/pasang-manual-skill.js --gagal --kering  # hanya lihat rencana
 *
 * Kenapa perlu: sebagian skill resmi tidak bisa dipasang lewat Hermes karena
 * masalah ISI di repo-nya sendiri (bukan salah id):
 *   - "Rejected non-regular file in skill bundle"  → folder berisi symlink
 *   - "Referenced skill support file is missing"   → SKILL.md menyebut berkas
 *     (mis. references/native-mcp.md) yang tidak ada di repo
 * Hermes menolak seluruh bundel, jadi skill yang isinya sehat pun ikut gagal.
 *
 * Cara kerja: unduh SKILL.md + berkas lain yang BENAR-BENAR ada lewat GitHub API
 * (symlink dilewati), taruh di $HERMES_HOME/skills/<kategori>/<nama>/, lalu
 * minta `hermes skills list` membuktikan skill terbaca (sumber: local).
 *
 * Butuh GITHUB_TOKEN (batas 60/jam tanpa token) dan folder skill Hermes.
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
const BERKAS_HASIL = path.join(AKAR, 'hermes-pack', 'hasil-pasang-skill.json');
const TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = 'NousResearch/hermes-agent';
const BATAS_UNDUH = 3 * 1024 * 1024; /* berkas > 3 MB dilewati (mis. xlsx contoh) */

const arg = process.argv.slice(2);
const KERING = arg.includes('--kering');
const SEMUA_GAGAL = arg.includes('--gagal');
const idDiminta = arg.filter((a) => !a.startsWith('--'));

function rumahHermes() {
  return process.env.HERMES_HOME || path.join(os.homedir(), '.hermes');
}

async function api(jalur) {
  const r = await fetch(`https://api.github.com${jalur}`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'eyanvers-bot/pasang-manual',
    },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} untuk ${jalur}`);
  return r.json();
}

/* raw.githubusercontent tidak menerima blob SHA di posisi ref (404), jadi pakai
   endpoint blobs milik GitHub API yang memang menerima sha. */
async function unduh(sha) {
  const data = await api(`/repos/${REPO}/git/blobs/${sha}`);
  if (data.encoding !== 'base64') throw new Error(`encoding tak dikenal: ${data.encoding}`);
  return Buffer.from(data.content, 'base64');
}

/* daftar berkas di satu folder skill (rekursif), melewati symlink */
async function daftarBerkas(folder) {
  const info = await api(`/repos/${REPO}/contents/${folder}`);
  if (!Array.isArray(info)) throw new Error('folder tidak ditemukan');
  const hasil = [];
  const jelajah = async (items, dasar) => {
    for (const it of items) {
      if (it.type === 'symlink') { hasil.push({ lewati: true, jalur: it.path, sebab: 'symlink' }); continue; }
      if (it.type === 'dir') { await jelajah(await api(`/repos/${REPO}/contents/${it.path}`), it.path); continue; }
      if (it.type !== 'file') { hasil.push({ lewati: true, jalur: it.path, sebab: it.type }); continue; }
      if (it.size > BATAS_UNDUH) { hasil.push({ lewati: true, jalur: it.path, sebab: `${(it.size / 1048576).toFixed(1)} MB` }); continue; }
      hasil.push({ jalur: it.path, relatif: it.path.slice(dasar.length + 1), sha: it.sha, size: it.size });
    }
  };
  await jelajah(info, folder);
  return hasil;
}

function kategoriDari(id) {
  const bagian = id.replace(/^official\//, '').split('/');
  if (bagian.length < 2) throw new Error(`id tidak valid: ${id}`);
  return { kategori: bagian[0], nama: bagian[bagian.length - 1] };
}

function terpasang() {
  try {
    const out = execFileSync('hermes', ['skills', 'list'], { encoding: 'utf8', stdio: 'pipe', timeout: 120000 });
    const nama = new Set();
    for (const b of out.split('\n')) {
      if (!/^[│|]/.test(b)) continue;
      const sel = b.split(/[│|]/).map((x) => x.trim()).filter(Boolean);
      if (!sel.length || /^Name$/i.test(sel[0]) || /^[-─]+$/.test(sel[0])) continue;
      nama.add(sel[0].replace(/…$/, ''));
    }
    return nama;
  } catch (_) { return new Set(); }
}

(async () => {
  if (!TOKEN) { console.log('GITHUB_TOKEN kosong — batas 60/jam akan cepat habis.'); }

  let daftar = idDiminta;
  if (SEMUA_GAGAL) {
    if (!fs.existsSync(BERKAS_HASIL)) { console.log('belum ada hasil-pasang-skill.json'); process.exit(2); }
    daftar = JSON.parse(fs.readFileSync(BERKAS_HASIL, 'utf8')).yang_gagal.map((g) => g.id);
  }
  if (!daftar.length) {
    console.log('Pakai: node tools/pasang-manual-skill.js official/<kategori>/<nama> | --gagal [--kering]');
    process.exit(2);
  }

  const tujuanAkar = path.join(rumahHermes(), 'skills');
  console.log('='.repeat(72));
  console.log(` PASANG MANUAL ${daftar.length} SKILL → ${tujuanAkar}${KERING ? ' (kering: tidak menulis)' : ''}`);
  console.log('='.repeat(72));

  const ringkas = [];
  for (const id of daftar) {
    const { kategori, nama } = kategoriDari(id);
    /* skill bundel berada di skills/<kategori>/<nama>; opsional di optional-skills/... */
    const kandidat = [`optional-skills/${kategori}/${nama}`, `skills/${kategori}/${nama}`];
    let folder = null;
    let berkas = [];
    for (const k of kandidat) {
      try {
        berkas = await daftarBerkas(k);
        if (berkas.some((b) => b.relatif === 'SKILL.md')) { folder = k; break; }
      } catch (_) { /* coba kandidat berikutnya */ }
    }
    if (!folder) { console.log(` ✗ ${id} — folder tidak ditemukan di repo`); ringkas.push({ id, keadaan: 'tidak-ada' }); continue; }

    const perlu = berkas.filter((b) => !b.lewati);
    const dilewati = berkas.filter((b) => b.lewati);
    console.log(` → ${id}`);
    console.log(`   sumber ${folder} · ${perlu.length} berkas${dilewati.length ? ` · dilewati: ${dilewati.map((d) => `${path.basename(d.jalur)} (${d.sebab})`).join(', ')}` : ''}`);
    if (KERING) { ringkas.push({ id, keadaan: 'rencana', berkas: perlu.length }); continue; }

    const tujuan = path.join(tujuanAkar, kategori, nama);
    fs.mkdirSync(path.join(tujuan, path.dirname(perlu[0].relatif)), { recursive: true });
    let ok = 0;
    for (const b of perlu) {
      const tuj = path.join(tujuan, b.relatif);
      fs.mkdirSync(path.dirname(tuj), { recursive: true });
      try {
        fs.writeFileSync(tuj, await unduh(b.sha));
        ok += 1;
      } catch (e) {
        console.log(`   ! gagal unduh ${b.relatif}: ${e.message}`);
      }
    }
    console.log(`   ditulis ${ok}/${perlu.length} berkas`);
    const sudah = terpasang();
    const terbaca = sudah.has(nama) || sudah.has(`${nama.slice(0, 20)}…`);
    console.log(`   ${terbaca ? '✓ terbaca Hermes' : '? belum terbaca — jalankan `hermes skills list` untuk memastikan'}`);
    ringkas.push({ id, keadaan: terbaca ? 'terpasang-manual' : 'ditulis-belum-terbaca', berkas: ok });
  }

  console.log('\n' + '='.repeat(72));
  const berhasil = ringkas.filter((r) => r.keadaan === 'terpasang-manual').length;
  console.log(` ringkas: ${berhasil} terpasang manual · ${ringkas.filter((r) => r.keadaan === 'rencana').length} rencana · ${ringkas.filter((r) => r.keadaan === 'tidak-ada').length} tidak ada`);
  if (!KERING) {
    try {
      const akhir = terpasang();
      console.log(` skill di Hermes sekarang: ${akhir.size}`);
    } catch (_) { /* hermes tidak ada */ }
  }
  console.log('='.repeat(72));
})();
