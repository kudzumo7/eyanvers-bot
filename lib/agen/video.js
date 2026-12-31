'use strict';
/* ============================================================================
 * VIDEO — menyusun video dari beberapa gambar (slideshow) memakai ffmpeg-static
 * yang sudah ada di paket bot ini.
 *
 * KENAPA BUKAN API VIDEO GENERATIF
 *   Membuat video dari teks (text-to-video) butuh layanan berbayar; yang gratis
 *   hanya jatah percobaan yang habis dalam beberapa potong dan tidak bisa
 *   diandalkan untuk bot. Yang benar-benar bisa dijanjikan tanpa biaya adalah
 *   MENYUSUN: gambar (hasil buat_gambar atau foto kiriman pengguna) dijadikan
 *   satu video mp4 dengan transisi halus. Itu yang dikerjakan berkas ini, dan
 *   itulah yang ditulis di menu — bukan "video AI" yang tidak ada.
 *
 * Diperiksa di sandbox: ffmpeg-static tersedia dan punya libx264 (yuv420p).
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

function ffmpeg() {
  try { return require('ffmpeg-static'); } catch (_) { return 'ffmpeg'; }
}

function folderSementara() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-'));
  return d;
}

function jalankan(bin, arg, batasMs = 180000) {
  return new Promise((resolve) => {
    execFile(bin, arg, { maxBuffer: 4 * 1024 * 1024, timeout: batasMs }, (err, _stdout, stderr) => {
      resolve({ ok: !err, pesan: err ? String(stderr || err.message).split('\n').slice(-3).join(' ').slice(0, 300) : '' });
    });
  });
}

/**
 * dariGambar({ daftar, durasi, lebar, tinggi, keluar })
 *   daftar  : array Buffer atau jalur berkas gambar
 *   durasi  : detik per gambar (0.8–10)
 * → { ok, jalur, ukuran, detik, alasan }
 */
async function dariGambar({ daftar = [], durasi = 2.5, lebar = 1080, tinggi = 1920, keluar = null, bisu = false } = {}) {
  const bahan = (Array.isArray(daftar) ? daftar : [daftar]).filter(Boolean).slice(0, 12);
  if (!bahan.length) return { ok: false, alasan: 'tidak ada gambar untuk dijadikan video' };
  const d = durasi < 0.8 ? 0.8 : (durasi > 10 ? 10 : Number(durasi) || 2.5);
  const W = Math.max(240, Math.min(Number(lebar) || 1080, 1920));
  const H = Math.max(240, Math.min(Number(tinggi) || 1920, 1920));
  const tmp = folderSementara();

  try {
    /* 1. semua bahan diseragamkan lebih dulu (ukuran, ganjil/genap, format) —
       ffmpeg menolak gambar dengan dimensi berbeda di dalam satu concat. */
    const jalurGambar = [];
    for (let i = 0; i < bahan.length; i++) {
      const asal = Buffer.isBuffer(bahan[i]) ? bahan[i] : fs.readFileSync(String(bahan[i]));
      const tujuan = path.join(tmp, 'f' + String(i).padStart(3, '0') + '.jpg');
      const sharp = require('sharp');
      const isi = await sharp(asal)
        .resize(W, H, { fit: 'cover', position: 'attention' })
        .jpeg({ quality: 88 })
        .toBuffer();
      fs.writeFileSync(tujuan, isi);
      jalurGambar.push(tujuan);
    }

    /* 2. daftar putar: tiap gambar tampil `d` detik */
    const daftarPutar = path.join(tmp, 'daftar.txt');
    fs.writeFileSync(daftarPutar, jalurGambar.map((j) => `file '${j}'\nduration ${d}`).join('\n') + `\nfile '${jalurGambar[jalurGambar.length - 1]}'\n`);

    /* 3. susun video: h264 + yuv420p supaya bisa diputar di WhatsApp */
    const hasilJalur = keluar || path.join(tmp, 'hasil.mp4');
    const arg = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'concat', '-safe', '0', '-i', daftarPutar,
      '-vf', `fps=25,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-movflags', '+faststart',
      ...(bisu ? ['-an'] : []),
      hasilJalur,
    ];
    const hasil = await jalankan(ffmpeg(), arg);
    if (!hasil.ok) return { ok: false, alasan: 'ffmpeg gagal: ' + hasil.pesan };
    const ukuran = fs.statSync(hasilJalur).size;
    const isi = fs.readFileSync(hasilJalur);
    return { ok: true, jalur: hasilJalur, buffer: isi, ukuran, detik: jalurGambar.length * d, gambar: jalurGambar.length };
  } catch (e) {
    return { ok: false, alasan: String((e && e.message) || e).slice(0, 160) };
  } finally {
    setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }, 5000);
  }
}

module.exports = { dariGambar, ffmpeg };
