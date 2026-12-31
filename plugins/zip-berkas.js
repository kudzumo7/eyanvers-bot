'use strict';
/* PLUGIN: zip_berkas — membungkus beberapa berkas di folder kerja jadi satu .zip.
 * Nyata: JSZip menulis arsip zip sungguhan yang bisa dibuka di HP/PC. */
const fs = require('fs');
const path = require('path');

module.exports = {
  label: 'bungkus jadi ZIP',
  id: 'zip_berkas',
  keterangan: 'Membungkus beberapa berkas di folder kerja menjadi satu arsip .zip agar mudah dikirim sekaligus.',
  parameter: { berkas: 'daftar nama berkas dipisah koma', nama: 'nama arsip (opsional)' },
  async jalankan(arg) {
    const JSZip = require('jszip');
    const alat = require('../lib/agen/alat');
    const daftar = String(arg.berkas || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!daftar.length) return { hasil: 'GAGAL: butuh "berkas" berisi satu atau beberapa nama berkas.' };
    if (daftar.length > 50) return { hasil: 'GAGAL: maksimal 50 berkas per arsip.' };

    const zip = new JSZip();
    const hilang = [];
    let total = 0;
    for (const nama of daftar) {
      const jalur = alat.jalurKerja(nama);
      if (!fs.existsSync(jalur)) { hilang.push(nama); continue; }
      const isi = fs.readFileSync(jalur);
      total += isi.length;
      zip.file(path.basename(jalur), isi);
    }
    if (hilang.length === daftar.length) return { hasil: `GAGAL: tidak ada berkas yang ditemukan (${hilang.join(', ')}).` };

    const namaZip = alat.namaAman(String(arg.nama || `arsip-${Date.now() % 100000}.zip`).replace(/\.[a-z]+$/i, '') + '.zip');
    const keluar = alat.jalurKerja(namaZip);
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    fs.writeFileSync(keluar, buffer);
    const catatan = hilang.length ? ` (dilewati: ${hilang.join(', ')})` : '';
    return {
      hasil: `Arsip dibuat: ${namaZip} — ${daftar.length - hilang.length} berkas, ${Math.max(1, Math.round(buffer.length / 1024))} KB (asli ${Math.round(total / 1024)} KB)${catatan}. Pakai kirim_berkas untuk mengirimnya.`,
      berkas: keluar,
    };
  },
};
