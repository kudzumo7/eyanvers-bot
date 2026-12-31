'use strict';
/* PLUGIN: potong_media — memotong/menghapus audio bagian awal-akhir video atau
 * audio (mis. ambil menit ke-2 sampai ke-3 dari rekaman panjang).
 * Nyata: ffmpeg-static menghasilkan berkas baru; hasilnya diperiksa ukurannya. */
const fs = require('fs');

function ffmpeg() {
  try { return require('ffmpeg-static'); } catch (_) { return 'ffmpeg'; }
}

module.exports = {
  label: 'potong audio/video',
  id: 'potong_media',
  keterangan: 'Memotong bagian tertentu dari video atau audio (mis. dari detik 30 sampai 75). Pakai kalau pengguna minta "potong" rekaman.',
  parameter: { berkas: 'nama berkas media di folder kerja', mulai: 'detik mulai (0 bila dari awal)', selesai: 'detik selesai', nama: 'nama berkas hasil (opsional)' },
  async jalankan(arg, konteks) {
    const alat = require('../lib/agen/alat');
    const { spawn } = require('child_process');
    const jalur = alat.jalurKerja(String(arg.berkas || ''));
    if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${String(arg.berkas || '')} tidak ada di folder kerja.` };
    const mulai = Math.max(0, Number(arg.mulai || 0));
    const selesai = Number(arg.selesai || 0);
    if (!Number.isFinite(mulai) || !Number.isFinite(selesai) || selesai <= mulai) {
      return { hasil: 'GAGAL: butuh "selesai" (detik) yang lebih besar dari "mulai".' };
    }
    const ext = (require('path').extname(jalur) || '.mp4').toLowerCase();
    const nama = alat.namaAman(String(arg.nama || `potong-${Date.now() % 100000}${ext}`).replace(/\.[a-z0-9]+$/i, '') + ext);
    const keluar = alat.jalurKerja(nama);

    const hasil = await new Promise((selesaiJanji) => {
      const p = spawn(ffmpeg(), ['-y', '-ss', String(mulai), '-to', String(selesai), '-i', jalur, '-c', 'copy', keluar]);
      let galat = '';
      p.stderr.on('data', (d) => { galat += String(d).slice(0, 400); });
      p.on('error', (e) => selesaiJanji({ ok: false, galat: String(e.message) }));
      p.on('close', (kode) => selesaiJanji({ ok: kode === 0, galat }));
    });
    if (!hasil.ok || !fs.existsSync(keluar) || fs.statSync(keluar).size < 1024) {
      try { fs.unlinkSync(keluar); } catch (_) {}
      return { hasil: `GAGAL memotong media: ${String(hasil.galat || 'ffmpeg gagal').replace(/\s+/g, ' ').slice(0, 160)}` };
    }
    return {
      hasil: `Media dipotong ${mulai}–${selesai} detik: ${nama} (${Math.max(1, Math.round(fs.statSync(keluar).size / 1024))} KB). Pakai kirim_berkas untuk mengirimnya.`,
      berkas: keluar,
    };
  },
};
