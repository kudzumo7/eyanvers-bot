'use strict';
/* ============================================================================
 * lib/avatar-aset.js — potret VTuber milik owner sendiri.
 *
 * Asal gambar: lembar karakter yang dikirim owner (dua tokoh), dipotong per
 * tokoh lalu diperbesar 2× (lanczos) supaya tajam di layar HP. Disimpan di
 * web/aset-vtuber/ dan dipakai dua tempat:
 *   - halaman /vtuber (web/vtuber.html)
 *   - alat WhatsApp `avatar_agen`, supaya yang dikirim ke pengguna adalah
 *     potret asli, bukan gambar SVG hasil kode yang dinilai jelek.
 *
 * Kenapa tidak memakai gambar hasil generator: hasil generator dinilai owner
 * tidak sesuai, jadi jalur itu dibuang dan gambar milik owner yang dipakai.
 *
 * Catatan jujur: satu potret per tokoh. Varian ekspresi di lembar aslinya
 * hanya berukuran ±65 px, kalau dibesarkan pecah — jadi ekspresi TIDAK
 * berubah pada gambar. Yang berubah hanya keterangan teks.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const FOLDER = path.join(__dirname, '..', 'web', 'aset-vtuber');

const ASET = {
  yume: { id: 'yume', nama: 'Yume', berkas: 'yume.png', ciri: 'rambut hitam panjang, telinga kucing, tema ungu-siber' },
  sora: { id: 'sora', nama: 'Sora', berkas: 'sora.png', ciri: 'rambut putih panjang, halo malaikat, tema biru-perak' },
};

/* nama lama tetap diterima supaya pemanggil/uji lama tidak pecah */
const ALIAS = { shiro: 'yume', alicia: 'yume', kuro: 'sora', mira: 'sora' };

function idSah(nama) {
  const k = String(nama || '').toLowerCase();
  const id = ALIAS[k] || k;
  return ASET[id] ? id : 'yume';
}

function ambil(nama) {
  return ASET[idSah(nama)] || null;
}

function jalur(nama) {
  const a = ambil(nama);
  return a ? path.join(FOLDER, a.berkas) : null;
}

function ada(nama) {
  const j = jalur(nama);
  return !!(j && fs.existsSync(j) && fs.statSync(j).size > 50 * 1024);
}

function daftar() {
  return Object.keys(ASET).map((id) => ({
    id,
    nama: ASET[id].nama,
    ciri: ASET[id].ciri,
    ada: ada(id),
    ukuran: ada(id) ? fs.statSync(jalur(id)).size : 0,
  }));
}

/* ------- varian gambar untuk mesin VTuber -------------------------------
 * Pustaka PNGTuber butuh gambar "closed" (mulut tertutup) dan "open" (mulut
 * terbuka), pilihan "blink"/"blink-open". Yang ada sekarang hanya potret
 * mulut tertutup; berkas tambahan otomatis terpakai kalau diletakkan di folder
 * ini dengan nama <id>-open.png, <id>-blink.png, <id>-blink-open.png.
 * Selama belum ada, "open" memakai potret yang sama — jujur: mulut belum
 * bergerak, yang bergerak napas/goyangan kepala dari mesinnya.
 */
const VARIAN = ['open', 'blink', 'blink-open'];

function varian(nama) {
  const id = idSah(nama);
  const hasil = { closed: '/vtuber/aset/' + id + '.png', open: '/vtuber/aset/' + id + '.png' };
  for (const v of VARIAN) {
    const berkas = path.join(FOLDER, id + '-' + v + '.png');
    if (fs.existsSync(berkas) && fs.statSync(berkas).size > 10 * 1024) {
      hasil[v] = '/vtuber/aset/' + id + '-' + v + '.png';
    }
  }
  if (!hasil.open || hasil.open === hasil.closed) hasil.open = hasil.closed;
  return hasil;
}

function semuaVarian() {
  return Object.keys(ASET).reduce((akum, id) => {
    akum[id] = varian(id);
    return akum;
  }, {});
}

/** menyalin potret ke jalur tujuan (dipakai alat avatar_agen) */
function salin(nama, tujuan) {
  const j = jalur(nama);
  if (!j || !fs.existsSync(j)) throw new Error('potret tidak ada: ' + nama);
  fs.mkdirSync(path.dirname(tujuan), { recursive: true });
  fs.copyFileSync(j, tujuan);
  return tujuan;
}

module.exports = { ASET, ALIAS, FOLDER, VARIAN, idSah, ambil, jalur, ada, daftar, salin, varian, semuaVarian };
