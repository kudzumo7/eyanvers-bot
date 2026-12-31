'use strict';
/* PLUGIN: buat_barcode — membuat barcode 1D (CODE128 / EAN13) sebagai PNG.
 * Nyata: JsBarcode menggambar kode yang benar-benar bisa dipindai mesin kasir. */
const fs = require('fs');

module.exports = {
  label: 'buat barcode',
  id: 'buat_barcode',
  keterangan: 'Membuat gambar barcode (CODE128/EAN13) dari angka atau teks, mis. untuk label harga atau nomor barang.',
  parameter: { teks: 'isi barcode (EAN13 harus 12-13 angka)', format: 'CODE128 (bawaan) | EAN13 | CODE39', nama: 'nama berkas (opsional)' },
  async jalankan(arg) {
    const teks = String(arg.teks || '').trim();
    if (!teks) return { hasil: 'GAGAL: butuh "teks" untuk dijadikan barcode.' };
    const format = String(arg.format || 'CODE128').toUpperCase();
    if (!['CODE128', 'EAN13', 'CODE39'].includes(format)) return { hasil: 'GAGAL: format harus CODE128, EAN13, atau CODE39.' };
    if (format === 'EAN13' && !/^\d{12,13}$/.test(teks)) return { hasil: 'GAGAL: EAN13 butuh 12 atau 13 angka.' };

    const { createCanvas } = require('@napi-rs/canvas');
    const JsBarcode = require('jsbarcode');
    const kanvas = createCanvas(900, 300);
    try {
      JsBarcode(kanvas, teks, {
        format, width: 3, height: 160, displayValue: true, fontSize: 26, margin: 20,
        background: '#ffffff', lineColor: '#000000',
      });
    } catch (e) {
      return { hasil: `GAGAL membuat barcode: ${String((e && e.message) || e).slice(0, 120)}` };
    }
    const alat = require('../lib/agen/alat');
    const nama = alat.namaAman(String(arg.nama || `barcode-${Date.now() % 100000}.png`).replace(/\.[a-z]+$/i, '') + '.png');
    const jalur = alat.jalurKerja(nama);
    fs.writeFileSync(jalur, kanvas.toBuffer('image/png'));
    return { hasil: `Barcode ${format} dibuat: ${nama} (${Math.max(1, Math.round(fs.statSync(jalur).size / 1024))} KB) untuk "${teks}". Pakai kirim_berkas untuk mengirimnya.`, berkas: jalur };
  },
};
