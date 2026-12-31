'use strict';
/* PLUGIN: baca_qr — membaca isi QR dari gambar yang sudah ada di folder kerja.
 * Nyata: memakai jsqr atas piksel asli (sharp), bukan tebakan model. */
const fs = require('fs');

module.exports = {
  label: 'baca QR',
  id: 'baca_qr',
  keterangan: 'Membaca isi kode QR dari sebuah gambar di folder kerja. Pakai kalau pengguna mengirim foto berisi QR/barcode QR dan bertanya isinya.',
  parameter: { berkas: 'nama berkas gambar di folder kerja (jpg/png)' },
  async jalankan(arg) {
    const alat = require('../lib/agen/alat');
    const jalur = alat.jalurKerja(String(arg.berkas || ''));
    if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${String(arg.berkas || '')} tidak ada di folder kerja.` };
    const jsQR = require('jsqr');
    const sharp = require('sharp');
    const { data, info } = await sharp(jalur).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const kode = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height);
    if (!kode || !kode.data) {
      return { hasil: `Tidak ada QR yang terbaca di ${require('path').basename(jalur)}. Coba foto yang lebih tajam/terang atau potong lebih dekat ke QR.` };
    }
    return { hasil: `Isi QR: ${String(kode.data).slice(0, 800)}` };
  },
};
