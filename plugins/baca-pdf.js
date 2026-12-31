'use strict';
/* PLUGIN: baca_pdf — mengekstrak TEKS dari berkas PDF yang dikirim pengguna.
 *
 * CATATAN PEMILIHAN PUSTAKA (bukan selera): percobaan pertama memakai
 * `pdf-parse` v1.1.1. Pustaka itu membawa pdf.js versi lama dan MENOLAK berkas
 * PDF yang sah — termasuk berkas yang baru saja dibuat bot sendiri
 * ("bad XRef entry"). Alat yang gagal membaca berkas sendiri bukan alat.
 * Penggantinya `unpdf` (pdf.js modern, tanpa worker) yang sudah diuji membaca
 * dua-duanya: PDF baru dan PDF lama. */
const fs = require('fs');

module.exports = {
  label: 'baca isi PDF',
  id: 'baca_pdf',
  keterangan: 'Membaca isi teks sebuah PDF di folder kerja (mis. pengguna mengirim PDF lalu bertanya isinya atau minta diringkas).',
  parameter: { berkas: 'nama berkas PDF di folder kerja', halaman: 'opsional, mis. "1-3"' },
  async jalankan(arg) {
    const alat = require('../lib/agen/alat');
    const jalur = alat.jalurKerja(String(arg.berkas || ''));
    if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${String(arg.berkas || '')} tidak ada di folder kerja.` };
    const { extractText, getDocumentProxy } = require('unpdf');
    let hasil;
    try {
      const dokumen = await getDocumentProxy(new Uint8Array(fs.readFileSync(jalur)));
      hasil = await extractText(dokumen, { mergePages: true });
    } catch (e) {
      return { hasil: `GAGAL membaca PDF: ${String((e && e.message) || e).slice(0, 120)} (kalau PDF hasil pindai, kirim halamannya sebagai foto lalu pakai ocr_gambar).` };
    }

    const teks = String(hasil.text || '').replace(/\n{3,}/g, '\n\n').trim();
    if (!teks) {
      return { hasil: `PDF ${hasil.totalPages} halaman tanpa teks yang bisa diambil — kemungkinan hasil pindai (gambar). Sarankan OCR: kirim halamannya sebagai foto, lalu pakai ocr_gambar.` };
    }
    const potong = teks.length > 2000 ? teks.slice(0, 2000) + '\n…(dipotong)' : teks;
    return { hasil: `Isi ${hasil.totalPages} halaman (${teks.length} karakter, ditampilkan sebagian):\n${potong}` };
  },
};
