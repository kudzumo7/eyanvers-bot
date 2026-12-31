'use strict';
/* PLUGIN: olah_pdf — gabung, pisah, dan putar halaman PDF yang sudah ada.
 * Nyata: memakai pdf-lib (JavaScript murni, tanpa biner tambahan), hasilnya
 * berkas PDF baru di folder kerja. */
const fs = require('fs');
const path = require('path');

module.exports = {
  label: 'olah PDF',
  id: 'olah_pdf',
  keterangan: 'Menggabungkan beberapa PDF menjadi satu, mengambil sebagian halaman, atau memutar halaman. Pakai kalau pengguna mengirim PDF lalu minta digabung/dipisah/diputar.',
  parameter: {
    aksi: 'gabung | ambil | putar',
    berkas: 'satu nama berkas atau daftar dipisah koma (mis. "a.pdf,b.pdf")',
    halaman: 'untuk aksi ambil: mis. "1-3,5"',
    derajat: 'untuk aksi putar: 90 | 180 | 270',
    nama: 'nama berkas hasil (opsional)',
  },
  async jalankan(arg) {
    const { PDFDocument, degrees } = require('pdf-lib');
    const alat = require('../lib/agen/alat');
    const aksi = String(arg.aksi || 'gabung').toLowerCase();
    const daftar = String(arg.berkas || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!daftar.length) return { hasil: 'GAGAL: butuh "berkas" (nama PDF di folder kerja).' };
    const jalur = daftar.map((n) => alat.jalurKerja(n));
    const hilang = daftar.filter((n, i) => !fs.existsSync(jalur[i]));
    if (hilang.length) return { hasil: `GAGAL: berkas tidak ada di folder kerja: ${hilang.join(', ')}.` };

    const namaHasil = alat.namaAman(String(arg.nama || `hasil-${Date.now() % 100000}.pdf`).replace(/\.[a-z]+$/i, '') + '.pdf');
    const keluar = alat.jalurKerja(namaHasil);

    if (aksi === 'gabung') {
      if (daftar.length < 2) return { hasil: 'GAGAL: gabung butuh minimal dua PDF.' };
      const hasil = await PDFDocument.create();
      for (const j of jalur) {
        const sumber = await PDFDocument.load(fs.readFileSync(j), { ignoreEncryption: true });
        const halaman = await hasil.copyPages(sumber, sumber.getPageIndices());
        for (const h of halaman) hasil.addPage(h);
      }
      fs.writeFileSync(keluar, await hasil.save());
      return { hasil: `PDF digabung: ${namaHasil} (${daftar.length} berkas, ${hasil.getPageCount()} halaman). Pakai kirim_berkas untuk mengirimnya.`, berkas: keluar };
    }

    const sumber = await PDFDocument.load(fs.readFileSync(jalur[0]), { ignoreEncryption: true });
    const total = sumber.getPageCount();

    if (aksi === 'ambil') {
      const pilih = [];
      for (const bagian of String(arg.halaman || '').split(',')) {
        const b = bagian.trim();
        if (!b) continue;
        const m = /^(\d+)\s*-\s*(\d+)$/.exec(b);
        if (m) { for (let i = Number(m[1]); i <= Number(m[2]); i++) pilih.push(i); }
        else if (/^\d+$/.test(b)) pilih.push(Number(b));
        else return { hasil: `GAGAL: format halaman "${b}" tidak dikenal (contoh: 1-3,5).` };
      }
      const sah = [...new Set(pilih)].filter((n) => n >= 1 && n <= total);
      if (!sah.length) return { hasil: `GAGAL: tidak ada halaman sah. PDF ini punya ${total} halaman (penomoran mulai 1).` };
      const hasil = await PDFDocument.create();
      const halaman = await hasil.copyPages(sumber, sah.map((n) => n - 1));
      for (const h of halaman) hasil.addPage(h);
      fs.writeFileSync(keluar, await hasil.save());
      return { hasil: `Diambil ${sah.length} halaman (${sah.join(', ')}) dari ${total} → ${namaHasil}.`, berkas: keluar };
    }

    if (aksi === 'putar') {
      const d = Number(arg.derajat || 90);
      if (![90, 180, 270].includes(d)) return { hasil: 'GAGAL: derajat harus 90, 180, atau 270.' };
      for (const h of sumber.getPages()) h.setRotation(degrees((h.getRotation().angle + d) % 360));
      fs.writeFileSync(keluar, await sumber.save());
      return { hasil: `Semua ${total} halaman diputar ${d}° → ${namaHasil}.`, berkas: keluar };
    }

    return { hasil: `GAGAL: aksi "${aksi}" tidak dikenal (gabung | ambil | putar).` };
  },
};
