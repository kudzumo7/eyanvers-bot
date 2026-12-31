'use strict';
/* PLUGIN: buat_qr — mengubah teks/tautan jadi gambar QR yang bisa dipindai.
 * Nyata: mengembalikan berkas PNG di folder kerja yang siap dikirim ke
 * WhatsApp. Tanpa layanan luar, tanpa kunci API. */
const path = require('path');
const fs = require('fs');

module.exports = {
  label: 'buat QR',
  id: 'buat_qr',
  keterangan: 'Membuat gambar QR (PNG) dari teks atau tautan. Pakai kalau pengguna minta QR untuk alamat situs, nomor, atau teks apa pun.',
  parameter: { teks: 'isi yang akan dijadikan QR', nama: 'nama berkas (opsional)' },
  async jalankan(arg, konteks) {
    const teks = String(arg.teks || arg.isi || '').trim();
    if (!teks) return { hasil: 'GAGAL: butuh "teks" untuk dijadikan QR.' };
    if (teks.length > 1200) return { hasil: 'GAGAL: isi QR terlalu panjang (maksimal 1200 karakter).' };
    const qrcode = require('qrcode');
    const alat = require('../lib/agen/alat');
    const nama = alat.namaAman(String(arg.nama || `qr-${Date.now() % 100000}.png`).replace(/\.[a-z]+$/i, '') + '.png');
    const jalur = alat.jalurKerja(nama);
    await qrcode.toFile(jalur, teks, { width: 720, margin: 2, errorCorrectionLevel: 'M' });
    const kb = Math.max(1, Math.round(fs.statSync(jalur).size / 1024));
    return {
      hasil: `QR dibuat: ${nama} (${kb} KB) untuk "${teks.slice(0, 60)}". Pakai kirim_berkas untuk mengirimnya.`,
      berkas: jalur,
    };
  },
};
