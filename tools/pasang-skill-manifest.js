'use strict';
/* ============================================================================
 * PASANG SKILL MANIFEST — memasang skill Hermes yang tercantum di
 * skills-manifest.json, satu per satu, dengan hasil yang bisa diperiksa.
 *
 *   node tools/pasang-skill-manifest.js            # pasang yang kurang
 *   node tools/pasang-skill-manifest.js --kering    # hanya lihat rencana
 *   node tools/pasang-skill-manifest.js --paksa     # pasang ulang semuanya
 *
 * Kenapa bukan "pasang semua skill di hub": 141 skill membuat daftar alat
 * Hermes penuh hal yang tidak dipakai bot ini, dan setiap skill yang gagal
 * dipasang menutupi masalah yang sebenarnya. Manifest kecil yang benar-benar
 * dicek lebih berguna daripada daftar panjang yang tidak pernah diverifikasi.
 *
 * Catatan jujur: pemasangan butuh jaringan + GitHub (batas 60/jam tanpa token).
 * Kalau GITHUB_TOKEN kosong dan batas habis, skrip ini MELAPORKANNYA, bukan
 * pura-pura berhasil.
 * ========================================================================== */
const { execFileSync } = require('child_process');
const path = require('path');
const { daftarSkill, hermesAda } = require('./cek-skill-lengkap');

const AKAR = path.join(__dirname, '..');
const manifest = require(path.join(AKAR, 'skills-manifest.json'));
const kering = process.argv.includes('--kering');
const paksa = process.argv.includes('--paksa');

function pasang(id) {
  try {
    const keluaran = execFileSync(process.env.HERMES_BIN || 'hermes', ['skills', 'install', id], {
      stdio: 'pipe', timeout: 240000, encoding: 'utf8',
    });
    const t = String(keluaran);
    if (/already installed/i.test(t)) return { ok: true, sudah: true, pesan: 'sudah terpasang' };
    return { ok: true, pesan: (t.trim().split('\n').pop() || 'ok').slice(0, 120) };
  } catch (e) {
    const pesan = String((e.stdout || '') + (e.stderr || e.message || '')).replace(/\s+/g, ' ').trim().slice(0, 220);
    return { ok: false, pesan };
  }
}

(function utama() {
  if (!hermesAda()) {
    console.log('⏭  DILEWATI — perintah `hermes` tidak ada di mesin ini.');
    process.exit(0);
  }
  const ada = daftarSkill();
  const wajib = Object.entries(manifest.kategori).flatMap(([kat, isi]) => isi.map((s) => ({ ...s, grup: kat })));
  const perlu = wajib.filter((s) => paksa || !ada.has(s.id));

  console.log(`Manifest ${wajib.length} skill · sudah ada ${wajib.length - perlu.length} · akan dipasang ${perlu.length}`);
  if (!perlu.length) { console.log('✅ Tidak ada yang perlu dipasang.'); return; }

  if (kering) {
    for (const s of perlu) console.log('  → ' + `${s.sumber}/${s.kategori}/${s.id}`);
    console.log('\n(--kering: tidak ada yang dipasang)');
    return;
  }

  let berhasil = 0; const gagal = [];
  for (const s of perlu) {
    const id = `${s.sumber}/${s.kategori}/${s.id}`;
    const r = pasang(id);
    if (r.ok) { berhasil++; console.log(`✅ ${s.id} — ${r.pesan}`); }
    else { gagal.push({ id, pesan: r.pesan }); console.log(`❌ ${s.id} — ${r.pesan}`); }
  }
  console.log(`\nHasil: ${berhasil} terpasang · ${gagal.length} gagal`);
  if (gagal.length) {
    console.log('Kalau alasannya batas GitHub: isi GITHUB_TOKEN di .env lalu ulangi.');
    process.exit(1);
  }
})();
