'use strict';
/* PLUGIN: baca_docx — mengekstrak teks dari berkas Word (.docx).
 * Nyata: mammoth membaca OOXML asli. */
const fs = require('fs');

module.exports = {
  label: 'baca isi Word',
  id: 'baca_docx',
  keterangan: 'Membaca isi teks sebuah dokumen Word (.docx) di folder kerja.',
  parameter: { berkas: 'nama berkas .docx di folder kerja' },
  async jalankan(arg) {
    const alat = require('../lib/agen/alat');
    const jalur = alat.jalurKerja(String(arg.berkas || ''));
    if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${String(arg.berkas || '')} tidak ada di folder kerja.` };
    const mammoth = require('mammoth');
    let hasil;
    try { hasil = await mammoth.extractRawText({ buffer: fs.readFileSync(jalur) }); }
    catch (e) { return { hasil: `GAGAL membaca .docx: ${String((e && e.message) || e).slice(0, 120)}` }; }
    const teks = String(hasil.value || '').replace(/\n{3,}/g, '\n\n').trim();
    if (!teks) return { hasil: 'Dokumen itu tidak berisi teks (mungkin hanya gambar).' };
    const potong = teks.length > 2000 ? teks.slice(0, 2000) + '\n…(dipotong)' : teks;
    return { hasil: `Isi dokumen (${teks.length} karakter, ditampilkan sebagian):\n${potong}` };
  },
};
