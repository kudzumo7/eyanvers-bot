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

/* ============================ MODE OLAH ==================================
 * Membuat bingkai mulut terbuka dari potret yang sudah ada.
 *
 * Kenapa bukan generator gambar: aturan repo (dan penilaian owner) — avatar
 * tidak dibuat dengan AI. Yang dilakukan di sini murni pengolahan piksel:
 *   1. potong kotak kecil di sekitar mulut,
 *   2. regangkan ke bawah (mulut membuka, dagu ikut turun sedikit),
 *   3. tempel balik dengan topeng elips bertepi halus supaya tidak ada sambungan,
 *   4. simpan sebagai <id>-open.png dengan ukuran kanvas PERSIS sama.
 * Titik mulut tiap tokoh diukur manual dari potret (lihat MULUT di bawah) dan
 * bisa ditimpa lewat --x/--y/--w/--h.
 * ========================================================================== */
/* titik mulut (pusat, lebar, tinggi) pada potret asli */
const MULUT = {
  yume: { x: 300, y: 485, w: 26, h: 9 },
  sora: { x: 293, y: 516, w: 42, h: 27 },
};

async function olah() {
  const id = String(arg('id', '')).toLowerCase();
  if (!MULUT[id] && !arg('x', '')) { console.error('--id wajib dan harus punya titik mulut (yume/sora) atau beri --x --y --w --h'); return 2; }
  let sharp;
  try { sharp = require('sharp'); } catch (_) { console.error('sharp tidak terpasang'); return 2; }
  const tutup = path.join(FOLDER, id + '.png');
  const buka = path.join(FOLDER, id + '-open.png');
  if (!fs.existsSync(tutup)) { console.error('potret tidak ada: ' + tutup); return 2; }

  const asal = MULUT[id] || {};
  const mx = Math.round(Number(arg('x', asal.x)));
  const my = Math.round(Number(arg('y', asal.y)));
  const mw = Math.round(Number(arg('w', asal.w)));
  const mh = Math.round(Number(arg('h', asal.h)));
  const meta = await sharp(tutup).metadata();
  const W = meta.width, H = meta.height;

  /* ---- 1. ukur warna dari potret itu sendiri ----
     Tidak ada warna yang dikarang. Kulit diambil dari DAGU (di bawah mulut),
     bukan dari atas: di atas mulut ada bayangan hidung dan poni.
     CATATAN PENTING: sharp `.stats()` dihitung dari gambar MASUKAN dan
     mengabaikan `.extract()` di rantai yang sama — potongan harus dijadikan
     buffer dulu, baru diukur. */
  const rerata = async (kotak) => {
    const buf = await sharp(tutup).extract(kotak).toBuffer();
    const st = await sharp(buf).stats();
    return st.channels.slice(0, 3).map((c) => Math.round(c.mean));
  };
  const rgbKulit = await rerata({
    left: Math.max(0, Math.min(W - 28, mx - 14)),
    top: Math.max(0, Math.min(H - 6, my + Math.round(mh * 2.6) + 4)),
    width: 28, height: 6,
  });
  const rataMulut = await rerata({
    left: Math.max(0, mx - Math.round(mw / 2)), top: Math.max(0, my - Math.round(mh / 2)),
    width: mw, height: Math.max(4, mh),
  });
  const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  /* ---- 2. pilih cara kerja menurut BENTUK mulut, bukan warnanya ----
     Percobaan pertama memakai selisih terang kulit vs mulut; hasilnya salah
     (blush pipi dan bayangan dagu membuat mulut tertutup ikut dianggap
     terbuka). Penentu yang stabil adalah bentuk: mulut membuka jadi lebih
     TINGGI daripada lebar. Rasio tinggi/lebar > 0,5 → potret sudah bermulut
     terbuka (mis. Sora) dan cukup dibesarkan sedikit dari gambar aslinya,
     supaya bibir, gigi, dan bayangannya tetap karya owner. Selain itu (mis.
     Yume, mulut tertutup tipis) dibuatkan rongga mulut dari warna bibirnya. */
  const sudahBuka = mh / mw > 0.5;
  const cara = sudahBuka ? 'perbesar' : 'gambar';

  /* ---- 3. bersihkan mulut lama (hanya untuk cara 'gambar') ----
     Lajur kulit tipis di kiri mulut diregangkan mendatar menutupi kotak mulut;
     gradasi terang-gelap per baris (pipi → dagu) jadi tetap mengalir sehingga
     tidak muncul bercak warna rata. Topengnya elips bertepi halus di SEMUA
     sisi, bukan pita dengan tepi kiri-kanan keras — tepi keras itu sempat
     terlihat sebagai garis sambungan.
     Untuk cara 'perbesar' langkah ini dilewati: bingkai mulut asli yang
     dibesarkan sudah menutupi mulut lama, jadi tidak ada risiko dua mulut. */
  /* ---- 3. tidak ada penambalan kulit ----
     Percobaan pertama menambal mulut lama dengan kulit sekitar. Dua cara
     dicoba (lajur dari samping, lalu sambungan atas-bawah) dan keduanya masih
     menyisakan kotak samar, karena terang kulit berubah ke dua arah di wajah.
     Jalan yang bersih: mulut BARU dibuat sedikit lebih besar dari bibir lama
     dan menutupinya seluruhnya, jadi tidak ada bagian lama yang perlu ditambal.
     Ukuran di bawah dipilih supaya menutup bibir tertutup (yang tipis & lebar)
     di semua sisi, tanpa menjadi mulut raksasa. */
  let dasar = await sharp(tutup).png().toBuffer();

  /* ---- 4a. cara 'perbesar': mulut asli diskalakan sedikit, bukan digambar ---- */
  let lapis, lapisL, lapisT, lebarAkhir, tinggiAkhir;
  if (cara === 'perbesar') {
    const pw = Math.round(mw * 2.0), ph = Math.round(mh * 1.9);
    const px = Math.max(0, Math.min(W - pw, mx - Math.round(pw / 2)));
    const py = Math.max(0, Math.min(H - ph, my - Math.round(ph / 2)));
    const asli = await sharp(tutup).extract({ left: px, top: py, width: pw, height: ph }).toBuffer();
    lebarAkhir = Math.round(pw * 1.10);
    tinggiAkhir = Math.round(ph * 1.18);
    const besar = await sharp(asli).resize({ width: lebarAkhir, height: tinggiAkhir, fit: 'fill', kernel: 'lanczos3' }).toBuffer();
    const topeng = await sharp(Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + lebarAkhir + '" height="' + tinggiAkhir + '">'
      + '<defs><radialGradient id="m" cx="50%" cy="50%" r="50%">'
      + '<stop offset="62%" stop-color="#fff" stop-opacity="1"/>'
      + '<stop offset="100%" stop-color="#fff" stop-opacity="0"/>'
      + '</radialGradient></defs>'
      + '<ellipse cx="' + (lebarAkhir / 2) + '" cy="' + (tinggiAkhir / 2) + '" rx="' + (lebarAkhir / 2) + '" ry="' + (tinggiAkhir / 2) + '" fill="url(#m)"/></svg>'
    )).png().toBuffer();
    lapis = await sharp(besar).ensureAlpha().composite([{ input: topeng, blend: 'dest-in' }]).png().toBuffer();
    lapisL = Math.max(0, mx - Math.round(lebarAkhir / 2));
    lapisT = Math.max(0, Math.min(H - tinggiAkhir, my - Math.round(tinggiAkhir / 2) + Math.round(mh * 0.15)));
  } else {
    /* ---- 4b. cara 'gambar': rongga mulut kecil dari warna bibir sendiri ----
     Ukuran mulut baru TIDAK ditebak dari kelipatan koordinat. Bibir lama dicari
     dulu di piksel (piksel kemerahan yang lebih gelap dari kulit di sekitarnya),
     lalu mulut baru dibuat cukup besar untuk menutupinya, dan hasil akhirnya
     DIPERIKSA: kalau masih ada piksel bibir lama yang tertinggal di luar mulut
     baru, mulutnya dibesarkan dan diperiksa lagi (maksimal 4 putaran). Dengan
     begitu "menutupi" bukan klaim — ada angkanya. */
    const lum = (c) => (c[0] + c[1] + c[2]) / 3;
    /* Ambang dibuat ketat: percobaan pertama memakai selisih 34 dan hanya 14
       tingkat lebih gelap, hasilnya blush pipi ikut terhitung dan "bibir"
       terdeteksi 43×54 px. Bibir sungguhan jauh lebih merah dan lebih gelap
       daripada blush. */
    const ambangMerah = Math.max(52, Math.round((rgbKulit[0] - rgbKulit[1]) * 0.8));
    const ambangGelap = lum(rgbKulit) - 34;

    /* jendela pencarian: cukup luas untuk menampung bibir yang melengkung */
    const jw = Math.min(W, Math.round(mw * 2.2)), jh = Math.min(H, Math.round(mh * 4));
    const jx = Math.max(0, Math.min(W - jw, mx - Math.round(jw / 2)));
    const jy = Math.max(0, Math.min(H - jh, my - Math.round(jh / 2)));
    const mentah = await sharp(tutup).extract({ left: jx, top: jy, width: jw, height: jh })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const ch = mentah.info.channels;
    const pikselBibir = [];
    for (let y = 0; y < jh; y++) {
      for (let x = 0; x < jw; x++) {
        const i = (y * jw + x) * ch;
        const r = mentah.data[i], g = mentah.data[i + 1], b = mentah.data[i + 2];
        if ((r - g) > ambangMerah && (r + g + b) / 3 < ambangGelap) pikselBibir.push([jx + x, jy + y]);
      }
    }
    let kiri = mx - Math.round(mw / 2), kanan = mx + Math.round(mw / 2);
    let atas = my - Math.round(mh / 2), bawah = my + Math.round(mh / 2);
    if (pikselBibir.length) {
      kiri = Math.min(...pikselBibir.map((p) => p[0]));
      kanan = Math.max(...pikselBibir.map((p) => p[0]));
      atas = Math.min(...pikselBibir.map((p) => p[1]));
      bawah = Math.max(...pikselBibir.map((p) => p[1]));
    }
    /* bibir asli punya bayangan lembut 2–3 px di bawahnya; ikut ditutup */
    const pusatX = Math.round((kiri + kanan) / 2);
    const pusatY = Math.round((atas + bawah) / 2) + 1;
    const lebarBibir = kanan - kiri + 1;
    const tinggiBibir = bawah - atas + 1;

    /* Bayangan lembut di bawah bibir tidak terhitung sebagai "bibir" (terlalu
       muda), tetapi kalau dibiarkan ia tampak sebagai coretan di bawah mulut
       baru. Karena itu kotak kecil di sekitar bibir diisi kulit dulu — diambil
       dari baris di atas dan di bawah kotak, disambung gradien tegak — lalu
       mulut baru digambar di atasnya. Daerah yang diisi kecil dan hampir
       seluruhnya tertutup mulut, jadi sambungannya tidak terlihat. */
    const pb = 8;
    const kx = Math.max(0, kiri - pb), ky = Math.max(0, atas - pb);
    const kw = Math.min(W - kx, lebarBibir + pb * 2), kh = Math.min(H - ky, tinggiBibir + pb * 2);
    const atasBaris = await sharp(tutup).extract({
      left: kx, top: Math.max(0, ky - 6), width: kw, height: Math.min(6, Math.max(2, ky)),
    }).resize({ width: kw, height: kh, fit: 'fill', kernel: 'cubic' }).toBuffer();
    const bawahBaris = await sharp(tutup).extract({
      left: kx, top: Math.min(H - 6, ky + kh), width: kw, height: Math.min(6, Math.max(2, H - ky - kh)),
    }).resize({ width: kw, height: kh, fit: 'fill', kernel: 'cubic' }).toBuffer();
    const topengSambung = await sharp(Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + kw + '" height="' + kh + '">'
      + '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">'
      + '<stop offset="0%" stop-color="#fff" stop-opacity="0"/>'
      + '<stop offset="100%" stop-color="#fff" stop-opacity="1"/>'
      + '</linearGradient></defs>'
      + '<rect width="' + kw + '" height="' + kh + '" fill="url(#s)"/></svg>'
    )).png().toBuffer();
    const isiKulit = await sharp(atasBaris)
      .composite([{ input: await sharp(bawahBaris).ensureAlpha().composite([{ input: topengSambung, blend: 'dest-in' }]).png().toBuffer(), blend: 'over' }])
      .png().toBuffer();
    const topengTepi = await sharp(Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + (kw + 16) + '" height="' + (kh + 16) + '">'
      + '<rect x="8" y="8" width="' + kw + '" height="' + kh + '" fill="#fff"/></svg>'
    )).blur(3).extract({ left: 8, top: 8, width: kw, height: kh }).png().toBuffer();
    dasar = await sharp(dasar).composite([{
      input: await sharp(isiKulit).ensureAlpha().composite([{ input: topengTepi, blend: 'dest-in' }]).png().toBuffer(),
      left: kx, top: ky,
    }]).png().toBuffer();

    const rgbBibir = [
      Math.min(255, Math.round(rataMulut[0] * 1.04)),
      Math.round(rataMulut[1] * 0.55),
      Math.round(rataMulut[2] * 0.74),
    ];
    const gelap = hex(rgbBibir.map((v) => v * 0.34));
    const lidah = hex(rgbBibir.map((v) => v * 0.9 + 26));

    const gambarMulut = (lebar, tinggi) => {
      const cx2 = lebar / 2;
      return sharp(Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="' + lebar + '" height="' + tinggi + '">'
        + '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        + '<stop offset="0%" stop-color="' + gelap + '"/>'
        + '<stop offset="100%" stop-color="' + gelap + '" stop-opacity="0.82"/></linearGradient></defs>'
        + '<path d="M' + (lebar * 0.03) + ' ' + (tinggi * 0.40)
        + ' Q' + cx2 + ' ' + (tinggi * 0.01) + ' ' + (lebar * 0.97) + ' ' + (tinggi * 0.40)
        + ' Q' + cx2 + ' ' + (tinggi * 0.99) + ' ' + (lebar * 0.03) + ' ' + (tinggi * 0.40) + ' Z"'
        + ' fill="url(#g)" stroke="' + hex(rgbBibir) + '" stroke-width="0.8" stroke-opacity="0.85"/>'
        + '<ellipse cx="' + cx2 + '" cy="' + (tinggi * 0.60) + '" rx="' + (lebar * 0.24)
        + '" ry="' + (tinggi * 0.12) + '" fill="' + lidah + '" opacity="0.34"/>'
        + '</svg>'
      )).png().toBuffer();
    };

    /* sisa piksel bibir lama di luar kotak mulut baru */
    const hitungSisa = async (buf, kotak) => {
      const r = await sharp(buf).extract({ left: jx, top: jy, width: jw, height: jh })
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let n = 0;
      for (let y = 0; y < jh; y++) {
        for (let x = 0; x < jw; x++) {
          const gx = jx + x, gy = jy + y;
          if (gx >= kotak.x0 && gx <= kotak.x1 && gy >= kotak.y0 && gy <= kotak.y1) continue;
          const i = (y * jw + x) * ch;
          const rr = r.data[i], gg = r.data[i + 1], bb = r.data[i + 2];
          if ((rr - gg) > ambangMerah && (rr + gg + bb) / 3 < ambangGelap - 4) n++;
        }
      }
      return n;
    };

    let sisa = 0;
    let percobaan = [];
    let terpakai = null;
    for (let putaran = 0; putaran < 4; putaran++) {
      const lebar = Math.min(Math.round(mw * 1.5), Math.round(lebarBibir * 1.06) + 2 * putaran);
      const tinggi = Math.min(Math.round(mh * 3.2) + 4, Math.max(Math.round(tinggiBibir * 2.1), 15) + 2 * putaran);
      const x0 = Math.max(0, pusatX - Math.round(lebar / 2));
      const y0 = Math.max(0, pusatY - Math.round(tinggi * 0.5));
      const lapisMulut = await gambarMulut(lebar, tinggi);
      const calon = await sharp(dasar).composite([{ input: lapisMulut, left: x0, top: y0, blend: 'over' }]).png().toBuffer();
      sisa = await hitungSisa(calon, { x0, y0, x1: x0 + lebar, y1: y0 + tinggi });
      percobaan.push('coba ' + (putaran + 1) + ': ' + lebar + '×' + tinggi + ' → sisa ' + sisa);
      terpakai = { buf: calon, lebar, tinggi, x0, y0 };
      if (sisa === 0) break;
    }
    lapis = terpakai.buf;
    lapisL = 0; lapisT = 0;
    lebarAkhir = terpakai.lebar;
    tinggiAkhir = terpakai.tinggi;
    console.log('  bibir lama terdeteksi: ' + lebarBibir + '×' + tinggiBibir + ' px di (' + pusatX + ',' + pusatY + ')');
    percobaan.forEach((b) => console.log('    ' + b));
    /* hasil akhir sudah ditempel penuh; jangan ditempel ulang di bawah */
    dasar = terpakai.buf;
    lapis = null;
  }

  /* Keluaran dibuat 3 kanal seperti potret aslinya (tanpa alpha): mesin PNGTuber
     dan penampil gambar lama kadang memperlakukan PNG ber-alpha berbeda, dan
     kanvas ini memang tidak butuh tembus pandang. */
  const keluar = lapis
    ? await sharp(dasar).composite([{ input: lapis, left: lapisL, top: lapisT, blend: 'over' }]).png().toBuffer()
    : dasar;
  await sharp(keluar).removeAlpha().png({ compressionLevel: 9 }).toFile(buka);

  const m2 = await sharp(buka).metadata();
  if (m2.width !== W || m2.height !== H) { console.error('UKURAN BEDA — batalkan'); fs.unlinkSync(buka); return 1; }
  console.log('bingkai buka dibuat dari potret sendiri · ' + id + ' ' + W + '×' + H);
  console.log('  mulut (' + mx + ',' + my + ') ' + mw + '×' + mh + ' px · cara: ' + cara
    + ' → ' + lebarAkhir + '×' + tinggiAkhir + ' px');
  console.log('  kulit ' + hex(rgbKulit) + ' · rata mulut ' + hex(rataMulut));
  console.log('  ' + path.relative(AKAR, buka) + ' (' + Math.round(fs.statSync(buka).size / 1024) + ' KB)');
  console.log('Hapus berkas itu untuk kembali ke satu bingkai.');
  return 0;
}

if (adaFlag('cek')) process.exit(cek());
if (adaFlag('olah')) olah().then((k) => process.exit(k)).catch((e) => { console.error('GAGAL: ' + String(e.message).slice(0, 200)); process.exit(1); });
else process.exit(pasang());
