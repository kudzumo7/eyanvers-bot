'use strict';
/* ============================================================================
 * tools/cek-visi.js — apakah bot benar-benar BISA melihat gambar?
 *
 *   npm run cek:visi
 *
 * Membuat gambar uji (kotak merah bertulisan "HALO 42") DAN video uji (layar
 * biru 4 detik), mengirimkannya ke pembaca gambar, lalu memeriksa jawabannya.
 * Video ikut diuji karena jalurnya berbeda: mp4 diubah dulu menjadi frame
 * lewat ffmpeg, baru bisa dibaca model. Kalau model menjawab "merah" +
 * "HALO 42", berarti foto dari WhatsApp akan terbaca. Kalau tidak, alat ini
 * mencetak alasan tiap percobaan (mis. gemini 429/503) — bukan menebak.
 *
 * Butuh satu kunci penyedia gambar (GEMINI_API_KEY paling murah/gratis) dan
 * paket sharp untuk membuat gambarnya.
 * ========================================================================== */
require('dotenv').config();
const ai = require('../lib/ai');

async function buatGambar() {
  const sharp = require('sharp');
  const svg = Buffer.from(
    '<svg width="240" height="130" xmlns="http://www.w3.org/2000/svg">'
    + '<rect width="240" height="130" fill="#d81f1f"/>'
    + '<text x="120" y="82" font-family="DejaVu Sans" font-size="40" fill="#ffffff" text-anchor="middle">HALO 42</text>'
    + '</svg>',
  );
  return sharp(svg).png().toBuffer();
}

(async () => {
  console.log('='.repeat(60));
  console.log(' CEK PEMBACA GAMBAR');
  console.log('='.repeat(60));
  if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY) {
    console.log('⚠️  DILEWATI — tidak ada GEMINI_API_KEY / OPENROUTER_API_KEY.');
    process.exit(0);
  }
  const gambar = await buatGambar();
  const t0 = Date.now();
  const hasil = await ai.lihatGambar({
    gambar: { data: gambar.toString('base64'), mime: 'image/png' },
    prompt: 'Sebutkan warna latar dan tulisan yang terlihat. Jawab satu baris.',
  });
  const lama = ((Date.now() - t0) / 1000).toFixed(1);
  if (!hasil) {
    const alasan = ai.statusVisi().alasan.join(' · ') || 'tanpa alasan';
    console.log(`❌ BELUM BISA — ${lama} dtk · ${alasan}`);
    console.log('   Foto dari WhatsApp TIDAK akan terbaca sampai salah satu penyedia di atas pulih.');
    process.exit(1);
  }
  const teks = String(hasil.teks).toLowerCase();
  const benar = /merah|red/.test(teks) && /halo|42/.test(teks);
  console.log(`${benar ? '✅' : '⚠️ '} gambar · ${hasil.penyedia} · ${lama} dtk · "${String(hasil.teks).slice(0, 90)}"`);

  /* ---- video: mp4 → frame → dibaca ---- */
  let videoBenar = false;
  const ffmpeg = (() => { try { return require('ffmpeg-static'); } catch (_) { return null; } })();
  if (!ffmpeg) {
    console.log('⏭️  video · DILEWATI — ffmpeg-static tidak terpasang');
  } else {
    const { execFileSync } = require('child_process');
    const os = require('os');
    const path = require('path');
    const fs = require('fs');
    const mp4 = path.join(os.tmpdir(), 'cek-visi.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x1f6fd8:s=320x180:d=4', '-pix_fmt', 'yuv420p', '-y', mp4]);
    const alat = require('../lib/tools');
    const { frames, detik } = await alat.potonganVideo(fs.readFileSync(mp4), { jumlah: 3 });
    const t1 = Date.now();
    const hasilVideo = frames.length
      ? await ai.lihatGambar({ gambar: frames.map((f) => ({ data: f.png.toString('base64'), mime: 'image/png' })), prompt: 'Sebutkan warna dominan potongan video ini. Satu kata.' })
      : null;
    const teksVideo = String((hasilVideo && hasilVideo.teks) || '').toLowerCase();
    videoBenar = !!hasilVideo && /biru|blue/.test(teksVideo);
    console.log(`${videoBenar ? '✅' : '⚠️ '} video · ${detik.toFixed(0)} dtk · ${frames.length} frame · ${((Date.now() - t1) / 1000).toFixed(1)} dtk · "${String((hasilVideo && hasilVideo.teks) || '').slice(0, 60)}"`);
    try { fs.rmSync(mp4, { force: true }); } catch (_) {}
  }

  const semua = benar && videoBenar;
  console.log(semua
    ? '   Foto DAN video terbaca dengan benar.'
    : '   Ada yang belum benar — lihat baris ⚠️ di atas.');
  process.exit(semua ? 0 : 1);
})().catch((e) => { console.log('❌ GAGAL: ' + ((e && e.message) || e)); process.exit(1); });
