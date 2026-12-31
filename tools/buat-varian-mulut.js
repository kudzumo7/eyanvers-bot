'use strict';
/* ============================================================================
 * tools/buat-varian-mulut.js — menyiapkan bingkai "mulut terbuka" untuk VTuber.
 *
 * Kenapa alat ini ada
 *   Mesin PNGTuber butuh DUA bingkai: mulut tertutup (`<id>.png`) dan mulut
 *   terbuka (`<id>-open.png`). Selama bingkai kedua tidak ada, `mouthOpen`
 *   tidak mengubah apa pun — mulut tokoh memang tidak bergerak.
 *
 *   Gambar tokoh adalah milik owner (aturan repo: avatar TIDAK dibuat dengan
 *   generator gambar). Jadi bingkai "buka" harus datang dari gambar owner.
 *   Alat ini yang merapikannya: memotong & menyeragamkan ukuran supaya kedua
 *   bingkai TEPAT sama dimensinya — kalau beda satu piksel saja, mesin akan
 *   memantul/miring saat berganti bingkai.
 *
 * Pemakaian
 *   node tools/buat-varian-mulut.js --id yume --tutup gambar-tutup.png --buka gambar-buka.png
 *   node tools/buat-varian-mulut.js --cek        # keadaan varian sekarang
 *
 * Pilihan: --lebar 616 --tinggi 940 (bawaan mengikuti potret yang sudah ada)
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.join(__dirname, '..');
const FOLDER = path.join(AKAR, 'web', 'aset-vtuber');
const FFMPEG = path.join(AKAR, 'node_modules', 'ffmpeg-static', 'ffmpeg');

function arg(nama, bawaan) {
  const i = process.argv.indexOf('--' + nama);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : bawaan;
}
function adaFlag(nama) { return process.argv.includes('--' + nama); }

function ukuran(berkas) {
  /* ffprobe tidak ikut di ffmpeg-static; ffmpeg mencetak dimensi di stderr */
  const keluaran = require('child_process').spawnSync(FFMPEG, ['-i', berkas], { encoding: 'utf8' });
  const teks = String(keluaran.stderr || '');
  const m = teks.match(/Video:.*?[,\s](\d{2,5})x(\d{2,5})[\s,]/);
  return m ? { lebar: Number(m[1]), tinggi: Number(m[2]) } : null;
}

function rapikan(sumber, tujuan, lebar, tinggi) {
  /* scale + crop: penuhi kanvas lalu potong tengah, jadi tidak ada gambar
     gepeng. -frames:v 1 memastikan keluaran satu bingkai PNG. */
  const filter = `scale=${lebar}:${tinggi}:force_original_aspect_ratio=increase,crop=${lebar}:${tinggi}`;
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', sumber, '-vf', filter, '-frames:v', '1', tujuan], { stdio: 'pipe' });
  const st = fs.statSync(tujuan);
  return st.size;
}

function cek() {
  const id = arg('id', '');
  const daftar = id ? [id] : ['yume', 'sora'];
  console.log('Varian gambar VTuber di web/aset-vtuber/');
  let kurang = 0;
  for (const k of daftar) {
    const tertutup = path.join(FOLDER, k + '.png');
    const terbuka = path.join(FOLDER, k + '-open.png');
    const adaTertutup = fs.existsSync(tertutup);
    const adaTerbuka = fs.existsSync(terbuka);
    const u1 = adaTertutup ? ukuran(tertutup) : null;
    const u2 = adaTerbuka ? ukuran(terbuka) : null;
    const sama = !!(u1 && u2 && u1.lebar === u2.lebar && u1.tinggi === u2.tinggi);
    console.log('- ' + k + ': tertutup ' + (adaTertutup ? u1.lebar + '×' + u1.tinggi : 'TIDAK ADA')
      + ' · terbuka ' + (adaTerbuka ? u2.lebar + '×' + u2.tinggi : 'TIDAK ADA')
      + (adaTerbuka ? (sama ? ' · ukuran cocok' : ' · UKURAN BEDA — jalankan ulang alat ini') : ''));
    if (!adaTerbuka) kurang += 1;
  }
  if (kurang) {
    console.log('\n' + kurang + ' tokoh belum punya bingkai mulut terbuka → mulut belum bergerak.');
    console.log('Kirim dua gambar per tokoh (tutup & buka, tokoh sama, posisi sama), lalu:');
    console.log('  node tools/buat-varian-mulut.js --id <nama> --tutup <berkas-tutup> --buka <berkas-buka>');
    return 1;
  }
  console.log('\nSemua tokoh punya dua bingkai — mulut akan bergerak saat suara berbunyi.');
  return 0;
}

function pasang() {
  const id = String(arg('id', '')).toLowerCase();
  const tutup = arg('tutup', '');
  const buka = arg('buka', '');
  if (!/^[a-z0-9_-]{2,20}$/.test(id)) { console.error('--id wajib (huruf kecil, mis. yume)'); return 2; }
  for (const [nama, berkas] of [['--tutup', tutup], ['--buka', buka]]) {
    if (!berkas || !fs.existsSync(berkas)) { console.error(nama + ' tidak ditemukan: ' + berkas); return 2; }
  }
  if (!fs.existsSync(FFMPEG)) { console.error('ffmpeg tidak ada di ' + FFMPEG); return 2; }

  /* ukuran mengikuti potret yang sudah dipakai halaman, supaya tata letak
     tidak berubah; kalau belum ada, pakai 616×940 (potret Yume sekarang). */
  const potretLama = path.join(FOLDER, id + '.png');
  let lebar = Number(arg('lebar', 0));
  let tinggi = Number(arg('tinggi', 0));
  if (!lebar || !tinggi) {
    const u = fs.existsSync(potretLama) ? ukuran(potretLama) : null;
    lebar = u ? u.lebar : 616;
    tinggi = u ? u.tinggi : 940;
  }

  fs.mkdirSync(FOLDER, { recursive: true });
  const jalurTutup = path.join(FOLDER, id + '.png');
  const jalurBuka = path.join(FOLDER, id + '-open.png');
  const b1 = rapikan(tutup, jalurTutup, lebar, tinggi);
  const b2 = rapikan(buka, jalurBuka, lebar, tinggi);
  if (b1 < 10 * 1024 || b2 < 10 * 1024) {
    console.error('hasil terlalu kecil — gambar sumber kemungkinan rusak');
    return 1;
  }
  console.log('selesai · ' + id + ' ' + lebar + '×' + tinggi);
  console.log('  ' + path.relative(AKAR, jalurTutup) + ' (' + Math.round(b1 / 1024) + ' KB)');
  console.log('  ' + path.relative(AKAR, jalurBuka) + ' (' + Math.round(b2 / 1024) + ' KB)');
  console.log('Mulut akan bergerak saat suara berbunyi di halaman /vtuber.');
  return 0;
}

if (adaFlag('cek')) process.exit(cek());
process.exit(pasang());
