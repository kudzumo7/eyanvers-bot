'use strict';
/* ============================================================================
 * DESAIN — mesin desain di dalam bot.
 *
 * APA INI
 *   Membuat gambar desain yang benar-benar bisa dipakai (poster, kutipan, promo,
 *   thumbnail, dan mockup UI aplikasi) langsung dari teks, tanpa membuka
 *   Canva/Figma dan tanpa kunci API.
 *
 * KENAPA DI DALAM BOT, BUKAN LEWAT CANVA/FIGMA
 *   Diperiksa 31-12-2026 pada API resmi keduanya:
 *     • Figma REST hanya bisa MEMBACA berkas (file, node, style, export gambar)
 *       dan menulis komentar/webhook — TIDAK ada endpoint untuk membuat desain.
 *     • Canva Connect hanya bisa membuat desain KOSONG dari preset, mengimpor
 *       berkas, dan mengisi brand template (khusus Enterprise). Tidak ada
 *       "buat poster dari teks".
 *   Jadi membuat desain harus dikerjakan sendiri. Kanvas dipakai: @napi-rs/canvas
 *   (sudah menjadi dependensi bot) — teks diukur sungguhan (measureText), bukan
 *   ditebak jumlah hurufnya.
 *
 * SISTEM DESAIN (bukan asal tempel)
 *   • Grid 8 px, margin aman 6% sisi terpendek.
 *   • Skala huruf turun otomatis supaya judul tidak pernah terpotong.
 *   • Warna: latar gelap + satu aksen; aksen bisa diganti (env DESAIN_AKSEN).
 *   • Semua sudut membulat konsisten (radius = 1.5 × grid).
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const GRID = 8;
const RADIUS = GRID * 1.5;

const SISTEM = {
  latar: process.env.DESAIN_LATAR || '#0B0F14',
  permukaan: process.env.DESAIN_PERMUKAAN || '#151C26',
  garis: '#243040',
  tinta: '#EAF0F7',
  redup: '#9AA7B6',
  aksen: process.env.DESAIN_AKSEN || '#4C8DFF',
  aksen2: process.env.DESAIN_AKSEN2 || '#22D3A6',
  font: process.env.DESAIN_FONT || 'DejaVu Sans',
  brand: process.env.BOT_NAME || 'EYANVERS',
};

const UKURAN = {
  story: { w: 1080, h: 1920 },       /* status/IG story */
  post: { w: 1080, h: 1350 },        /* feed IG potret */
  persegi: { w: 1080, h: 1080 },     /* feed persegi */
  sampul: { w: 1200, h: 630 },       /* sampul tautan/FB */
  thumb: { w: 1280, h: 720 },        /* thumbnail YouTube */
  kartu: { w: 1080, h: 600 },        /* kartu pengumuman */
  ui: { w: 390, h: 844 },            /* mockup layar HP (skala 1x) */
};

function hex2rgb(h) {
  const t = String(h || '').replace('#', '');
  const n = t.length === 3 ? t.split('').map((c) => c + c).join('') : t;
  const v = parseInt(n || '000000', 16);
  return { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
}
function rgba(h, a) { const { r, g, b } = hex2rgb(h); return `rgba(${r},${g},${b},${a})`; }
function campur(a, b, t) {
  const x = hex2rgb(a); const y = hex2rgb(b);
  const f = (p, q) => Math.round(p + (q - p) * t);
  return '#' + [f(x.r, y.r), f(x.g, y.g), f(x.b, y.b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/* ---------------- teks: ukur, bungkus, kecilkan sampai pas ---------------- */
function bungkus(ctx, teks, maksLebar) {
  const kata = String(teks || '').split(/\s+/).filter(Boolean);
  const baris = [];
  let kini = '';
  for (const k of kata) {
    const coba = kini ? kini + ' ' + k : k;
    if (ctx.measureText(coba).width <= maksLebar || !kini) kini = coba;
    else { baris.push(kini); kini = k; }
  }
  if (kini) baris.push(kini);
  return baris;
}

/**
 * Kecilkan ukuran huruf sampai teks muat dalam `maksBaris` baris.
 *
 * ATURAN KERAS: TIDAK PERNAH MEMBUANG KATA. Versi lama memotong sisa baris
 * (`.slice(0, maksBaris)`), jadi judul panjang kehilangan ekornya — kalimatnya
 * berubah arti tanpa ada yang tahu. Sekarang huruf terus mengecil sampai batas
 * aman (14 px); kalau masih lebih dari `maksBaris` baris, semua baris tetap
 * dikembalikan dan pemanggil yang mengatur ruangnya.
 */
function pasHuruf(ctx, teks, { maksLebar, maksBaris = 4, mulai = 96, minimum = 22, tebal = 'bold', keluarga = SISTEM.font }) {
  const batasBawah = Math.max(14, Math.min(minimum, mulai));
  let ukuran = mulai;
  while (ukuran >= batasBawah) {
    ctx.font = `${tebal} ${ukuran}px "${keluarga}"`;
    const baris = bungkus(ctx, teks, maksLebar);
    if (baris.length <= maksBaris) return { ukuran, baris };
    ukuran -= 2;
  }
  ukuran = 14;
  ctx.font = `${tebal} ${ukuran}px "${keluarga}"`;
  return { ukuran, baris: bungkus(ctx, teks, maksLebar) };
}

/* PENTING: font di-set di sini, bukan diwarisi. Dulu fungsi ini hanya mengatur
   warna, sehingga judul tergambar dengan font SISA dari pengukuran terakhir
   (font subjudul yang kecil) — hasilnya judul raksasa jadi mungil dan berjarak
   aneh. ctx.font adalah keadaan bersama, bukan milik satu blok. */
function tulisBaris(ctx, baris, x, y, tinggi, warna, ukuran = null, tebal = 'bold', keluarga = SISTEM.font) {
  if (ukuran) ctx.font = `${tebal} ${ukuran}px "${keluarga}"`;
  ctx.fillStyle = warna;
  baris.forEach((b, i) => ctx.fillText(b, x, y + i * tinggi));
}

function pil(ctx, teks, x, y, { isi = SISTEM.aksen, warna = '#06111F', padding = 20, ukuran = 28 } = {}) {
  ctx.font = `bold ${ukuran}px "${SISTEM.font}"`;
  const lebar = ctx.measureText(teks).width + padding * 2;
  const tinggi = ukuran + padding;
  ctx.fillStyle = isi;
  ctx.beginPath();
  ctx.roundRect(x, y, lebar, tinggi, tinggi / 2);
  ctx.fill();
  ctx.fillStyle = warna;
  ctx.textBaseline = 'middle';
  ctx.fillText(teks, x + padding, y + tinggi / 2 - 1);
  ctx.textBaseline = 'alphabetic';
  return { lebar, tinggi };
}

/* ---------------- latar: gelap + cahaya aksen (bukan warna datar) -------- */
function latarDasar(ctx, w, h, aksen = SISTEM.aksen) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, campur(SISTEM.latar, aksen, 0.10));
  g.addColorStop(0.55, SISTEM.latar);
  g.addColorStop(1, campur(SISTEM.latar, '#000000', 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const r = Math.max(w, h) * 0.55;
  const c = ctx.createRadialGradient(w * 0.86, h * 0.08, 0, w * 0.86, h * 0.08, r);
  c.addColorStop(0, rgba(aksen, 0.38));
  c.addColorStop(1, rgba(aksen, 0));
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, w, h);

  /* garis halus: memberi kesan "dirancang", bukan tempelan */
  ctx.strokeStyle = rgba('#FFFFFF', 0.04);
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += GRID * 8) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
}

/* ---------------- template ---------------- */
function poster(ctx, w, h, o, warna) {
  const m = Math.round(Math.min(w, h) * 0.065);
  latarDasar(ctx, w, h, warna);

  const barisBawah = Math.round(w * 0.045);
  const batasBawah = h - m - barisBawah - GRID * 4;
  const atas = m + (o.kicker ? Math.round(w * 0.055) : 0);
  const ruang = batasBawah - atas;

  const gapKepala = Math.round(w * 0.058);
  const gapPoin = Math.round(w * 0.052);
  const langkahPoin = Math.round(w * 0.059);

  /* SEMUA blok diukur dulu, baru ditata: blok isi diletakkan di tengah ruang
     antara kepala halaman dan baris brand, jadi tidak ada lagi lubang besar di
     bawah atau tabrakan di atas. */
  const susun = (ukuranMulai) => {
    const kepala = pasHuruf(ctx, o.judul || 'Judul', {
      maksLebar: w - m * 2, maksBaris: 3, mulai: ukuranMulai, minimum: Math.round(w * 0.048),
    });
    const tinggiKepala = kepala.baris.length * kepala.ukuran * 1.08;
    let sub = null; let tinggiSub = 0;
    if (o.subjudul) {
      sub = pasHuruf(ctx, o.subjudul, {
        maksLebar: w - m * 2 - w * 0.01, maksBaris: 3,
        mulai: Math.round(w * 0.042), minimum: Math.round(w * 0.028), tebal: 'normal',
      });
      tinggiSub = sub.baris.length * sub.ukuran * 1.38;
    }
    const poin = (Array.isArray(o.poin) ? o.poin : []).slice(0, 5);
    const tinggiPoin = poin.length * langkahPoin;
    const total = tinggiKepala + (sub ? gapKepala + tinggiSub : 0) + (poin.length ? gapPoin + tinggiPoin : 0);
    return { kepala, tinggiKepala, sub, tinggiSub, poin, tinggiPoin, total };
  };

  let tata = susun(Math.round(w * 0.105));
  let coba = Math.round(w * 0.105);
  while (tata.total > ruang && coba > w * 0.055) {
    coba -= 4;
    tata = susun(coba);
  }

  const mulai = atas + Math.max(0, (ruang - tata.total) / 2);

  if (o.kicker) {
    ctx.font = `bold ${Math.round(w * 0.021)}px "${SISTEM.font}"`;
    ctx.fillStyle = rgba('#FFFFFF', 0.8);
    ctx.fillText(String(o.kicker).toUpperCase().slice(0, 40), m, m + w * 0.028);
  }

  let y = mulai + tata.kepala.ukuran * 0.82;
  tulisBaris(ctx, tata.kepala.baris, m, y, tata.kepala.ukuran * 1.08, SISTEM.tinta, tata.kepala.ukuran, 'bold');
  y += (tata.kepala.baris.length - 1) * tata.kepala.ukuran * 1.08;

  if (tata.sub) {
    y += gapKepala + tata.sub.ukuran * 0.82;
    tulisBaris(ctx, tata.sub.baris, m, y, tata.sub.ukuran * 1.38, SISTEM.redup, tata.sub.ukuran, 'normal');
    y += (tata.sub.baris.length - 1) * tata.sub.ukuran * 1.38;
  }

  if (tata.poin.length) {
    ctx.font = `normal ${Math.round(w * 0.031)}px "${SISTEM.font}"`;
    y += gapPoin;
    for (const p of tata.poin) {
      ctx.fillStyle = warna;
      ctx.beginPath(); ctx.arc(m + GRID, y - w * 0.009, w * 0.0085, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = SISTEM.tinta;
      ctx.fillText(String(p).slice(0, 70), m + GRID * 4, y);
      y += langkahPoin;
    }
  }

  ctx.fillStyle = rgba('#FFFFFF', 0.42);
  ctx.font = `bold ${Math.round(w * 0.024)}px "${SISTEM.font}"`;
  ctx.fillText(SISTEM.brand, m, h - m);
  if (o.cta) {
    ctx.font = `bold ${Math.round(w * 0.024)}px "${SISTEM.font}"`;
    const t = String(o.cta).slice(0, 26);
    const lebar = ctx.measureText(t).width + 36;
    pil(ctx, t, w - m - lebar, h - m - Math.round(w * 0.034), { isi: warna, ukuran: Math.round(w * 0.024) });
  }
}

function kutipan(ctx, w, h, o, warna) {
  const m = Math.round(Math.min(w, h) * 0.09);
  latarDasar(ctx, w, h, warna);
  ctx.fillStyle = rgba(warna, 0.9);
  ctx.font = `bold ${Math.round(h * 0.22)}px "${SISTEM.font}"`;
  ctx.fillText('“', m, h * 0.3);
  const q = pasHuruf(ctx, o.judul || 'Kutipan', { maksLebar: w - m * 2, maksBaris: 6, mulai: Math.round(w * 0.085), minimum: Math.round(w * 0.04), tebal: 'bold' });
  tulisBaris(ctx, q.baris, m, h * 0.46, q.ukuran * 1.28, SISTEM.tinta, q.ukuran, 'bold');
  if (o.subjudul) {
    ctx.font = `normal ${Math.round(w * 0.035)}px "${SISTEM.font}"`;
    ctx.fillStyle = SISTEM.redup;
    ctx.fillText('— ' + String(o.subjudul).slice(0, 48), m, h * 0.46 + q.baris.length * q.ukuran * 1.28 + GRID * 3);
  }
}

function promo(ctx, w, h, o, warna) {
  const m = Math.round(Math.min(w, h) * 0.07);
  latarDasar(ctx, w, h, warna);
  pil(ctx, o.kicker ? String(o.kicker).toUpperCase().slice(0, 22) : 'PROMO', m, m, { isi: warna, ukuran: Math.round(w * 0.026) });
  const angka = pasHuruf(ctx, o.judul || 'DISKON', { maksLebar: w - m * 2, maksBaris: 2, mulai: Math.round(w * 0.2), minimum: Math.round(w * 0.07) });
  tulisBaris(ctx, angka.baris, m, h * 0.48, angka.ukuran * 1.02, SISTEM.tinta, angka.ukuran, 'bold');
  const y2 = h * 0.48 + angka.baris.length * angka.ukuran * 1.02;
  if (o.subjudul) {
    const sub = pasHuruf(ctx, o.subjudul, { maksLebar: w - m * 2, maksBaris: 2, mulai: Math.round(w * 0.05), minimum: Math.round(w * 0.032), tebal: 'normal' });
    tulisBaris(ctx, sub.baris, m, y2 + GRID * 2, sub.ukuran * 1.35, SISTEM.redup, sub.ukuran, 'normal');
  }
  if (o.cta) pil(ctx, String(o.cta).slice(0, 26), m, h - m - Math.round(w * 0.08), { isi: warna, ukuran: Math.round(w * 0.038) });
  ctx.font = `bold ${Math.round(w * 0.024)}px "${SISTEM.font}"`;
  ctx.fillStyle = rgba('#FFFFFF', 0.45);
  ctx.fillText(SISTEM.brand, w - m - ctx.measureText(SISTEM.brand).width, h - m);
}

function thumbnail(ctx, w, h, o, warna) {
  latarDasar(ctx, w, h, warna);
  const m = Math.round(h * 0.09);
  ctx.fillStyle = rgba('#000000', 0.35);
  const g = ctx.createLinearGradient(0, h * 0.35, 0, h);
  g.addColorStop(0, rgba('#000000', 0)); g.addColorStop(1, rgba('#000000', 0.75));
  ctx.fillStyle = g; ctx.fillRect(0, h * 0.35, w, h * 0.65);
  if (o.kicker) pil(ctx, String(o.kicker).toUpperCase().slice(0, 18), m, m, { isi: warna, ukuran: Math.round(h * 0.05) });
  const judul = pasHuruf(ctx, o.judul || 'Judul Video', { maksLebar: w - m * 2, maksBaris: 2, mulai: Math.round(h * 0.19), minimum: Math.round(h * 0.08) });
  const y = h - m - (judul.baris.length - 1) * judul.ukuran * 1.08 - judul.ukuran;
  tulisBaris(ctx, judul.baris, m, y, judul.ukuran * 1.08, '#FFFFFF', judul.ukuran, 'bold');
  ctx.fillStyle = warna;
  ctx.fillRect(m, y + judul.ukuran * 0.35, Math.round(w * 0.12), Math.round(GRID * 1.5));
}

function kartu(ctx, w, h, o, warna) {
  const m = Math.round(h * 0.09);
  latarDasar(ctx, w, h, warna);
  ctx.fillStyle = rgba('#FFFFFF', 0.04);
  ctx.beginPath(); ctx.roundRect(m, m, w - m * 2, h - m * 2, RADIUS * 2); ctx.fill();
  ctx.strokeStyle = rgba('#FFFFFF', 0.08); ctx.lineWidth = 2; ctx.stroke();
  const judul = pasHuruf(ctx, o.judul || 'Pengumuman', { maksLebar: w - m * 4, maksBaris: 2, mulai: Math.round(h * 0.13), minimum: Math.round(h * 0.06) });
  tulisBaris(ctx, judul.baris, m * 2, m * 2 + judul.ukuran, judul.ukuran * 1.1, SISTEM.tinta, judul.ukuran, 'bold');
  if (o.subjudul) {
    ctx.font = `normal ${Math.round(h * 0.048)}px "${SISTEM.font}"`;
    const sub = bungkus(ctx, o.subjudul, w - m * 4).slice(0, 3);
    tulisBaris(ctx, sub, m * 2, m * 2 + judul.ukuran + judul.baris.length * judul.ukuran * 1.1 + GRID * 2, h * 0.068, SISTEM.redup, Math.round(h * 0.048), 'normal');
  }
  ctx.font = `bold ${Math.round(h * 0.038)}px "${SISTEM.font}"`;
  ctx.fillStyle = warna;
  ctx.fillText(SISTEM.brand, m * 2, h - m * 2);
}

/* Mockup UI: layar aplikasi (status bar, app bar, kartu daftar, nav bawah).
   Semua digambar dari nol — bukan tangkapan layar aplikasi lain. */
function ui(ctx, w, h, o, warna) {
  const skala = Number(process.env.DESAIN_UI_SKALA || 2);
  ctx.fillStyle = SISTEM.latar;
  ctx.fillRect(0, 0, w, h);
  const m = Math.round(w * 0.055);

  /* status bar */
  ctx.font = `bold ${Math.round(w * 0.035)}px "${SISTEM.font}"`;
  ctx.fillStyle = SISTEM.redup;
  ctx.fillText('09:41', m, Math.round(h * 0.045));
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = rgba('#FFFFFF', 0.5 - i * 0.12);
    ctx.fillRect(w - m - 18 - i * 14, Math.round(h * 0.03), 8, 10 - i * 2);
  }

  /* app bar */
  let y = Math.round(h * 0.085);
  ctx.font = `bold ${Math.round(w * 0.065)}px "${SISTEM.font}"`;
  ctx.fillStyle = SISTEM.tinta;
  ctx.fillText(String(o.judul || 'Beranda').slice(0, 22), m, y + Math.round(w * 0.055));
  ctx.fillStyle = rgba(warna, 0.9);
  ctx.beginPath(); ctx.arc(w - m - Math.round(w * 0.045), y + Math.round(w * 0.035), Math.round(w * 0.045), 0, Math.PI * 2); ctx.fill();

  /* kolom pencarian */
  y += Math.round(w * 0.09);
  ctx.fillStyle = SISTEM.permukaan;
  ctx.beginPath(); ctx.roundRect(m, y, w - m * 2, Math.round(w * 0.12), RADIUS * 2); ctx.fill();
  ctx.fillStyle = SISTEM.redup;
  ctx.font = `normal ${Math.round(w * 0.038)}px "${SISTEM.font}"`;
  ctx.fillText('Cari sesuatu…', m + Math.round(w * 0.09), y + Math.round(w * 0.075));
  ctx.strokeStyle = SISTEM.redup; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(m + Math.round(w * 0.05), y + Math.round(w * 0.055), Math.round(w * 0.018), 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(m + Math.round(w * 0.062), y + Math.round(w * 0.068)); ctx.lineTo(m + Math.round(w * 0.078), y + Math.round(w * 0.085)); ctx.stroke();

  /* kartu daftar */
  y += Math.round(w * 0.17);
  const poin = (Array.isArray(o.poin) && o.poin.length ? o.poin : ['Kartu pertama', 'Kartu kedua', 'Kartu ketiga']).slice(0, 4);
  poin.forEach((label, i) => {
    const tinggi = Math.round(w * 0.19);
    ctx.fillStyle = SISTEM.permukaan;
    ctx.beginPath(); ctx.roundRect(m, y, w - m * 2, tinggi, RADIUS * 2); ctx.fill();
    ctx.fillStyle = i === 0 ? warna : campur(SISTEM.permukaan, warna, 0.35);
    ctx.beginPath(); ctx.arc(m + Math.round(w * 0.1), y + tinggi / 2, Math.round(w * 0.052), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = SISTEM.tinta;
    ctx.font = `bold ${Math.round(w * 0.042)}px "${SISTEM.font}"`;
    ctx.fillText(String(label).slice(0, 24), m + Math.round(w * 0.19), y + tinggi * 0.42);
    ctx.fillStyle = SISTEM.redup;
    ctx.font = `normal ${Math.round(w * 0.032)}px "${SISTEM.font}"`;
    ctx.fillText(i === 0 ? 'Baru saja · aktif' : '2 jam lalu', m + Math.round(w * 0.19), y + tinggi * 0.68);
    y += tinggi + Math.round(w * 0.035);
  });

  /* kartu statistik: mengisi ruang kosong supaya mockup terlihat penuh */
  if (y < h * 0.62) {
    const tinggi = Math.round(h * 0.13);
    ctx.fillStyle = campur(SISTEM.permukaan, warna, 0.18);
    ctx.beginPath(); ctx.roundRect(m, y, w - m * 2, tinggi, RADIUS * 2); ctx.fill();
    ctx.fillStyle = SISTEM.tinta;
    ctx.font = `bold ${Math.round(w * 0.075)}px "${SISTEM.font}"`;
    ctx.fillText(String(o.stat || '128'), m + Math.round(w * 0.05), y + tinggi * 0.55);
    ctx.fillStyle = SISTEM.redup;
    ctx.font = `normal ${Math.round(w * 0.033)}px "${SISTEM.font}"`;
    ctx.fillText(String(o.statLabel || 'aktivitas minggu ini').slice(0, 30), m + Math.round(w * 0.05), y + tinggi * 0.8);
    /* grafik batang kecil */
    const bx = w * 0.62; const bw = (w - m * 2) * 0.3 / 6;
    for (let i = 0; i < 6; i++) {
      const th = tinggi * (0.2 + ((i * 37) % 60) / 100);
      ctx.fillStyle = i === 5 ? warna : rgba('#FFFFFF', 0.16);
      ctx.beginPath();
      ctx.roundRect(bx + i * (bw + 4), y + tinggi - Math.round(w * 0.03) - th, bw, th, bw / 3);
      ctx.fill();
    }
  }

  /* nav bawah */
  const navY = h - Math.round(h * 0.13);
  ctx.fillStyle = campur(SISTEM.latar, SISTEM.permukaan, 0.85);
  ctx.beginPath(); ctx.roundRect(m * 0.6, navY, w - m * 1.2, Math.round(h * 0.075), RADIUS * 3); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const cx = m + (i * (w - m * 2)) / 3.4 + w * 0.02;
    ctx.fillStyle = i === 0 ? warna : rgba('#FFFFFF', 0.28);
    ctx.beginPath(); ctx.arc(cx, navY + Math.round(h * 0.0375), Math.round(w * 0.022), 0, Math.PI * 2); ctx.fill();
  }

  /* FAB */
  ctx.fillStyle = warna;
  ctx.beginPath(); ctx.arc(w - m - Math.round(w * 0.02), navY - Math.round(h * 0.045), Math.round(w * 0.075), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#06111F';
  ctx.font = `bold ${Math.round(w * 0.09)}px "${SISTEM.font}"`;
  ctx.fillText('+', w - m - Math.round(w * 0.055), navY - Math.round(h * 0.012));

  /* home indicator (ciri khas layar HP modern) */
  ctx.fillStyle = rgba('#FFFFFF', 0.35);
  ctx.beginPath();
  ctx.roundRect(w / 2 - w * 0.12, h - Math.round(h * 0.022), w * 0.24, Math.round(h * 0.006), 4);
  ctx.fill();

  if (skala > 1) { /* penanda skala dipakai saat render */ }
}

const TEMPLATE = { poster, kutipan, promo, thumbnail, kartu, ui };

/**
 * buatDesain({ jenis, ukuran, judul, subjudul, kicker, poin, cta, aksen, foto })
 * → { ok, buffer, lebar, tinggi, jenis, alasan }
 */
async function buatDesain(o = {}) {
  const jenis = String(o.jenis || 'poster').toLowerCase();
  if (!TEMPLATE[jenis]) return { ok: false, alasan: 'jenis desain tidak dikenal: ' + jenis + ' (pilih: ' + Object.keys(TEMPLATE).join(', ') + ')' };
  const kunci = String(o.ukuran || (jenis === 'ui' ? 'ui' : 'post')).toLowerCase();
  const uk = UKURAN[kunci] || UKURAN.post;
  const skala = jenis === 'ui' ? Math.max(1, Math.min(Number(process.env.DESAIN_UI_SKALA || 2), 3)) : 1;
  const w = uk.w * skala; const h = uk.h * skala;
  const warna = /^#?[0-9a-f]{6}$/i.test(String(o.aksen || '')) ? (String(o.aksen).startsWith('#') ? o.aksen : '#' + o.aksen) : SISTEM.aksen;

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  /* foto latar (opsional): digelapkan supaya teks tetap terbaca */
  if (o.foto) {
    try {
      const buf = Buffer.isBuffer(o.foto) ? o.foto : fs.readFileSync(String(o.foto));
      const img = await loadImage(buf);
      const r = Math.max(w / img.width, h / img.height);
      const dw = img.width * r; const dh = img.height * r;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const g = ctx.createLinearGradient(0, h * 0.2, 0, h);
      g.addColorStop(0, rgba(SISTEM.latar, 0.55)); g.addColorStop(1, rgba(SISTEM.latar, 0.92));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    } catch (_) { /* foto gagal dimuat bukan alasan gagal total */ }
  }

  ctx.save();
  if (jenis === 'ui' && skala !== 1) ctx.scale(skala, skala);
  TEMPLATE[jenis](ctx, w / (jenis === 'ui' ? skala : 1), h / (jenis === 'ui' ? skala : 1), o, warna);
  ctx.restore();

  const buffer = canvas.toBuffer('image/png');
  return { ok: true, buffer, lebar: w, tinggi: h, jenis, ukuran: buffer.length };
}

function daftarJenis() { return Object.keys(TEMPLATE).map((k) => ({ jenis: k, ...UKURAN[k === 'ui' ? 'ui' : 'post'] })); }

module.exports = { buatDesain, daftarJenis, UKURAN, SISTEM, bungkus, pasHuruf };
