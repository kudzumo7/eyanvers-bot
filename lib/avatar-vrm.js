'use strict';
/* ============================================================================
 * lib/avatar-vrm.js — model 3D (VRM) untuk wajah agen.
 *
 * Kenapa VRM? Karakter 3D .vrm sudah membawa tulang, ekspresi, dan rambut
 * berfisika; digambar dengan WebGL lewat `three` + `@pixiv/three-vrm` (keduanya
 * MIT). Jadi kedip, gerak kepala, dan mulut bicara tidak perlu digambar manual.
 *
 * Model TIDAK ikut di repo (ukurannya 8–30 MB dan lisensinya milik pembuatnya).
 * Saat pertama diminta, berkas diunduh dari CDN resmi lalu disimpan di
 * `avatar-model/` (sudah masuk .gitignore) — sesudah itu panel melayaninya
 * sendiri, jadi tetap jalan tanpa internet.
 *
 * Model sendiri? Taruh berkas .vrm di `avatar-model/karakter.vrm` atau set
 * `AVATAR_VRM=/jalur/ke/karakter.vrm`, lalu restart panel.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const https = require('https');

const AKAR = path.resolve(__dirname, '..');

/* Sumber publik, urut prioritas. Semua model contoh resmi (bukan curian):
 *  - AliciaSolid  : Niconi Solid-chan, vrm-c/UniVRM, VRM Public License 1.0
 *  - Seed-san     : VirtualCast, vrm-c/vrm-specification, VRM Public License 1.0
 *  - pixiv sample : pixiv/three-vrm, contoh resmi tiga-vrm
 * Kredit wajib disebut bila memakai model contoh (lihat README). */
const SUMBER = [
  {
    nama: 'AliciaSolid (Niconi Solid-chan)',
    url: 'https://cdn.jsdelivr.net/gh/vrm-c/UniVRM@master/Tests/Models/Alicia_vrm-0.51/AliciaSolid_vrm-0.51.vrm',
    lisensi: 'VRM Public License 1.0 — kredit: Niconi / vrm-c',
  },
  {
    nama: 'Seed-san (VirtualCast)',
    url: 'https://cdn.jsdelivr.net/gh/vrm-c/vrm-specification@master/samples/Seed-san/vrm/Seed-san.vrm',
    lisensi: 'VRM Public License 1.0 — kredit: VirtualCast',
  },
  {
    nama: 'VRM1 Sample (pixiv three-vrm)',
    url: 'https://cdn.jsdelivr.net/gh/pixiv/three-vrm@dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm',
    lisensi: 'Lisensi contoh pixiv/three-vrm',
  },
];

const BATAS_MINIMAL = 1024 * 1024; /* di bawah 1 MB hampir pasti berkas rusak/HTML 404 */

function folderModel() {
  return process.env.AVATAR_MODEL_DIR || path.join(AKAR, 'avatar-model');
}
function jalurModel() {
  if (process.env.AVATAR_VRM && process.env.AVATAR_VRM.trim()) return process.env.AVATAR_VRM.trim();
  return path.join(folderModel(), 'karakter.vrm');
}

function keadaan() {
  const jalur = jalurModel();
  let ukuran = 0;
  try { ukuran = fs.statSync(jalur).size; } catch (_) { ukuran = 0; }
  const ada = ukuran > BATAS_MINIMAL;
  let sumber = null;
  try { sumber = JSON.parse(fs.readFileSync(path.join(folderModel(), 'sumber.json'), 'utf8')); } catch (_) { sumber = null; }
  return { ada, jalur, ukuran, sumber, sumberTersedia: SUMBER.map((s) => s.nama) };
}

/* unduh satu URL ke berkas .part, lalu rename supaya tidak pernah ada
   berkas setengah jadi yang dianggap sah */
function unduh(url, tujuan, batasMs = 120000) {
  return new Promise((resolve, reject) => {
    const bagian = tujuan + '.part';
    const keluar = fs.createWriteStream(bagian);
    const gagal = (e) => {
      keluar.destroy();
      try { fs.unlinkSync(bagian); } catch (_) {}
      reject(e);
    };
    const minta = https.get(url, { headers: { 'User-Agent': 'EYANVERS/1.0 (avatar)' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        keluar.destroy();
        try { fs.unlinkSync(bagian); } catch (_) {}
        return unduh(new URL(res.headers.location, url).toString(), tujuan, batasMs).then(resolve, reject);
      }
      if (res.statusCode !== 200) return gagal(new Error(`HTTP ${res.statusCode} dari ${url}`));
      res.pipe(keluar);
      keluar.on('finish', () => {
        const ukuran = fs.statSync(bagian).size;
        if (ukuran <= BATAS_MINIMAL) return gagal(new Error(`berkas terlalu kecil (${ukuran} B) — bukan VRM`));
        fs.renameSync(bagian, tujuan);
        resolve(ukuran);
      });
    });
    minta.on('error', gagal);
    const jam = setTimeout(() => gagal(new Error('unduhan melebihi 2 menit')), batasMs);
    keluar.on('close', () => clearTimeout(jam));
  });
}

let sedang = null;
/* pastikan() dipanggil berbarengan oleh beberapa permintaan → cukup satu unduhan */
function pastikan() {
  const k = keadaan();
  if (k.ada) return Promise.resolve(k);
  if (sedang) return sedang;
  sedang = (async () => {
    fs.mkdirSync(folderModel(), { recursive: true });
    const tujuan = jalurModel();
    const gagal = [];
    for (const s of SUMBER) {
      try {
        const ukuran = await unduh(s.url, tujuan);
        fs.writeFileSync(path.join(folderModel(), 'sumber.json'), JSON.stringify({
          nama: s.nama, url: s.url, lisensi: s.lisensi, ukuran, diunduh: new Date().toISOString(),
        }, null, 2) + '\n');
        return keadaan();
      } catch (e) {
        gagal.push(`${s.nama}: ${e.message}`);
        try { fs.unlinkSync(tujuan); } catch (_) {}
      }
    }
    const e = new Error('semua sumber model gagal — ' + gagal.join(' | '));
    e.gagal = gagal;
    throw e;
  })();
  sedang.catch(() => {}).then(() => { sedang = null; });
  return sedang;
}

module.exports = { pastikan, keadaan, jalurModel, folderModel, SUMBER, BATAS_MINIMAL };
