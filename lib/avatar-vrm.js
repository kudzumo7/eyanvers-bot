'use strict';
/* ============================================================================
 * lib/avatar-vrm.js — model 3D (VRM) untuk wajah agen.
 *
 * Kenapa VRM? Karakter 3D .vrm sudah membawa tulang, ekspresi, dan rambut
 * berfisika; digambar dengan WebGL lewat `three` + `@pixiv/three-vrm` (keduanya
 * MIT). Jadi kedip, gerak kepala, dan mulut bicara tidak perlu digambar manual.
 *
 * Ada DUA karakter (lihat DAFTAR): satu perempuan, satu laki-laki. Model TIDAK
 * ikut di repo — ukurannya 8–30 MB dan lisensinya milik pembuatnya. Saat
 * pertama diminta, berkas diunduh dari sumber resmi lalu disimpan di
 * `avatar-model/<id>.vrm` (sudah masuk .gitignore) — sesudah itu panel
 * melayaninya sendiri, jadi tetap jalan tanpa internet.
 *
 * Model sendiri? Timpa berkas `avatar-model/alicia.vrm`, atau set
 * `AVATAR_VRM=/jalur/ke/karakter.vrm` lalu restart panel.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const https = require('https');

const AKAR = path.resolve(__dirname, '..');

/* Sumber publik, urut prioritas. Semua model contoh resmi (bukan curian).
 *
 * LISENSI — ditulis apa adanya dari metadata di dalam berkas .vrm, bukan
 * dugaan. Dibaca ulang 2026-12-10 dengan membaca blok JSON glTF tiap berkas:
 *  - AliciaSolid (alicia)  : author "© DWANGO Co., Ltd.", title "Alicia Solid",
 *      licenseName "Other" → ニコニ立体ちゃんライセンス利用規約
 *      https://3d.nicovideo.jp/alicia/rule.html  (BUKAN CC-BY, BUKAN VRM
 *      Public License). Izinkan karya turunan & komersial oleh pemakai, tapi:
 *      hak atas hasil ubahan dipegang DWANGO, dilarang mensublisensikan,
 *      dilarang mengaku resmi, dan lisensi boleh dihentikan kapan saja.
 *      Karena itu berkasnya TIDAK ikut di repo dan tidak disebarkan ulang.
 *  - VRM1_Constraint_Twist_Sample (mira) : authors "pixiv Inc.",
 *      licenseUrl https://vrm.dev/licenses/1.0/ , creditNotation
 *      "unnecessary", allowRedistribution true. Ini model CONTOH teknis
 *      (untuk uji constraint puntir), bukan karakter bernama Mira.
 *  - Seed-san : authors "VirtualCast, Inc.", VRM 1.0 license,
 *      creditNotation "required" → wajib menyebut kredit bila dipakai.
 * Kredit wajib disebut bila memakai model contoh (lihat README). */
const DAFTAR = [
  {
    id: 'alicia',
    nama: 'Alicia',
    asal: 'Niconi Solid-chan (© DWANGO Co., Ltd.)',
    lisensi: 'ニコニ立体ちゃんライセンス (khusus, licenseName "Other") — https://3d.nicovideo.jp/alicia/rule.html',
    sumber: [
      'https://cdn.jsdelivr.net/gh/vrm-c/UniVRM@master/Tests/Models/Alicia_vrm-0.51/AliciaSolid_vrm-0.51.vrm',
      'https://cdn.jsdelivr.net/gh/pixiv/three-vrm@dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm',
    ],
  },
  {
    id: 'mira',
    nama: 'Mira',
    asal: 'pixiv Inc. — model contoh VRM 1.0',
    lisensi: 'VRM 1.0 License (pixiv Inc.) — kredit tidak wajib, penyebaran ulang diizinkan',
    sumber: [
      'https://cdn.jsdelivr.net/gh/vrm-c/vrm-specification@master/samples/VRM1_Constraint_Twist_Sample/vrm/VRM1_Constraint_Twist_Sample.vrm',
      'https://cdn.jsdelivr.net/gh/vrm-c/vrm-specification@master/samples/Seed-san/vrm/Seed-san.vrm',
    ],
  },
];

const BAWAAN = DAFTAR[0].id;
const BATAS_MINIMAL = 1024 * 1024; /* di bawah 1 MB hampir pasti berkas rusak/HTML 404 */

function folderModel() {
  return process.env.AVATAR_MODEL_DIR || path.join(AKAR, 'avatar-model');
}
function cari(id) {
  return DAFTAR.find((m) => m.id === id) || null;
}
function idSah(id) {
  return cari(String(id || '')) ? String(id) : BAWAAN;
}
function jalurModel(id) {
  const pakai = idSah(id);
  if (pakai === BAWAAN && process.env.AVATAR_VRM && process.env.AVATAR_VRM.trim()) {
    return process.env.AVATAR_VRM.trim();
  }
  return path.join(folderModel(), pakai + '.vrm');
}

function keadaan(id) {
  const pakai = idSah(id);
  const jalur = jalurModel(pakai);
  let ukuran = 0;
  try { ukuran = fs.statSync(jalur).size; } catch (_) { ukuran = 0; }
  const ada = ukuran > BATAS_MINIMAL;
  let sumber = null;
  try { sumber = JSON.parse(fs.readFileSync(path.join(folderModel(), pakai + '.sumber.json'), 'utf8')); } catch (_) { sumber = null; }
  const m = cari(pakai);
  return {
    id: pakai,
    nama: m.nama,
    asal: m.asal,
    lisensi: m.lisensi,
    ada,
    jalur,
    ukuran,
    sumber,
  };
}

function daftarModel() {
  return DAFTAR.map((m) => keadaan(m.id));
}

/* unduh satu URL ke berkas .part, lalu rename supaya tidak pernah ada
   berkas setengah jadi yang dianggap sah */
function unduh(url, tujuan, batasMs = 180000) {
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
    const jam = setTimeout(() => gagal(new Error('unduhan melebihi 3 menit')), batasMs);
    keluar.on('close', () => clearTimeout(jam));
  });
}

/* pastikan() dipanggil berbarengan oleh beberapa permintaan → satu unduhan
   per model, bukan satu per permintaan */
const sedang = new Map();
function pastikan(id) {
  const pakai = idSah(id);
  const k = keadaan(pakai);
  if (k.ada) return Promise.resolve(k);
  if (sedang.has(pakai)) return sedang.get(pakai);
  const kerja = (async () => {
    fs.mkdirSync(folderModel(), { recursive: true });
    const tujuan = jalurModel(pakai);
    const gagal = [];
    for (const url of cari(pakai).sumber) {
      try {
        const ukuran = await unduh(url, tujuan);
        fs.writeFileSync(path.join(folderModel(), pakai + '.sumber.json'), JSON.stringify({
          id: pakai, url, ukuran, diunduh: new Date().toISOString(),
        }, null, 2) + '\n');
        return keadaan(pakai);
      } catch (e) {
        gagal.push(`${url.split('/').pop()}: ${e.message}`);
        try { fs.unlinkSync(tujuan); } catch (_) {}
      }
    }
    const e = new Error('semua sumber model gagal — ' + gagal.join(' | '));
    e.gagal = gagal;
    throw e;
  })();
  kerja.catch(() => {}).then(() => sedang.delete(pakai));
  sedang.set(pakai, kerja);
  return kerja;
}

module.exports = { pastikan, keadaan, daftarModel, jalurModel, folderModel, DAFTAR, BAWAAN, BATAS_MINIMAL, idSah };
