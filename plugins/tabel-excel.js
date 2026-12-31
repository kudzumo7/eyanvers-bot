'use strict';
/* PLUGIN: tabel_ke_excel — mengubah CSV / teks tabel menjadi berkas .xlsx asli.
 * Nyata: SheetJS menulis OOXML (zip) yang bisa dibuka Excel/Sheets. */
const fs = require('fs');

module.exports = {
  label: 'tabel ke Excel',
  id: 'tabel_ke_excel',
  keterangan: 'Mengubah data tabel (CSV, TSV, atau teks berpemisah) menjadi berkas Excel .xlsx. Pakai kalau pengguna memberi data lalu minta "buatkan excel/tabel".',
  parameter: { data: 'isi CSV/TSV, boleh multi-baris', nama: 'nama berkas (opsional)', lembar: 'nama sheet (opsional)' },
  async jalankan(arg) {
    const teks = String(arg.data || '').trim();
    if (!teks) return { hasil: 'GAGAL: butuh "data" berisi tabel (CSV/TSV).' };
    const baris = teks.split(/\r?\n/).filter((b) => b.trim());
    if (baris.length > 5000) return { hasil: 'GAGAL: terlalu banyak baris (maksimal 5000).' };
    const pemisah = teks.includes('\t') ? '\t' : (teks.includes(';') && !teks.includes(',') ? ';' : ',');
    /* Angka harus jadi ANGKA di Excel, bukan teks. Kalau semua sel ditulis
       sebagai teks, SUM() dan pengurutan di Excel ikut rusak — berkasnya
       "berhasil" tapi tidak berguna. */
    const sel = (x) => {
      const t = x.trim();
      if (/^-?\d{1,15}([.,]\d+)?$/.test(t)) {
        const n = Number(t.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
        if (Number.isFinite(n)) return n;
      }
      return t;
    };
    const barisData = baris.map((b) => b.split(pemisah).map(sel));
    const lebar = Math.max(...barisData.map((b) => b.length));
    if (lebar > 100) return { hasil: 'GAGAL: terlalu banyak kolom (maksimal 100).' };

    const XLSX = require('xlsx');
    const lembar = XLSX.utils.aoa_to_sheet(barisData);
    /* lebar kolom menyesuaikan isi supaya tidak tampil "###" di Excel */
    lembar['!cols'] = Array.from({ length: lebar }, (_, i) => ({
      wch: Math.min(48, Math.max(10, ...barisData.map((b) => String(b[i] == null ? '' : b[i]).length + 2))),
    }));
    const buku = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(buku, lembar, String(arg.lembar || 'Data').slice(0, 30) || 'Data');

    const alat = require('../lib/agen/alat');
    const nama = alat.namaAman(String(arg.nama || `tabel-${Date.now() % 100000}.xlsx`).replace(/\.[a-z]+$/i, '') + '.xlsx');
    const jalur = alat.jalurKerja(nama);
    XLSX.writeFile(buku, jalur);
    const kb = Math.max(1, Math.round(fs.statSync(jalur).size / 1024));
    return {
      hasil: `Excel dibuat: ${nama} (${barisData.length} baris × ${lebar} kolom, ${kb} KB). Pakai kirim_berkas untuk mengirimnya.`,
      berkas: jalur,
    };
  },
};
