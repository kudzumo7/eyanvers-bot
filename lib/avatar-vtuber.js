'use strict';
/* ============================================================================
 * lib/avatar-vtuber.js — wajah agen 2D, digambar sebagai SVG lalu dijadikan PNG.
 *
 * KENAPA DIGAMBAR KODE, BUKAN AMBIL GAMBAR DARI GITHUB
 * Model contoh yang tersedia di GitHub (AliciaSolid, Seed-san, dan
 * VRM1_Constraint_Twist_Sample) bukan karakter buatan owner: dua di antaranya
 * model uji teknis (untuk mengetes constraint puntir tulang) dan satu berlisensi
 * khusus DWANGO yang bisa dicabut kapan saja. Hasilnya terlihat seperti model
 * latihan, dan itu yang dikeluhkan. Karena itu wajah 2D digambar kode: bebas
 * dibentuk sesuai ciri yang diminta, tidak melanggar lisensi siapa pun, dan
 * tetap jalan tanpa internet.
 *
 * DUA KARAKTER (ciri rambut dan warna matanya benar-benar berbeda):
 *   shiro — rambut PUTIH PENDEK (bob pendek, belah samping, jepit perak),
 *           mata biru-es, jaket gelap berkerah tegak.
 *   kuro  — rambut HITAM PANJANG (belah tengah, jatuh melewati bahu),
 *           mata amber, kemeja putih dengan pita hitam.
 *
 * Koordinat: viewBox 640×820, sumbu tengah x = 320. Semua bagian digambar
 * berlapis (rambut belakang → badan → leher → wajah → rambut depan → mata →
 * mulut → aksesori) supaya tumpang-tindihnya benar tanpa gambar terpisah.
 *
 * Bagian yang dipakai tes/pemanggil lain:
 *   svg(o) / html(o) / png(o) / simpanPng(jalur, o)
 *   PALET (latar), MOOD (6 ekspresi), KARAKTER (2 karakter),
 *   ambilPalet(nama), ambilKarakter(nama)
 * ========================================================================== */
const path = require('path');
const fs = require('fs');

/* --------------------------------------------------------------- palet ----
 * Palet HANYA mengatur latar dan warna aksen; warna rambut, kulit, dan mata
 * milik karakter (lihat KARAKTER) — kalau palet ikut mengubah rambut, ciri
 * "putih pendek" dan "hitam panjang" bisa hilang hanya karena ganti tema.
 */
const PALET = {
  gelap: {
    nama: 'Gelap',
    latar1: '#070b18', latar2: '#121a3c', latar3: '#1d2856',
    ring: '#35e9d6', aksen: '#35e9d6', blush: '#ff8fa8',
    papanIsi: '#0b1024', papanGaris: '#35e9d6',
  },
  terang: {
    nama: 'Terang',
    latar1: '#fffaf5', latar2: '#ffe9ee', latar3: '#f3e3fb',
    ring: '#ff7f9c', aksen: '#d8476b', blush: '#ff9db2',
    papanIsi: '#fffdfb', papanGaris: '#d8476b',
  },
  senja: {
    nama: 'Senja',
    latar1: '#1a0f1e', latar2: '#3a1830', latar3: '#5a2440',
    ring: '#ffab5e', aksen: '#ffab5e', blush: '#ff8fa8',
    papanIsi: '#1d1020', papanGaris: '#ffab5e',
  },
};
/* nama palet versi lama tetap diterima supaya pemanggil lama tidak rusak */
const ALIAS_PALET = { malam: 'gelap', sakura: 'terang', siang: 'senja' };

/* ------------------------------------------------------------ karakter ---- */
const KARAKTER = {
  shiro: {
    id: 'shiro', nama: 'Shiro', latar: 'gelap', aksesori: 'jepit',
    ciri: 'rambut putih pendek, mata biru-es',
    rambut: { panjang: 'pendek', dasar: '#f4f7fd', sedang: '#d6ddf0', gelap: '#aebbd9', kilau: '#ffffff', garis: '#93a1c4' },
    kulit: { dasar: '#ffe7db', sedang: '#f8cdb9', gelap: '#e5a892', garis: '#d19077' },
    mata: { atas: '#8df0ff', bawah: '#2a6df0', tepi: '#0e2456', alis: '#b9c4dd', bulu: '#39415f' },
    pakaian: { utama: '#161c33', kedua: '#0a0f1e', lipat: '#242c4d', garis: '#8296cc', aksen: '#35e9d6' },
  },
  kuro: {
    id: 'kuro', nama: 'Kuro', latar: 'terang', aksesori: 'pita',
    ciri: 'rambut hitam panjang, mata amber',
    rambut: { panjang: 'panjang', dasar: '#191b29', sedang: '#272c46', gelap: '#3f4870', kilau: '#8b98d4', garis: '#0d0f19' },
    kulit: { dasar: '#ffe3d4', sedang: '#f3c4ae', gelap: '#dd9c85', garis: '#c88b72' },
    mata: { atas: '#ffdc86', bawah: '#ef8a2c', tepi: '#5a2a10', alis: '#2a2233', bulu: '#241b2c' },
    pakaian: { utama: '#f8f3ed', kedua: '#e4dacf', lipat: '#d5c7b8', garis: '#2a2233', aksen: '#d8476b' },
  },
};
const ALIAS_KARAKTER = { alicia: 'shiro', mira: 'kuro' };

const MOOD = ['netral', 'senang', 'fokus', 'kaget', 'sedih', 'error'];

function ambilKarakter(nama) {
  const k = String(nama || '').toLowerCase();
  return KARAKTER[ALIAS_KARAKTER[k] || k] || null;
}

function ambilPalet(nama) {
  const k = String(nama || '').toLowerCase();
  return PALET[ALIAS_PALET[k] || k] || null;
}

/* --------------------------------------------------------------- bantu ---- */
function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function angka(v, min, max, bawaan) {
  const n = Number(v);
  if (!Number.isFinite(n)) return bawaan;
  return Math.min(max, Math.max(min, n));
}

function luminans(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length < 6) return 0.5;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* helai rambut: pangkal lebar di atas, ujung meruncing, sedikit melengkung.
   Dipakai berlapis supaya terbaca sebagai helai, bukan blok warna. */
function helai(cx, pangkal, ujung, lebar, condong) {
  const t = pangkal + (ujung - pangkal) * 0.62;
  const u = cx + (condong || 0);
  return `M${(cx - lebar).toFixed(1)} ${pangkal} `
    + `C${(cx - lebar * 0.86).toFixed(1)} ${(t).toFixed(1)} ${(u - lebar * 0.3).toFixed(1)} ${(ujung - (ujung - pangkal) * 0.12).toFixed(1)} ${u.toFixed(1)} ${ujung} `
    + `C${(u + lebar * 0.3).toFixed(1)} ${(ujung - (ujung - pangkal) * 0.12).toFixed(1)} ${(cx + lebar * 0.86).toFixed(1)} ${(t).toFixed(1)} ${(cx + lebar).toFixed(1)} ${pangkal} Z`;
}

/* --------------------------------------------------------------- bentuk ---
 * Semua di bawah ini koordinat tetap: wajah simetris terhadap x = 320.
 */
const WAJAH = 'M320 116 C252 116 212 166 210 244 C208 296 214 334 226 364 '
  + 'C238 406 272 448 320 454 C368 448 402 406 414 364 '
  + 'C426 334 432 296 430 244 C428 166 388 116 320 116 Z';

const LEHER = 'M288 392 L288 480 C288 500 302 510 320 510 C338 510 352 500 352 480 L352 392 Z';

/* Bahu sengaja lebar dan turun landai: bahu sempit membuat badan terbaca
   seperti lonceng, bukan orang. */
const BADAN = 'M320 490 C282 490 242 504 210 528 C168 560 138 622 126 700 '
  + 'L112 862 L528 862 L514 700 C502 622 472 560 430 528 C398 504 358 490 320 490 Z';

/* rambut belakang: shiro = bob yang berhenti di rahang, kuro = panjang ke bawah */
const RAMBUT_BELAKANG = {
  pendek: 'M320 96 C240 96 198 158 196 244 C194 300 200 352 212 396 '
    + 'C220 424 232 442 244 452 L396 452 C408 442 420 424 428 396 '
    + 'C440 352 446 300 444 244 C442 158 400 96 320 96 Z',
  panjang: 'M320 88 C230 88 186 154 184 246 C182 316 176 380 168 444 '
    + 'C160 520 160 616 174 700 C180 744 190 782 202 818 L438 818 '
    + 'C450 782 460 744 466 700 C480 616 480 520 472 444 '
    + 'C464 380 458 316 456 246 C454 154 410 88 320 88 Z',
};

/* kubah rambut di atas tengkorak (digambar sesudah wajah) */
const KUBANG = 'M320 90 C240 90 194 152 192 242 C192 262 194 280 198 296 '
  + 'C216 240 244 206 280 190 C302 180 338 180 360 190 C396 206 424 240 442 296 '
  + 'C446 280 448 262 448 242 C446 152 400 90 320 90 Z';

/* kunci rambut samping yang membingkai pipi (dicerminkan untuk sisi kanan) */
const KUNCI_PENDEK = 'M208 210 C192 264 190 326 200 384 C204 408 212 424 224 436 '
  + 'C218 400 214 368 216 336 C218 292 226 248 240 216 Z';
const KUNCI_PANJANG = 'M206 206 C188 284 182 378 188 468 C194 554 208 618 222 662 '
  + 'C228 680 236 690 244 696 C236 638 230 564 232 484 C234 394 244 300 252 220 Z';

/* --------------------------------------------------------------- ekspresi ---
 * Satu tempat untuk semua perbedaan mood: alis, bentuk mata, mulut, efek.
 * Nilai mata: skala (1 = biasa), lihat (geser pupil), tutup (0–1).
 */
const EKSPRESI = {
  netral: {
    alis: { kiri: 'M-30 -58 C-18 -66 0 -66 16 -60', kanan: 'M-30 -58 C-18 -66 0 -66 16 -60' },
    mata: { skalaY: 1, lihat: 0, tutup: 0 },
    mulut: { d: 'M-13 0 Q0 7 13 0', isi: null },
    efek: '',
  },
  senang: {
    alis: { kiri: 'M-30 -60 C-18 -70 0 -70 16 -62', kanan: 'M-30 -60 C-18 -70 0 -70 16 -62' },
    mata: { skalaY: 0.94, lihat: 0, tutup: 0 },
    mulut: { d: 'M-18 -2 Q0 20 18 -2 Q0 6 -18 -2 Z', isi: '#5b2733' },
    efek: 'senang',
  },
  fokus: {
    alis: { kiri: 'M-32 -52 C-18 -60 -2 -56 14 -48', kanan: 'M-32 -48 C-16 -56 0 -60 14 -52' },
    mata: { skalaY: 0.82, lihat: -2, tutup: 0 },
    mulut: { d: 'M-11 0 L11 0', isi: null },
    efek: '',
  },
  kaget: {
    alis: { kiri: 'M-30 -70 C-18 -78 0 -78 16 -72', kanan: 'M-30 -70 C-18 -78 0 -78 16 -72' },
    mata: { skalaY: 1.12, lihat: 0, tutup: 0 },
    mulut: { d: 'M0 -10 C9 -10 13 0 13 6 C13 14 7 18 0 18 C-7 18 -13 14 -13 6 C-13 0 -9 -10 0 -10 Z', isi: '#5b2733' },
    efek: 'kaget',
  },
  sedih: {
    alis: { kiri: 'M-32 -50 C-18 -60 2 -62 16 -56', kanan: 'M-32 -56 C-18 -62 2 -60 16 -50' },
    mata: { skalaY: 0.9, lihat: 3, tutup: 0 },
    mulut: { d: 'M-13 5 Q0 -6 13 5', isi: null },
    efek: 'sedih',
  },
  error: {
    alis: { kiri: 'M-32 -52 C-18 -62 0 -56 16 -50', kanan: 'M-32 -50 C-16 -56 0 -62 14 -52' },
    mata: { skalaY: 0.72, lihat: 0, tutup: 0 },
    mulut: { d: 'M-14 3 Q-7 -4 0 3 Q7 10 14 3', isi: null },
    efek: 'error',
  },
};

const MATA = { kiri: { x: 266, y: 314 }, kanan: { x: 374, y: 314 } };
const MULUT_Y = 404;

/* --------------------------------------------------------------- bingkai ---
 * Mata digambar lokal di (0,0) lalu digeser; sisi kiri dicerminkan supaya
 * lengkung kelopak dan kilau mata selalu simetris.
 */
function gambarMata(sisi, k, p, eks, blink) {
  const m = MATA[sisi];
  const cermin = sisi === 'kiri' ? 'scale(-1 1)' : 'scale(1 1)';
  const fl = 'url(#' + sisi + 'Bulu)';
  const tutup = Math.max(blink, eks.mata.tutup);
  const skalaY = eks.mata.skalaY;
  const lihat = eks.mata.lihat;

  return `<g transform="translate(${m.x} ${m.y}) ${cermin}">
  <g transform="scale(1 ${skalaY})">
    <path d="M-33 6 C-32 -18 -14 -33 6 -32 C26 -31 36 -14 36 8 C36 24 20 32 2 30 C-14 28 -30 20 -33 6 Z"
      fill="#fdfbff"/>
    <g clip-path="${fl}">
      <circle cx="${lihat}" cy="0" r="24" fill="url(#${sisi}Iris)"/>
      <circle cx="${lihat}" cy="0" r="24" fill="none" stroke="${k.mata.tepi}" stroke-width="2.6" stroke-opacity=".5"/>
      <ellipse cx="${lihat}" cy="2" rx="10.5" ry="12.5" fill="${k.mata.tepi}"/>
      <ellipse cx="${lihat - 8}" cy="-11" rx="7" ry="6" fill="#ffffff" opacity=".95"/>
      <ellipse cx="${lihat + 9}" cy="9" rx="4" ry="3.2" fill="#ffffff" opacity=".6"/>
      <path d="M-34 -18 C-20 -34 12 -38 36 -16 L36 -40 L-34 -40 Z" fill="${k.mata.tepi}" opacity=".22"/>
    </g>
    <!-- kelopak: tinggi 0 = terbuka. Dinaikkan 92 px lewat JS saat berkedip. -->
    <rect class="kelopak" x="-46" y="-46" width="92" height="${(tutup * 92).toFixed(1)}" fill="${k.kulit.dasar}"/>
    <path d="M-35 8 C-34 -20 -14 -36 7 -35 C28 -34 38 -16 38 8"
      fill="none" stroke="${k.mata.bulu}" stroke-width="9" stroke-linecap="round"/>
    <path d="M36 6 C40 0 44 -6 46 -12" fill="none" stroke="${k.mata.bulu}" stroke-width="6" stroke-linecap="round"/>
    <path d="M-31 16 C-18 28 6 29 26 20" fill="none" stroke="${k.mata.bulu}" stroke-width="3" stroke-opacity=".45" stroke-linecap="round"/>
    <path d="M-30 -46 C-16 -54 8 -54 26 -46" fill="none" stroke="${k.mata.bulu}" stroke-width="2.6" stroke-opacity=".28" stroke-linecap="round"/>
  </g>
  <path d="${sisi === 'kiri' ? eks.alis.kiri : eks.alis.kanan}" fill="none"
    stroke="${k.mata.alis}" stroke-width="7.5" stroke-linecap="round"/>
</g>`;
}

/* ------------------------------------------------------------- rambut -----*/
/* Poni digambar sebagai SATU bidang dengan tepi bawah bergelombang, bukan
 * tumpukan segitiga. Versi pertama memakai helai meruncing satu per satu dan
 * hasilnya bergerigi seperti mahkota — mata jadi tertutup dan wajah tidak
 * terbaca. Gelombang di sini dibuat dari busur Q berurutan, jadi tepinya
 * membulat seperti rambut asli. */
function poni(px, py, puncak) {
  const akhir = px[px.length - 1];
  let d = `M${px[0]} ${py[0]}`;
  for (let i = 0; i < px.length - 1; i++) {
    const mx = (px[i] + px[i + 1]) / 2;
    const my = Math.min(py[i], py[i + 1]) - 30;
    d += ` Q${mx.toFixed(1)} ${my.toFixed(1)} ${px[i + 1]} ${py[i + 1]}`;
  }
  d += ` C${akhir + 6} ${puncak + 88} 392 ${puncak} 320 ${puncak} `
    + `C248 ${puncak} ${px[0] - 6} ${puncak + 88} ${px[0]} ${py[0]} Z`;
  return d;
}

function gambarRambutDepan(k) {
  const r = k.rambut;
  const pendek = r.panjang === 'pendek';

  /* ujung poni berhenti di atas alis (alis y = 256, mata 282) */
  const px = [200, 234, 268, 300, 332, 364, 398, 432, 448];
  const py = pendek
    ? [252, 266, 248, 262, 246, 258, 244, 256, 250]
    : [258, 272, 254, 268, 252, 264, 250, 262, 256];
  const puncak = pendek ? 96 : 92;

  /* garis helai di dalam poni: memberi tebal, bukan menambah bentuk baru */
  const urat = [232, 268, 306, 344, 382, 412].map((x, i) => {
    const y = 150 + (i % 2) * 10;
    return `<path d="${helai(x, y, py[Math.min(py.length - 1, i + 1)] - 22, 9, i < 3 ? 6 : -6)}" fill="${r.sedang}" opacity="${pendek ? '.5' : '.55'}"/>`;
  }).join('\n  ');

  return `
<g>
  <!-- kunci samping yang membingkai pipi -->
  <path d="${pendek ? KUNCI_PENDEK : KUNCI_PANJANG}" fill="${r.dasar}"/>
  <g transform="translate(640 0) scale(-1 1)">
    <path d="${pendek ? KUNCI_PENDEK : KUNCI_PANJANG}" fill="${r.dasar}"/>
  </g>

  <!-- kubah rambut -->
  <path d="${KUBANG}" fill="${r.dasar}"/>
  <path d="${KUBANG}" fill="url(#kilauRambut)" opacity=".8"/>

  <!-- lapis belakang poni: lebih dalam & sedikit lebih gelap -->
  <path d="${poni(px, py.map((y) => y + 14), puncak + 6)}" fill="${r.sedang}"/>
  <!-- poni utama -->
  <path d="${poni(px, py, puncak)}" fill="${r.dasar}"/>
  <!-- urat helai -->
  ${urat}

  <!-- kilau: dua coretan pendek, bukan pita selebar kepala -->
  <path d="M262 166 C286 140 348 136 376 156" fill="none" stroke="${r.kilau}" stroke-width="${pendek ? 9 : 5}"
    stroke-linecap="round" opacity="${pendek ? '.55' : '.3'}"/>
  <path d="M300 174 C318 158 344 156 358 166" fill="none" stroke="${r.kilau}" stroke-width="3.5"
    stroke-linecap="round" opacity=".35"/>
</g>`;
}

function gambarRambutBelakang(k) {
  const r = k.rambut;
  const panjang = r.panjang === 'panjang';
  if (!panjang) {
    return `<g>
  <path d="${RAMBUT_BELAKANG.pendek}" fill="${r.dasar}" stroke="${r.garis}" stroke-width="1.5" stroke-opacity=".5"/>
  <path d="${RAMBUT_BELAKANG.pendek}" fill="url(#kilauRambut)" opacity=".7"/>
</g>`;
  }
  return `<g>
  <path d="${RAMBUT_BELAKANG.panjang}" fill="${r.dasar}" stroke="${r.garis}" stroke-width="1.5" stroke-opacity=".45"/>
  <path d="${RAMBUT_BELAKANG.panjang}" fill="url(#kilauRambut)" opacity=".5"/>
  <!-- helai panjang: garis bayangan halus supaya tidak jadi blok hitam -->
  <path d="M232 300 C216 420 214 560 226 668" fill="none" stroke="${r.sedang}" stroke-width="10" stroke-linecap="round" opacity=".8"/>
  <path d="M408 300 C424 420 426 560 414 668" fill="none" stroke="${r.sedang}" stroke-width="10" stroke-linecap="round" opacity=".8"/>
  <path d="M268 236 C252 380 252 560 262 700" fill="none" stroke="${r.gelap}" stroke-width="4" stroke-linecap="round" opacity=".35"/>
  <path d="M372 236 C388 380 388 560 378 700" fill="none" stroke="${r.gelap}" stroke-width="4" stroke-linecap="round" opacity=".35"/>
</g>`;
}

/* ------------------------------------------------------------- aksesori ---*/
function gambarAksesori(kar, palet) {
  if (kar.aksesori === 'jepit') {
    return `<g transform="translate(258 214) rotate(-16)">
    <rect x="-30" y="-5" width="60" height="10" rx="5" fill="#cfd8ea" stroke="#8e9cbe" stroke-width="1.4"/>
    <rect x="-30" y="-5" width="24" height="10" rx="5" fill="${palet.aksen}" opacity=".9"/>
  </g>
  <g transform="translate(276 236) rotate(-16)">
    <rect x="-22" y="-4" width="44" height="8" rx="4" fill="#cfd8ea" stroke="#8e9cbe" stroke-width="1.2"/>
  </g>`;
  }
  if (kar.aksesori === 'pita') {
    return `<g transform="translate(392 190) rotate(16) scale(1.35)">
    <path d="M0 0 C-26 -20 -42 -6 -38 8 C-34 22 -12 16 0 0 Z" fill="${palet.aksen}"/>
    <path d="M0 0 C26 -20 42 -6 38 8 C34 22 12 16 0 0 Z" fill="${palet.aksen}" opacity=".82"/>
    <circle r="7" fill="#fff3f6" stroke="${palet.aksen}" stroke-width="2"/>
  </g>`;
  }
  return '';
}

/* ------------------------------------------------------------- pakaian ---*/
function gambarPakaian(kar, palet) {
  const c = kar.pakaian;
  if (kar.id === 'shiro') {
    return `
  <path d="${BADAN}" fill="${c.utama}"/>
  <path d="M320 496 C280 496 238 512 202 540 L226 566 C258 540 292 528 320 528 C348 528 382 540 414 566 L438 540 C402 512 360 496 320 496 Z" fill="${c.lipat}"/>
  <!-- kerah tegak -->
  <path d="M294 500 L294 546 C294 556 306 562 320 562 C334 562 346 556 346 546 L346 500 C336 508 304 508 294 500 Z" fill="${c.kedua}"/>
  <path d="M294 500 L294 546 C294 556 306 562 320 562 C334 562 346 556 346 546 L346 500" fill="none" stroke="${c.garis}" stroke-width="2.2" stroke-opacity=".5"/>
  <!-- bukaan jaket + ritsleting -->
  <path d="M320 562 L320 862" stroke="${c.garis}" stroke-width="2" stroke-opacity=".45"/>
  <path d="M320 570 L320 862" stroke="${palet.aksen}" stroke-width="1.4" stroke-dasharray="7 7" stroke-opacity=".5"/>
  <!-- jahitan bahu -->
  <path d="M256 520 C238 556 232 610 232 660" fill="none" stroke="${c.garis}" stroke-width="1.6" stroke-opacity=".3"/>
  <path d="M384 520 C402 556 408 610 408 660" fill="none" stroke="${c.garis}" stroke-width="1.6" stroke-opacity=".3"/>
  <!-- lencana agen -->
  <g transform="translate(374 640)">
    <circle r="14" fill="${palet.aksen}" opacity=".16"/>
    <circle r="14" fill="none" stroke="${palet.aksen}" stroke-width="2"/>
    <path d="M-4 -6 L6 0 L-4 6 Z" fill="${palet.aksen}"/>
  </g>`;
  }
  /* kuro: kemeja putih + pita hitam */
  return `
  <path d="${BADAN}" fill="${c.utama}"/>
  <!-- bayangan leher & lipatan -->
  <path d="M320 496 C280 496 238 512 202 540 L224 570 C256 542 292 528 320 528 C348 528 384 542 416 570 L438 540 C402 512 360 496 320 496 Z" fill="${c.lipat}" opacity=".85"/>
  <!-- kerah kemeja: dua daun -->
  <path d="M320 516 L286 502 L276 546 L306 560 Z" fill="${c.kedua}"/>
  <path d="M320 516 L354 502 L364 546 L334 560 Z" fill="${c.kedua}"/>
  <path d="M320 516 L286 502 L276 546 L306 560 Z" fill="none" stroke="${c.garis}" stroke-width="1.6" stroke-opacity=".35"/>
  <path d="M320 516 L354 502 L364 546 L334 560 Z" fill="none" stroke="${c.garis}" stroke-width="1.6" stroke-opacity=".35"/>
  <!-- kancing -->
  <circle cx="320" cy="586" r="4" fill="${c.lipat}" stroke="${c.garis}" stroke-width="1.2" stroke-opacity=".5"/>
  <path d="M320 566 L320 862" stroke="${c.garis}" stroke-width="1.4" stroke-opacity=".22"/>
  <!-- pita -->
  <g transform="translate(320 556)">
    <path d="M0 0 C-22 -16 -36 -4 -32 8 C-28 20 -10 14 0 0 Z" fill="${palet.aksen}"/>
    <path d="M0 0 C22 -16 36 -4 32 8 C28 20 10 14 0 0 Z" fill="${palet.aksen}" opacity=".85"/>
    <circle r="5.5" fill="#fff" opacity=".9"/>
  </g>`;
}

/* ---------------------------------------------------------------- efek ----*/
function gambarEfek(eks, palet) {
  if (eks.efek === 'error') {
    return `<g transform="translate(408 262)" opacity=".9">
    <path d="M0 -2 C7 10 14 18 14 25 C14 34 8 40 0 40 C-8 40 -14 34 -14 25 C-14 18 -7 10 0 -2 Z" fill="#bfe8ff" opacity=".85"/>
    <ellipse cx="-5" cy="28" rx="4" ry="6" fill="#ffffff" opacity=".8"/>
  </g>`;
  }
  if (eks.efek === 'kaget') {
    return `<g stroke="${palet.aksen}" stroke-width="5" stroke-linecap="round" opacity=".7">
    <path d="M150 196 L168 210"/><path d="M490 196 L472 210"/>
    <path d="M132 262 L152 266"/><path d="M508 262 L488 266"/>
  </g>`;
  }
  if (eks.efek === 'senang') {
    return `<g fill="${palet.aksen}" opacity=".55">
    <circle cx="164" cy="238" r="5"/><circle cx="480" cy="214" r="4"/><circle cx="504" cy="292" r="6"/>
    <circle cx="142" cy="330" r="4"/>
  </g>`;
  }
  if (eks.efek === 'sedih') {
    return `<g opacity=".8">
    <path d="M256 372 C252 386 246 392 246 398 C246 405 251 409 256 409 C261 409 266 405 266 398 C266 392 260 386 256 372 Z" fill="#bfe8ff"/>
  </g>`;
  }
  return '';
}

/* ------------------------------------------------------------------ SVG ----*/
/**
 * @param {object} o
 * @param {string} o.karakter  shiro|kuro (alicia/mira diterima sebagai alias)
 * @param {string} o.mood      netral|senang|fokus|kaget|sedih|error
 * @param {string} o.palet     gelap|terang|senja (bawaan: milik karakter)
 * @param {number} o.blink     0 terbuka – 1 tertutup
 * @param {number} o.bicara    0 diam – 1 mulut terbuka
 * @param {string} o.nama      teks papan nama
 * @param {string} o.status    siaga|bicara|berpikir|selesai
 * @param {boolean} o.latar    gambar latar (matikan untuk stiker transparan)
 * @param {boolean} o.papan    gambar papan nama
 * @param {number} o.putar     kemiringan kepala, derajat (-6..6)
 */
function svg(o = {}) {
  const kar = ambilKarakter(o.karakter) || ambilKarakter('shiro');
  const palet = ambilPalet(o.palet) || ambilPalet(kar.latar) || PALET.gelap;
  const p = palet;
  const mood = MOOD.includes(o.mood) ? o.mood : 'netral';
  const eks = EKSPRESI[mood];
  const blink = angka(o.blink, 0, 1, 0);
  const bicara = angka(o.bicara, 0, 1, 0);
  const putar = angka(o.putar, -6, 6, 0);
  const latar = o.latar !== false;
  const papan = o.papan !== false;
  const nama = esc(o.nama || kar.nama);
  const status = esc(o.status || 'siaga');
  const k = kar;

  /* teks papan mengikuti terang/gelapnya latar */
  const papanTerang = luminans(p.latar1) > 0.6;
  const teksPapan = papanTerang ? '#171223' : '#ffffff';
  const statusPapan = papanTerang ? p.aksen : p.ring;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 820" width="640" height="820" role="img"
  aria-label="Avatar agen ${esc(k.nama)} ekspresi ${mood}">
<defs>
  <radialGradient id="latar" cx="50%" cy="30%" r="80%">
    <stop offset="0%" stop-color="${p.latar2}"/>
    <stop offset="55%" stop-color="${p.latar1}"/>
    <stop offset="100%" stop-color="${p.latar3}"/>
  </radialGradient>
  <linearGradient id="kiriIris" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${k.mata.tepi}"/>
    <stop offset="38%" stop-color="${k.mata.atas}"/>
    <stop offset="100%" stop-color="${k.mata.bawah}"/>
  </linearGradient>
  <linearGradient id="kananIris" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${k.mata.tepi}"/>
    <stop offset="38%" stop-color="${k.mata.atas}"/>
    <stop offset="100%" stop-color="${k.mata.bawah}"/>
  </linearGradient>
  <clipPath id="kiriBulu">
    <path d="M-33 6 C-32 -18 -14 -33 6 -32 C26 -31 36 -14 36 8 C36 24 20 32 2 30 C-14 28 -30 20 -33 6 Z"/>
  </clipPath>
  <clipPath id="kananBulu">
    <path d="M-33 6 C-32 -18 -14 -33 6 -32 C26 -31 36 -14 36 8 C36 24 20 32 2 30 C-14 28 -30 20 -33 6 Z"/>
  </clipPath>
  <radialGradient id="blush" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="${p.blush}" stop-opacity=".55"/>
    <stop offset="100%" stop-color="${p.blush}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="kulitLeher" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${k.kulit.gelap}" stop-opacity=".55"/>
    <stop offset="100%" stop-color="${k.kulit.gelap}" stop-opacity="0"/>
  </linearGradient>
  <filter id="halo" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="9"/>
  </filter>
  <filter id="lembut" x="-30%" y="-30%" width="160%" height="160%">
    <feGaussianBlur stdDeviation="3"/>
  </filter>
  <linearGradient id="kilauRambut" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${k.rambut.kilau}" stop-opacity=".55"/>
    <stop offset="60%" stop-color="${k.rambut.kilau}" stop-opacity="0"/>
  </linearGradient>
</defs>

${latar ? `<rect width="640" height="820" fill="url(#latar)"/>
<g opacity=".07" stroke="${p.ring}" stroke-width="1">
  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `<path d="M${i * 64} 0 L${i * 64} 820"/>`).join('')}
  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => `<path d="M0 ${i * 64} L640 ${i * 64}"/>`).join('')}
</g>
<circle cx="320" cy="300" r="238" fill="none" stroke="${p.ring}" stroke-width="2.5" stroke-opacity=".3" stroke-dasharray="18 22"/>
<circle cx="320" cy="300" r="238" fill="${p.ring}" opacity=".05" filter="url(#halo)"/>` : ''}

${gambarRambutBelakang(k)}
${gambarPakaian(k, p)}

<!-- leher + bayangan dagu -->
<path d="${LEHER}" fill="${k.kulit.sedang}"/>
<path d="${LEHER}" fill="url(#kulitLeher)"/>

<!-- telinga -->
<path d="M418 300 C430 296 438 310 436 326 C434 342 426 352 416 350 Z" fill="${k.kulit.sedang}"/>
<g transform="translate(640 0) scale(-1 1)">
  <path d="M418 300 C430 296 438 310 436 326 C434 342 426 352 416 350 Z" fill="${k.kulit.sedang}"/>
</g>

<!-- wajah -->
<path d="${WAJAH}" fill="${k.kulit.dasar}"/>
<!-- bayang lembut di bawah garis rahang & pelipis -->
<path d="M232 358 C242 400 272 442 320 450 C368 442 398 400 408 358 C396 400 366 436 320 442 C274 436 244 400 232 358 Z"
  fill="${k.kulit.gelap}" opacity=".22"/>


<!-- bayang poni di dahi (menyatukan rambut dengan wajah) -->
<path d="M214 250 C238 200 402 200 426 250 C400 236 240 236 214 250 Z" fill="${k.kulit.gelap}" opacity=".16"/>

<!-- pipi merona -->
<ellipse cx="250" cy="366" rx="30" ry="12" fill="url(#blush)" opacity=".8"/>
<ellipse cx="390" cy="366" rx="30" ry="12" fill="url(#blush)" opacity=".8"/>

${gambarMata('kiri', k, p, eks, blink)}
${gambarMata('kanan', k, p, eks, blink)}

<!-- hidung: satu bayangan kecil, bukan garis -->
<path d="M315 366 C318 376 324 380 328 378" fill="none" stroke="${k.kulit.garis}" stroke-width="3.4"
  stroke-linecap="round" stroke-opacity=".55"/>

<!-- mulut: id="mulut" dianimasikan halaman hidup untuk lip-sync -->
<g id="mulut" transform="translate(320 ${MULUT_Y}) scale(1 ${(1 + bicara * 1.9).toFixed(2)})">
  ${eks.mulut.isi
    ? `<path d="${eks.mulut.d}" fill="${eks.mulut.isi}"/>
       <path d="${eks.mulut.d}" fill="none" stroke="${k.kulit.garis}" stroke-width="2.4" stroke-opacity=".4"/>`
    : `<path d="${eks.mulut.d}" fill="none" stroke="${k.kulit.garis}" stroke-width="4.2" stroke-linecap="round"/>`}
</g>

${gambarRambutDepan(k)}
${gambarAksesori(k, p)}
${gambarEfek(eks, p)}

${papan ? `<g>
  <rect x="140" y="744" width="360" height="58" rx="20" fill="${p.papanIsi}" fill-opacity="${papanTerang ? '.92' : '.82'}"
    stroke="${papanTerang ? k.pakaian.garis : p.papanGaris}" stroke-opacity=".45" stroke-width="1.6"/>
  <circle cx="174" cy="773" r="7" fill="${status === 'bicara' ? p.aksen : p.ring}" filter="url(#lembut)"/>
  <text x="196" y="781" font-family="ui-sans-serif,system-ui,Segoe UI,Roboto,Arial" font-size="23" font-weight="700" fill="${teksPapan}">${nama}</text>
  <text x="476" y="781" text-anchor="end" font-family="ui-sans-serif,system-ui,Segoe UI,Roboto,Arial" font-size="15" font-weight="600"
    fill="${statusPapan}" opacity=".92">● ${status}</text>
</g>` : ''}
</svg>`;
}

/* -------------------------------------------------------------- HTML hidup ---*/
function html(o = {}) {
  const kar = ambilKarakter(o.karakter) || ambilKarakter('shiro');
  const paletAwal = ambilPalet(o.palet) ? String(o.palet).toLowerCase() : kar.latar;
  const base = svg({ ...o, papan: true });
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avatar Agent · ${esc(o.nama || kar.nama)}</title>
<style>
  :root{--bg:#080b18;--kartu:#101632;--garis:#2a3768;--teks:#eaf0ff;--redup:#93a0cc;--neon:#35e9d6;--pink:#ff8fa8}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:radial-gradient(900px 600px at 50% -10%,#18204a 0%,#0a0e20 55%,#070a14 100%);
       color:var(--teks);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
       display:flex;flex-direction:column;align-items:center;padding:22px 16px 40px;gap:16px}
  h1{font-size:17px;margin:0;letter-spacing:.4px;font-weight:700}
  header{display:flex;align-items:center;gap:10px;width:100%;max-width:720px;justify-content:space-between}
  .badge{font-size:11.5px;padding:4px 10px;border-radius:99px;background:#132a52;color:var(--neon);font-weight:700;
         border:1px solid #1d3f77;letter-spacing:.3px}
  .panggung{position:relative;width:100%;max-width:520px;aspect-ratio:640/820;border-radius:26px;overflow:hidden;
            border:1px solid #1d2750;box-shadow:0 26px 60px -22px #000a,0 0 0 1px #35e9d61a inset}
  .panggung svg{display:block;width:100%;height:100%}
  .balon{position:absolute;top:16px;left:14px;right:14px;padding:11px 14px;border-radius:14px;background:#0b1230ee;
         border:1px solid #2b3a72;font-size:13.5px;color:#dfe8ff;opacity:0;transform:translateY(-6px);
         transition:.28s ease;line-height:1.45}
  .balon.tampil{opacity:1;transform:none}
  .balon b{color:var(--neon)}
  .kendali{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;width:100%;max-width:720px}
  button{font:inherit;font-size:13.5px;font-weight:650;padding:9px 14px;border-radius:12px;cursor:pointer;
         background:#141c3d;color:#cfe0ff;border:1px solid #27346a;transition:.16s}
  button:hover{background:#1b2550;border-color:#3b4f95;transform:translateY(-1px)}
  button.aktif{background:linear-gradient(135deg,#1f7fbe,#35e9d6);color:#04121a;border-color:#35e9d6}
  @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head>
<body>
<header>
  <h1>Avatar Agent · ${esc(o.nama || kar.nama)}</h1>
  <span class="badge" id="status">Menyambung</span>
</header>

<div class="panggung" id="panggung">
  ${base}
  <div class="balon" id="balon"></div>
</div>

<div class="kendali">
  ${Object.values(KARAKTER).map((x) => `<button data-karakter="${x.id}"${x.id === kar.id ? ' class="aktif"' : ''}>${esc(x.nama)}</button>`).join('\n  ')}
</div>
<div class="kendali">
  ${MOOD.map((m) => `<button data-mood="${m}"${m === 'netral' ? ' class="aktif"' : ''}>${m[0].toUpperCase() + m.slice(1)}</button>`).join('\n  ')}
</div>
<div class="kendali">
  ${Object.keys(PALET).map((x) => `<button data-palet="${x}"${x === paletAwal ? ' class="aktif"' : ''}>${esc(PALET[x].nama)}</button>`).join('\n  ')}
  <button id="bicara">Coba bicara</button>
</div>

<script>
(function(){
  var panggung=document.getElementById('panggung');
  var balon=document.getElementById('balon');
  var lencana=document.getElementById('status');
  var svg=panggung.querySelector('svg');
  var mood='netral', palet='${paletAwal}', karakter='${kar.id}';
  var sasaranBicara=0, bicaraSekarang=0, kedip=0, kedipTimer=0, putar=0, arahPutar=1, t;

  function el(id){ return svg.querySelector('#'+id); }
  function atur(sel,fn){ var n=svg.querySelectorAll(sel); for(var i=0;i<n.length;i++) fn(n[i],i); }

  /* kedip: acak 2,4–5,2 detik, 110 ms tutup */
  function jadwalkedip(){
    clearTimeout(kedipTimer);
    kedipTimer=setTimeout(function(){
      kedip=1;
      setTimeout(function(){ kedip=0; jadwalkedip(); }, 110);
    }, 2400+Math.random()*2800);
  }

  function gambar(){
    atur('.kelopak',function(n){ n.setAttribute('height', (kedip*92).toFixed(1)); });
    putar+=arahPutar*0.06;
    if(putar>1.6||putar<-1.6) arahPutar*=-1;
    if(svg) svg.style.transform='rotate('+(putar*0.25).toFixed(2)+'deg)';
  }

  function detak(){
    bicaraSekarang+=(sasaranBicara-bicaraSekarang)*0.22;
    if(sasaranBicara>0 && bicaraSekarang>0.9*Math.min(1,sasaranBicara)) sasaranBicara=0.25+Math.random()*0.55;
    var mulut=el('mulut');
    if(mulut) mulut.setAttribute('transform','translate(320 ${MULUT_Y}) scale(1 '+(1+bicaraSekarang*1.9).toFixed(2)+')');
    gambar();
    requestAnimationFrame(detak);
  }

  function ucap(teks){
    balon.innerHTML=teks; balon.classList.add('tampil');
    sasaranBicara=1;
    clearTimeout(t);
    t=setTimeout(function(){ sasaranBicara=0; balon.classList.remove('tampil'); }, Math.min(9000, 1200+String(teks).length*45));
  }

  function tombol(attr, aturNilai){
    var semua=document.querySelectorAll('['+attr+']');
    for(var i=0;i<semua.length;i++){
      semua[i].onclick=function(){
        aturNilai(this.getAttribute(attr));
        for(var j=0;j<semua.length;j++) semua[j].classList.remove('aktif');
        this.classList.add('aktif');
        muat();
      };
    }
  }
  tombol('data-mood', function(v){ mood=v; });
  tombol('data-palet', function(v){ palet=v; });
  tombol('data-karakter', function(v){ karakter=v; });
  document.getElementById('bicara').onclick=function(){
    ucap('<b>Halo!</b> Saya ' + ${JSON.stringify(String(o.nama || kar.nama))} + ', agen WhatsApp kamu. Ada yang bisa saya bantu?');
  };

  /* ganti SVG tanpa memuat ulang halaman (server yang menggambar) */
  function muat(){
    fetch('avatar.svg?mood='+mood+'&palet='+palet+'&karakter='+karakter,{cache:'no-store'})
      .then(function(r){ return r.ok? r.text(): null; })
      .then(function(isi){
        if(!isi) return;
        var sementara=document.createElement('div');
        sementara.innerHTML=isi;
        var baru=sementara.querySelector('svg');
        if(!baru) return;
        svg.replaceWith(baru); svg=baru;
      }).catch(function(){});
  }

  /* ikuti keadaan agen (poll 2,5 detik — sama dengan aturan panel) */
  function status(){
    fetch('api/agent/status',{cache:'no-store'}).then(function(r){
      return r.ok? r.json(): null;
    }).then(function(j){
      if(!j||!j.agent){ lencana.textContent='agen belum siap'; return; }
      lencana.textContent='siaga · '+j.agent.modelSiap+'/'+j.agent.modelTotal+' model';
      var nama=null;
      if(j.penyedia){ for(var i=0;i<j.penyedia.length;i++){ if(j.penyedia[i].terakhir){ nama=j.penyedia[i].nama; } } }
      if(nama) ucap('Balasan terakhir lewat <b>'+nama+'</b>.');
    }).catch(function(){ lencana.textContent='panel offline'; });
  }

  jadwalkedip(); detak(); status();
  setInterval(status, 2500);
})();
</script>
</body></html>`;
}

/* ---------------------------------------------------------------- PNG -----*/
async function png(o = {}) {
  const sharp = require('sharp');
  const lebar = Math.round(angka(o.lebar, 160, 4096, 900));
  const isi = Buffer.from(svg({ ...o, latar: o.latar !== false }), 'utf8');
  return sharp(isi, { density: Math.max(96, Math.round((lebar / 640) * 96)) })
    .resize({ width: lebar, withoutEnlargement: false })
    .png({ compressionLevel: 9, palette: false })
    .toBuffer();
}

async function simpanPng(jalur, o = {}) {
  const buf = await png(o);
  fs.mkdirSync(path.dirname(jalur), { recursive: true });
  fs.writeFileSync(jalur, buf);
  return jalur;
}

module.exports = { svg, html, png, simpanPng, PALET, MOOD, KARAKTER, ambilPalet, ambilKarakter };
