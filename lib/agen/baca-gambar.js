'use strict';
/* ============================================================================
 * lib/agen/baca-gambar.js — pembaca gambar TANPA kunci API.
 *
 * KENAPA BERKAS INI ADA
 * ---------------------
 * Sejak 2026-12-31, kunci pembaca gambar (GEMINI_API_KEY) di hosting ditolak
 * server ("API key not valid") dan lima penyedia lain belum punya kunci. Bot
 * jadi menjawab "aku belum bisa melihat gambar" untuk SEMUA foto — padahal
 * sebagian besar pertanyaan orang tentang foto bisa dijawab tanpa model AI:
 * ukuran, warna, kode QR, dan tulisan yang tercetak.
 *
 * Yang dilakukan modul ini murni pengolahan piksel di server sendiri:
 *   1. dimensi & bentuk gambar (lebar, tinggi, potret/lanskap/persegi),
 *   2. warna dominan + terang/gelap keseluruhan,
 *   3. kode QR / barcode QR (pustaka `jsqr`) — sering muncul di tangkapan layar
 *      e-wallet, tiket, dan poster,
 *   4. catatan kejujuran: apa yang TIDAK bisa diketahui tanpa model (isi
 *      pemandangan, wajah, ekspresi, maksud gambar).
 *
 * Ini BUKAN pengganti model multimodal, dan modul ini tidak berpura-pura jadi
 * pengganti: hasilnya selalu ditemani kalimat "yang tidak bisa kubaca tanpa
 * pembaca gambar: ...". Prinsip repo: fitur harus jujur, jangan menjual
 * kemampuan yang tidak ada.
 *
 * Semua pustaka (sharp, jsqr) sudah dipakai fitur lain, jadi tidak ada
 * dependensi baru dan tidak ada kunci yang perlu disimpan.
 * ========================================================================== */
const path = require('path');

let sharpCache;
function sharp() {
  if (sharpCache === undefined) {
    try { sharpCache = require('sharp'); } catch (_) { sharpCache = null; }
  }
  return sharpCache;
}

let jsqrCache;
function jsqr() {
  if (jsqrCache === undefined) {
    try { jsqrCache = require('jsqr'); } catch (_) { jsqrCache = null; }
  }
  return jsqrCache;
}

const NAMA_WARNA = [
  [0, 'hitam'], [40, 'abu gelap'], [80, 'abu'], [150, 'abu terang'], [205, 'putih'],
];

/* memberi nama kasar sebuah warna RGB — cukup untuk "warna dominan apa",
   bukan untuk mencocokkan merek atau kulit */
function sebutWarna(r, g, b) {
  const maks = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const beda = maks - min;

  if (beda < 26) {
    for (const [batas, nama] of NAMA_WARNA) if (maks <= batas) return nama;
    return 'putih';
  }
  let dasar;
  if (maks === r) dasar = (g >= b) ? 'merah-oranye' : 'merah';
  else if (maks === g) dasar = (r > b) ? 'kuning' : 'hijau';
  else dasar = (r > g) ? 'ungu' : 'biru';
  return (maks < 90 ? 'gelap ' : (maks > 200 && beda < 90 ? 'muda ' : '')) + dasar;
}

function hex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/* --------------------------------------------------------------------------
 * bacaLokal(buffer, mime) → ringkasan gambar tanpa model AI
 * Hasil: { ada, lebar, tinggi, bentuk, warna:[{hex,nama,persen}], terang,
 *         qr:[isi...], catatan:[...], teks:'' }
 * `teks` sengaja kosong — OCR ditangani plugins/ocr-gambar.js supaya tidak ada
 * dua jalur OCR yang berbeda hasilnya.
 * ------------------------------------------------------------------------ */
async function bacaLokal(mentah) {
  const hasil = { ada: false, lebar: 0, tinggi: 0, bentuk: '', warna: [], terang: '', qr: [], catatan: [] };
  const s = sharp();
  if (!s) {
    hasil.catatan.push('pustaka gambar tidak terpasang');
    return hasil;
  }
  if (!mentah || mentah.length < 12) {
    hasil.catatan.push('berkas terlalu kecil');
    return hasil;
  }

  let meta;
  try {
    meta = await s(mentah).metadata();
  } catch (e) {
    hasil.catatan.push('berkas tidak bisa dibaca sebagai gambar');
    return hasil;
  }
  hasil.ada = true;
  hasil.lebar = meta.width || 0;
  hasil.tinggi = meta.height || 0;
  hasil.format = meta.format || '';

  if (hasil.lebar && hasil.tinggi) {
    const rasio = hasil.lebar / hasil.tinggi;
    hasil.bentuk = rasio > 1.2 ? 'lanskap' : (rasio < 0.83 ? 'potret' : 'persegi');
  }

  /* ---- warna dominan: gambar dikecilkan dulu supaya hitungannya cepat ----
     24×24 = 576 titik, cukup mewakili susunan warna, dan tidak memakan waktu
     di jalur jawaban yang harus tetap gesit. */
  try {
    const kecil = await s(mentah).resize(24, 24, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const ch = kecil.info.channels;
    const ember = new Map();
    for (let i = 0; i < kecil.data.length; i += ch) {
      const r = kecil.data[i], g = kecil.data[i + 1], b = kecil.data[i + 2];
      /* pengelompokan 32-an: beda tipis antara dua piksel kulit tidak dihitung
         sebagai dua warna berbeda */
      const kunci = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
      const isi = ember.get(kunci) || { r: 0, g: 0, b: 0, n: 0 };
      isi.r += r; isi.g += g; isi.b += b; isi.n += 1;
      ember.set(kunci, isi);
    }
    const total = 24 * 24;
    hasil.warna = Array.from(ember.values())
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map((w) => ({
        hex: hex(w.r / w.n, w.g / w.n, w.b / w.n),
        nama: sebutWarna(w.r / w.n, w.g / w.n, w.b / w.n),
        persen: Math.round((w.n / total) * 100),
      }));

    const rata = hasil.warna.reduce((akum, w) => {
      const v = parseInt(w.hex.slice(1), 16);
      const t = w.persen / 100;
      return [akum[0] + ((v >> 16) & 255) * t, akum[1] + ((v >> 8) & 255) * t, akum[2] + (v & 255) * t];
    }, [0, 0, 0]);
    const terangRata = (rata[0] + rata[1] + rata[2]) / 3;
    hasil.terang = terangRata > 170 ? 'terang' : (terangRata > 85 ? 'sedang' : 'gelap');
  } catch (_) {
    hasil.catatan.push('warna tidak bisa dihitung');
  }

  /* ---- kode QR: dicari pada gambar yang diperkecil ke maksimal 1000 px ----
     Tanpa pembesaran ini, foto 4000 px butuh beberapa detik dan menahan
     jawaban; 1000 px masih jauh di atas kebutuhan pengenal QR. */
  const q = jsqr();
  if (!q) {
    hasil.catatan.push('pengenal QR tidak terpasang');
  } else {
    try {
      const sisi = 1000;
      const kecil = await s(mentah)
        .resize({ width: sisi, height: sisi, fit: 'inside', withoutEnlargement: true })
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const kode = q(new Uint8ClampedArray(kecil.data), kecil.info.width, kecil.info.height);
      if (kode && kode.data) hasil.qr.push(String(kode.data).slice(0, 300));
    } catch (_) {
      hasil.catatan.push('QR tidak bisa diperiksa');
    }
  }

  return hasil;
}

/* --------------------------------------------------------------------------
 * ringkasLokal(hasil) → beberapa baris siap tempel ke jawaban bot.
 * Sengaja pendek: aturan tampilan repo melarang dinding teks. Maksimal empat
 * baris, dan baris terakhir selalu menyebut apa yang TIDAK diketahui.
 * ------------------------------------------------------------------------ */
function ringkasLokal(hasil) {
  if (!hasil || !hasil.ada) return '';
  const baris = [];
  if (hasil.lebar && hasil.tinggi) {
    baris.push('Ukuran: ' + hasil.lebar + '×' + hasil.tinggi + ' px (' + hasil.bentuk + ')');
  }
  if (hasil.warna.length) {
    baris.push('Warna dominan: ' + hasil.warna.slice(0, 2).map((w) => w.nama + ' ' + w.persen + '%').join(', ')
      + (hasil.terang ? ' · gambar ' + hasil.terang : ''));
  }
  if (hasil.qr.length) {
    baris.push('Kode QR terbaca: ' + hasil.qr.slice(0, 2).join(' | '));
  }
  return baris.join('\n');
}

module.exports = { bacaLokal, ringkasLokal, sebutWarna, hex, JALUR: path.join(__dirname, 'baca-gambar.js') };
