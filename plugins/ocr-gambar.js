'use strict';
/* PLUGIN: ocr_gambar — membaca TEKS dari foto (struk, papan tulis, nota,
 * screenshot) memakai Tesseract (mesin OCR, berjalan lokal di server).
 *
 * Kenapa lokal: model bahasa bisa "menebak" angka pada struk. OCR membaca
 * piksel dan mengembalikan huruf yang benar-benar ada. Kalau teks tidak
 * terbaca, jawabannya "tidak terbaca" — bukan karangan.
 *
 * Data bahasa (ind+eng) diunduh sekali lalu disimpan di folder tahan-restart
 * supaya tidak mengunduh ulang setiap deploy.
 */
const fs = require('fs');
const path = require('path');

let pekerja = null;
let pekerjaSiap = null;

async function siapkan() {
  if (pekerja) return pekerja;
  if (pekerjaSiap) return pekerjaSiap;
  pekerjaSiap = (async () => {
    const { createWorker } = require('tesseract.js');
    let cachePath = null;
    try {
      const durable = require('../lib/durable');
      cachePath = path.join(durable.folderData(), 'tesseract');
      fs.mkdirSync(cachePath, { recursive: true });
    } catch (_) { cachePath = null; }
    pekerja = await createWorker(process.env.OCR_BAHASA || 'ind+eng', 1, cachePath ? { cachePath } : {});
    /* GALAT WORKER TIDAK BOLEH MEMATIKAN BOT. tesseract memancarkan 'error'
       dari worker-nya; tanpa penanganan, satu foto rusak dari pengguna bisa
       menjatuhkan seluruh proses (pernah terjadi: uji berhenti dengan
       "Error attempting to read image"). Di sini galatnya ditelan, worker
       dibuang, dan pemanggilan berikutnya menyiapkan worker baru. */
    if (typeof pekerja.on === 'function') {
      pekerja.on('error', () => {
        try { pekerja.terminate(); } catch (_) {}
        pekerja = null; pekerjaSiap = null;
      });
    }
    return pekerja;
  })();
  try { return await pekerjaSiap; }
  catch (e) { pekerjaSiap = null; throw e; }
}

module.exports = {
  label: 'baca teks foto',
  id: 'ocr_gambar',
  keterangan: 'Membaca teks dari sebuah gambar (struk, nota, papan tulis, screenshot) memakai OCR. Pakai kalau pengguna mengirim foto berisi tulisan dan minta dibacakan/diubah jadi teks.',
  parameter: { berkas: 'nama berkas gambar di folder kerja (jpg/png/webp)' },
  async jalankan(arg) {
    const alat = require('../lib/agen/alat');
    const jalur = alat.jalurKerja(String(arg.berkas || ''));
    if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${String(arg.berkas || '')} tidak ada di folder kerja.` };
    if (fs.statSync(jalur).size > 15 * 1024 * 1024) return { hasil: 'GAGAL: gambar lebih dari 15 MB — perkecil dulu dengan olah_gambar.' };

    let w;
    try { w = await siapkan(); }
    catch (e) {
      /* jujur: OCR butuh data bahasa; kalau unduhan gagal, jangan pura-pura */
      return { hasil: `GAGAL menyiapkan OCR: ${String((e && e.message) || e).slice(0, 120)}. Data bahasa belum tersedia di server.` };
    }
    let data;
    try {
      ({ data } = await w.recognize(jalur));
    } catch (e) {
      try { await w.terminate(); } catch (_) {}
      pekerja = null; pekerjaSiap = null;
      return { hasil: `GAGAL membaca gambar dengan OCR: ${String((e && e.message) || e).slice(0, 100)}. Coba kirim ulang fotonya.` };
    }
    const teks = String((data && data.text) || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!teks) return { hasil: 'Tidak ada teks yang terbaca di gambar itu. Coba foto lebih tajam/terang atau potong lebih dekat ke tulisannya.' };
    const potong = teks.length > 1500 ? teks.slice(0, 1500) + '\n…(dipotong)' : teks;
    return { hasil: `Teks dari gambar (OCR, keyakinan ${Math.round((data.confidence || 0))}%):\n${potong}` };
  },
};
