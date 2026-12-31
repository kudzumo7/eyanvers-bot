'use strict';
/* ============================================================================
 * BUAT MANIFEST SKILL — menulis ulang skills-manifest.json DARI KEADAAN NYATA
 * di disk, bukan dari daftar yang diketik tangan.
 *
 * Kenapa: manifest yang ditulis tangan pasti basi. Skill dipasang, gagal,
 * dihapus, atau namanya berubah, dan daftar di dokumentasi tetap tersenyum.
 * Skrip ini membaca <HERMES_HOME>/skills/<kategori>/<nama>/SKILL.md lalu
 * menyusun manifest dari apa yang benar-benar ada.
 *
 * Jalankan:
 *   HERMES_HOME=~/.hermes node tools/buat-skill-manifest.js
 *   HERMES_HOME=~/.hermes node tools/buat-skill-manifest.js --kering
 *
 * Yang TIDAK dilakukan: mengarang. Kalau sebuah skill tidak punya SKILL.md,
 * ia tidak masuk manifest. Kalau direktori skills kosong, manifest ditulis
 * kosong dan skrip keluar dengan kode 1.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.join(__dirname, '..');
const KERING = process.argv.includes('--kering');

function berandaHermes() {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  const os = require('os');
  return path.join(os.homedir(), '.hermes');
}

/* Frontmatter YAML sederhana: cukup `name:` dan `description:`.
   Deskripsi bisa multiline (| atau >) — digabung jadi satu paragraf. */
function bacaFrontmatter(teks) {
  const hasil = { name: '', description: '' };
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(teks);
  if (!m) return hasil;
  const badan = m[1];
  const ambil = (kunci) => {
    const re = new RegExp(`^${kunci}:\\s*(.*)$`, 'm');
    const k = re.exec(badan);
    if (!k) return '';
    let nilai = k[1].trim();
    if (/^[|>]/.test(nilai)) {
      const mulai = badan.slice(k.index).split('\n').slice(1);
      const kumpul = [];
      for (const baris of mulai) {
        if (!baris.trim() && kumpul.length) break;
        if (/^\S/.test(baris) && kumpul.length) break;
        kumpul.push(baris.trim());
      }
      nilai = kumpul.join(' ').trim();
    }
    return nilai.replace(/^["']|["']$/g, '');
  };
  hasil.name = ambil('name');
  hasil.description = ambil('description');
  return hasil;
}

function ringkas(teks, maks = 110) {
  const t = String(teks || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const satu = t.split(/(?<=[.!?])\s/)[0];
  const inti = satu.length > 12 ? satu : t;
  return inti.length > maks ? inti.slice(0, maks - 1).trimEnd() + '…' : inti;
}

/* Sumber kebenaran: <HERMES_HOME>/skills/.hub/lock.json mencatat setiap skill
   hub yang benar-benar terpasang beserta `source`, `identifier`, `install_path`,
   dan hasil pemindaiannya. Ini jauh lebih jujur daripada menebak dari nama
   berkas. Skill lokal (tidak lewat hub) ditemukan dengan memindai disk. */
function bacaLock(akarSkill) {
  const jalur = path.join(akarSkill, '.hub', 'lock.json');
  try {
    const d = JSON.parse(fs.readFileSync(jalur, 'utf8'));
    return (d && typeof d.installed === 'object' && d.installed) || {};
  } catch (_) { return {}; }
}

function jalankan() {
  const akarSkill = path.join(berandaHermes(), 'skills');
  if (!fs.existsSync(akarSkill)) {
    console.error(`❌ Tidak ada ${akarSkill} — pasang Hermes & skill dulu, atau set HERMES_HOME.`);
    return { ok: false, jumlah: 0 };
  }

  const lock = bacaLock(akarSkill);
  const kategori = {};
  const sumber = { official: 0, hub: 0, lokal: 0 };
  let jumlah = 0;

  const masukkan = (kat, folder, info) => {
    const berkas = path.join(akarSkill, folder, 'SKILL.md');
    if (!fs.existsSync(berkas)) return false;
    let fm = { name: '', description: '' };
    try { fm = bacaFrontmatter(fs.readFileSync(berkas, 'utf8')); } catch (_) {}
    const id = fm.name || path.basename(folder);
    let asal = 'hub';
    const s2 = String(info.source || '').toLowerCase();
    if (s2.includes('official')) asal = 'official';
    else if (!info.source) asal = 'lokal';
    sumber[asal] += 1;
    if (!kategori[kat]) kategori[kat] = [];
    kategori[kat].push({
      id,
      kategori: kat,
      sumber: asal,
      untuk: ringkas(fm.description) || '(tanpa deskripsi)',
      asal: info.identifier || '',
    });
    jumlah += 1;
    return true;
  };

  const terpakai = new Set();
  for (const [nama, info] of Object.entries(lock)) {
    const jalur = String(info.install_path || nama);
    /* Sebagian sumber memasang skill tanpa folder kategori (mis. skills/docx).
       Daripada menaruhnya di "lain", pakai nama repo asalnya — itu fakta, bukan
       tebakan: anthropics/skills/skills/docx → kategori "anthropics". */
    const kat = jalur.includes('/')
      ? jalur.split('/')[0]
      : (String(info.identifier || '').split('/')[0] || info.category || 'lain');
    if (masukkan(kat, jalur, info)) terpakai.add(path.basename(jalur));
  }

  /* skill lokal / tidak tercatat di lock: pindai disk */
  for (const kat of fs.readdirSync(akarSkill, { withFileTypes: true })) {
    if (!kat.isDirectory() || kat.name.startsWith('.')) continue;
    for (const s of fs.readdirSync(path.join(akarSkill, kat.name), { withFileTypes: true })) {
      if (!s.isDirectory() || terpakai.has(s.name)) continue;
      masukkan(kat.name, path.join(kat.name, s.name), { source: '' });
    }
  }

  if (!jumlah) {
    console.error('❌ Tidak ada satu pun SKILL.md — manifest tidak ditulis (tidak mengarang).');
    return { ok: false, jumlah: 0 };
  }

  for (const kat of Object.keys(kategori)) kategori[kat].sort((a, b) => a.id.localeCompare(b.id));

  const manifest = {
    catatan: 'Manifest ini DIBANGKITKAN dari keadaan nyata di disk oleh tools/buat-skill-manifest.js. '
      + 'Jangan disunting tangan: jalankan ulang skripnya setelah memasang/menghapus skill.',
    diperbarui: new Date().toISOString().slice(0, 10),
    jumlah,
    sumber,
    kategori,
  };

  const tujuan = path.join(AKAR, 'skills-manifest.json');
  if (!KERING) fs.writeFileSync(tujuan, JSON.stringify(manifest, null, 2) + '\n');

  console.log(`${KERING ? '(kering) ' : ''}Manifest: ${jumlah} skill · ${Object.keys(kategori).length} kategori`);
  console.log('Sumber:', Object.entries(sumber).map(([k, v]) => `${k} ${v}`).join(' · '));
  console.log('Kategori:', Object.entries(kategori).map(([k, v]) => `${k} ${v.length}`).join(' · '));
  return { ok: true, jumlah, kategori };
}

if (require.main === module) {
  const h = jalankan();
  process.exit(h.ok ? 0 : 1);
}

module.exports = { jalankan, bacaFrontmatter, ringkas, berandaHermes };
