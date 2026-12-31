'use strict';
/* ============================================================================
 * AVATAR VTUBER — wajah agen EYANVERS (SVG, tanpa aset luar)
 *
 * Kenapa dibuat sendiri, bukan Live2D:
 *   • Live2D/VRM butuh model (`.moc3`/`.vrm`) + SDK pihak ketiga dan akses
 *     jaringan. Di server bot ini, halaman panel harus tetap ringan & jalan
 *     tanpa internet.
 *   • Semua yang butuh ekspresi bisa dicapai dengan SVG + animasi: kedip,
 *     lip-sync, angguk, rambut bergoyang, mata mengikuti kursor.
 *
 * Dipakai di tiga tempat:
 *   1. halaman hidup  GET /avatar  (lib ini → html()), poll status 2,5 dtk
 *   2. gambar diam    png()        lewat sharp (untuk dikirim ke WhatsApp)
 *   3. alat agen      avatar_agen  (lib/agen/alat.js) → PNG siap kirim
 *
 * Ekspresi: netral · senang · fokus · kaget · sedih · error
 * Status  : siaga · berpikir · bicara · selesai
 * ========================================================================== */
const path = require('path');
const fs = require('fs');

/* ---------------------------------------------------------------- palet --- */
const PALET = {
  malam: {                             /* bawaan: senada panel biru gelap */
    nama: 'Malam',
    latar1: '#0b1024', latar2: '#141a3d', latar3: '#1d1140',
    kulit: '#ffe3d3', kulitGelap: '#f3c4ae', kulitBayang: '#e0a992',
    rambut1: '#3ff0d8', rambut2: '#4f8ef7', rambut3: '#7b5cff',
    mata1: '#0ff7d0', mata2: '#2f7cf6', mataTepi: '#0b2a5a',
    pakaian1: '#1b2340', pakaian2: '#0e1428', garis: '#38e8d0',
    aksen: '#ff5fa2', blush: '#ff9c9c', sorot: '#ffffff',
  },
  sakura: {
    nama: 'Sakura',
    latar1: '#fff2f6', latar2: '#ffe3ee', latar3: '#f7e6ff',
    kulit: '#ffe6d8', kulitGelap: '#f6c8b4', kulitBayang: '#e6ac97',
    rambut1: '#ff9ac1', rambut2: '#ff77a9', rambut3: '#c46bff',
    mata1: '#ff8fc0', mata2: '#a45bff', mataTepi: '#6b2350',
    pakaian1: '#fdeaf4', pakaian2: '#e6c3d8', garis: '#ff7fb2',
    aksen: '#7b5cff', blush: '#ff9fb6', sorot: '#ffffff',
  },
  siang: {
    nama: 'Siang',
    latar1: '#eaf3ff', latar2: '#dbeafe', latar3: '#e8e0ff',
    kulit: '#ffe3d3', kulitGelap: '#f4c3ad', kulitBayang: '#dfa78f',
    rambut1: '#39c5ff', rambut2: '#2f7cf6', rambut3: '#6f5cff',
    mata1: '#39c5ff', mata2: '#1e4fd8', mataTepi: '#123b6b',
    pakaian1: '#2b3557', pakaian2: '#1a2138', garis: '#3fa9f5',
    aksen: '#ff7a59', blush: '#ffa8a8', sorot: '#ffffff',
  },
};

const MOOD = ['netral', 'senang', 'fokus', 'kaget', 'sedih', 'error'];

/* ------------------------------------------------------------ karakter ---
 * Dua karakter yang sama dengan model 3D (lib/avatar-vrm.js: Alicia & Mira).
 * Sebelumnya wajah 2D selalu satu orang: pengguna yang minta "mana Mira?"
 * tetap menerima gambar yang sama, sehingga "dua karakter" hanya klaim di
 * dokumen. Sekarang tiap karakter punya palet, jumlah ekor rambut, dan
 * aksesori sendiri — terlihat bedanya tanpa harus membuka halaman 3D.
 */
const KARAKTER = {
  alicia: {
    id: 'alicia', nama: 'Alicia', palet: 'malam', ekor: 2, aksesori: 'headset',
    catatan: 'karakter utama, palet biru-gelap, headset agen',
  },
  mira: {
    id: 'mira', nama: 'Mira', palet: 'sakura', ekor: 1, aksesori: 'pita',
    catatan: 'karakter kedua, palet sakura, pita rambut',
  },
};

function ambilKarakter(nama) {
  return KARAKTER[String(nama || '').toLowerCase()] || null;
}

function ambilPalet(nama) {
  return PALET[String(nama || '').toLowerCase()] || PALET.malam;
}

/* --------------------------------------------------------------- bentuk --- */
/* Semua koordinat dalam viewBox 640×820; wajah simetris sumbu x = 320. */

const KEPALA = 'M320 116 C244 116 202 176 200 266 C198 330 206 384 232 424 '
  + 'C254 458 288 480 320 480 C352 480 386 458 408 424 C434 384 442 330 440 266 '
  + 'C438 176 396 116 320 116 Z';

const LEHER = 'M290 466 L288 528 C288 546 302 556 320 556 C338 556 352 546 352 528 L350 466 Z';

const BADAN = 'M320 534 C244 534 178 566 146 624 C122 666 114 732 112 820 '
  + 'L528 820 C526 732 518 666 494 624 C462 566 396 534 320 534 Z';

/* rambut belakang: massa lebar dengan ujung melebar ke bawah */
const RAMBUT_BELAKANG = 'M320 90 C212 90 154 168 156 288 C158 350 148 418 124 486 '
  + 'C112 520 116 552 138 560 C158 566 176 542 186 512 C204 456 220 412 232 370 '
  + 'L408 370 C420 412 436 456 454 512 C464 542 482 566 502 560 C524 552 528 520 516 486 '
  + 'C492 418 482 350 484 288 C486 168 428 90 320 90 Z';

/* poni berlapis: lima ujung, bukan segitiga tajam */
const PONI = 'M320 106 C248 106 202 156 194 250 C206 214 224 190 250 176 '
  + 'C236 206 230 244 234 288 C246 246 262 214 286 192 C282 232 286 272 296 306 '
  + 'C302 262 316 228 334 202 C336 244 344 278 358 306 C366 264 378 230 394 200 '
  + 'C404 228 412 262 408 292 C424 260 436 222 442 186 C456 206 462 224 448 252 '
  + 'C446 158 398 106 320 106 Z';

/* lock poni: daun membulat, dipakai untuk menutup dahi dengan lembut */
function lock(cx, panjang, lebar, miring) {
  const t = panjang - 26;
  return `M${cx - lebar} 114 C${cx - lebar * 1.06} ${114 + (panjang - 114) * 0.52} `
    + `${cx - lebar * 0.5 - miring * 0.4} ${t} ${cx - miring} ${panjang} `
    + `C${cx + lebar * 0.5 - miring * 0.4} ${t} ${cx + lebar * 1.06} ${114 + (panjang - 114) * 0.52} `
    + `${cx + lebar} 114 Z`;
}

/* kunci rambut samping yang membingkai pipi (dicerminkan untuk sisi kanan) */
const KUNCI = 'M196 208 C182 266 180 326 190 384 C196 416 208 442 224 458 '
  + 'C214 420 210 384 212 350 C214 300 224 250 240 214 Z';

/* ekor rambut depan yang jatuh di atas bahu */
const EKOR = 'M210 344 C202 424 198 504 204 574 C208 624 220 662 238 678 '
  + 'C232 622 230 562 234 502 C238 442 246 390 256 348 Z';

/* kecerahan warna (0 gelap – 1 terang): dipakai memilih warna teks papan nama
   supaya tetap terbaca di palet terang (Sakura/Siang) */
function luminans(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length < 6) return 0.5;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ------------------------------------------------------------------ mutu --- */
function angka(v, min, max, bawaan) {
  const n = Number(v);
  if (!Number.isFinite(n)) return bawaan;
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------------------------------------------ SVG ---- */
/**
 * @param {object} o
 * @param {string} o.mood      netral|senang|fokus|kaget|sedih|error
 * @param {number} o.blink     0 (mata terbuka) – 1 (tertutup)
 * @param {number} o.bicara    0 (mulut diam) – 1 (mulut terbuka)
 * @param {string} o.palet     malam|sakura|siang
 * @param {string} o.nama      nama yang ditampilkan di papan nama
 * @param {string} o.status    siaga|berpikir|bicara|selesai
 * @param {boolean} o.latar    gambar latar (matikan untuk stiker transparan)
 * @param {boolean} o.papan    papan nama bawah
 * @param {number} o.putar     derajat kemiringan kepala (idle/goyang)
 */
/* strand rambut: pangkal sempit di atas, ujung meruncing — dipakai berlapis
   supaya terbaca sebagai helai, bukan blok */
function strand(cx, pangkal, ujung, lebar, condong) {
  const t = ujung - (ujung - pangkal) * 0.3;
  const u = cx + (condong || 0);
  return `M${cx - lebar} ${pangkal} Q${cx - lebar * 0.72} ${t} ${u} ${ujung} `
    + `Q${cx + lebar * 0.72} ${t} ${cx + lebar} ${pangkal} Z`;
}

/* kubah rambut: garis atas mengikuti kepala, garis bawah disembunyikan poni */
function kubah(lebar, tinggi) {
  const l = 320 - lebar;
  const r = 320 + lebar;
  return `M${l} ${tinggi} C${l} ${tinggi - 130} 248 96 320 96 C392 96 ${r} ${tinggi - 130} ${r} ${tinggi} `
    + `C${r} ${tinggi} 392 ${tinggi - 26} 320 ${tinggi - 26} C248 ${tinggi - 26} ${l} ${tinggi} ${l} ${tinggi} Z`;
}

function svg(o = {}) {
  const kar = ambilKarakter(o.karakter);
  const p = ambilPalet(o.palet || (kar && kar.palet));
  const mood = MOOD.includes(o.mood) ? o.mood : 'netral';
  const blink = angka(o.blink, 0, 1, 0);
  const bicara = angka(o.bicara, 0, 1, 0);
  const putar = angka(o.putar, -6, 6, 0);
  const latar = o.latar !== false;
  const papan = o.papan !== false;
  const nama = esc(o.nama || (kar && kar.nama) || 'Eyan');
  const status = esc(o.status || 'siaga');

  /* palet terang (latar papan nama > 0,6) → teks papan jadi gelap */
  const papanTerang = luminans(p.latar1) > 0.6;
  const teksPapan = papanTerang ? '#101736' : '#ffffff';
  const statusPapan = papanTerang ? p.aksen : p.garis;

  const tirai = (86 * blink).toFixed(1);
  const irisK = mood === 'fokus' || mood === 'error' ? 0.85 : (mood === 'kaget' ? 1.08 : 1);
  const lebarMata = mood === 'kaget' ? 1.04 : 1;

  const alis = {
    netral: { kiri: 'M240 312 C258 303 278 303 296 310', kanan: 'M344 310 C362 303 382 303 400 312', tebal: 6.5 },
    senang: { kiri: 'M240 306 C258 295 280 297 298 306', kanan: 'M342 306 C360 297 382 295 400 306', tebal: 6.5 },
    fokus: { kiri: 'M240 314 C260 307 280 307 298 312', kanan: 'M342 312 C360 307 380 307 400 314', tebal: 9 },
    kaget: { kiri: 'M240 298 C258 285 280 285 298 296', kanan: 'M342 296 C360 285 382 285 400 298', tebal: 6.5 },
    sedih: { kiri: 'M240 316 C258 302 280 300 298 308', kanan: 'M342 308 C360 300 382 302 400 316', tebal: 6.5 },
    error: { kiri: 'M240 310 C258 306 280 310 298 316', kanan: 'M342 316 C360 310 382 306 400 310', tebal: 9.5 },
  }[mood];

  const lebarMulut = 18 + bicara * 11;
  const bukaMulut = 3 + bicara * 24;
  const xa = 320 - lebarMulut / 2;
  const xb = 320 + lebarMulut / 2;
  const mulut = {
    netral: `M${xa} 442 Q320 ${442 + bukaMulut * 0.5} ${xb} 442`,
    senang: `M${xa - 2} 437 Q320 ${446 + bukaMulut * 0.7} ${xb + 2} 437`,
    fokus: `M${xa + 4} 444 L${xb - 4} 444`,
    kaget: `M${320 - 12} 442 Q320 429 ${320 + 12} 442 Q320 ${450 + bukaMulut * 0.8} ${320 - 12} 442`,
    sedih: `M${xa} 450 Q320 434 ${xb} 450`,
    error: `M${xa} 448 Q${320 - 8} 438 ${320} 444 Q${320 + 8} 450 ${xb} 440`,
  }[mood];

  const warnaMata = mood === 'error' ? '#ff5a78' : null;
  const mulutTerbuka = bicara > 0.06 && ['netral', 'senang', 'kaget'].includes(mood);

  const mata = (cx, sisi, idKelopak) => `
  <g>
    <clipPath id="${idKelopak}Clip"><ellipse cx="${cx}" cy="364" rx="${(36 * lebarMata).toFixed(1)}" ry="${(38 * (mood === 'kaget' ? 1.06 : 1)).toFixed(1)}"/></clipPath>
    <ellipse cx="${cx}" cy="364" rx="${(36 * lebarMata).toFixed(1)}" ry="${(38 * (mood === 'kaget' ? 1.06 : 1)).toFixed(1)}" fill="#fdfaff"/>
    <g clip-path="url(#${idKelopak}Clip)">
      <ellipse cx="${cx}" cy="368" rx="${(27 * irisK).toFixed(1)}" ry="${(32 * irisK).toFixed(1)}" fill="url(#iris)"/>
      <ellipse cx="${cx}" cy="370" rx="${(11 * irisK).toFixed(1)}" ry="${(16 * irisK).toFixed(1)}" fill="${p.mataTepi}" opacity=".88"/>
      <circle cx="${cx - 8}" cy="352" r="7" fill="#ffffff" opacity=".95"/>
      <circle cx="${cx + 10}" cy="382" r="3.6" fill="#ffffff" opacity=".45"/>
      <ellipse cx="${cx}" cy="332" rx="${(38 * lebarMata).toFixed(1)}" ry="11" fill="${p.mataTepi}" opacity=".15"/>
      <rect class="kelopak" data-kelopak="${idKelopak}" x="${cx - 40}" y="326" width="80" height="${tirai}" fill="${p.kulit}"/>
      <rect x="${cx - 40}" y="${364 - 38}" width="80" height="4" fill="${p.kulitGelap}" opacity=".18"/>
    </g>
    <path d="M${cx - 37} 344 C${cx - 22} 320 ${cx + 22} 320 ${cx + 37} 342" fill="none"
      stroke="${p.mataTepi}" stroke-width="7.5" stroke-linecap="round"/>
    <path d="M${cx + sisi * 36} 338 L${cx + sisi * 50} 328" stroke="${p.mataTepi}" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M${cx - 26} 394 C${cx - 10} 401 ${cx + 10} 401 ${cx + 26} 394" fill="none"
      stroke="${p.mataTepi}" stroke-opacity=".3" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 820" width="640" height="820" role="img" aria-label="Avatar agen ${nama}">
<defs>
  <radialGradient id="bg" cx="50%" cy="32%" r="82%">
    <stop offset="0%" stop-color="${p.latar2}"/><stop offset="56%" stop-color="${p.latar1}"/><stop offset="100%" stop-color="${p.latar3}"/>
  </radialGradient>
  <radialGradient id="halo" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="${p.garis}" stop-opacity=".42"/>
    <stop offset="55%" stop-color="${p.rambut2}" stop-opacity=".12"/>
    <stop offset="100%" stop-color="${p.rambut2}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="kulit" gradientUnits="userSpaceOnUse" x1="240" y1="120" x2="400" y2="470">
    <stop offset="0%" stop-color="${p.kulit}"/><stop offset="70%" stop-color="${p.kulit}"/><stop offset="100%" stop-color="${p.kulitGelap}"/>
  </linearGradient>
  <linearGradient id="rambut" gradientUnits="userSpaceOnUse" x1="196" y1="96" x2="470" y2="700">
    <stop offset="0%" stop-color="${p.rambut1}"/><stop offset="46%" stop-color="${p.rambut2}"/><stop offset="100%" stop-color="${p.rambut3}"/>
  </linearGradient>
  <linearGradient id="rambutGelap" gradientUnits="userSpaceOnUse" x1="150" y1="120" x2="500" y2="720">
    <stop offset="0%" stop-color="${p.rambut3}"/><stop offset="55%" stop-color="${p.rambut2}"/><stop offset="100%" stop-color="${p.rambut1}"/>
  </linearGradient>
  <linearGradient id="pakaian" x1="0.2" y1="0" x2="0.8" y2="1">
    <stop offset="0%" stop-color="${p.pakaian1}"/><stop offset="100%" stop-color="${p.pakaian2}"/>
  </linearGradient>
  <radialGradient id="iris" cx="46%" cy="28%" r="78%">
    <stop offset="0%" stop-color="#ffffff" stop-opacity=".9"/>
    <stop offset="32%" stop-color="${warnaMata || p.mata1}"/>
    <stop offset="100%" stop-color="${p.mata2}"/>
  </radialGradient>
  <radialGradient id="blush" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="${p.blush}" stop-opacity=".5"/><stop offset="100%" stop-color="${p.blush}" stop-opacity="0"/>
  </radialGradient>
  <filter id="cahaya" x="-70%" y="-70%" width="240%" height="240%">
    <feGaussianBlur stdDeviation="3.2" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="lembut" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
</defs>

${latar ? `<rect width="640" height="820" fill="url(#bg)"/>
<g opacity=".14" stroke="${p.garis}" stroke-width="1">
  ${Array.from({ length: 16 }, (_, i) => `<line x1="0" y1="${40 + i * 52}" x2="640" y2="${40 + i * 52}"/>`).join('')}
  ${Array.from({ length: 12 }, (_, i) => `<line x1="${30 + i * 54}" y1="0" x2="${30 + i * 54}" y2="820"/>`).join('')}
</g>
<circle cx="320" cy="330" r="300" fill="url(#halo)"/>
<circle cx="320" cy="330" r="246" fill="none" stroke="${p.garis}" stroke-opacity=".3" stroke-width="1.6" stroke-dasharray="12 16"/>
<circle cx="320" cy="330" r="280" fill="none" stroke="${p.aksen}" stroke-opacity=".16" stroke-width="1.2" stroke-dasharray="3 20"/>` : ''}

<g transform="rotate(${putar} 320 470)">
  <!-- 1. rambut belakang -->
  <path d="M320 92 C214 92 158 166 160 292 C162 360 152 430 130 496 C120 528 124 556 144 562
    C162 568 178 546 188 518 C206 462 222 418 236 380 L404 380 C418 418 434 462 452 518
    C462 546 478 568 496 562 C516 556 520 528 510 496 C488 430 478 360 480 292
    C482 166 426 92 320 92 Z" fill="url(#rambutGelap)" opacity=".96"/>
  <path d="M186 330 C176 404 170 470 176 528" fill="none" stroke="${p.rambut1}" stroke-opacity=".22" stroke-width="6" stroke-linecap="round"/>
  <path d="M454 330 C464 404 470 470 464 528" fill="none" stroke="${p.rambut1}" stroke-opacity=".22" stroke-width="6" stroke-linecap="round"/>

  <!-- 2. ekor rambut samping (di belakang wajah, jatuh di bahu).
       Jumlahnya mengikuti karakter: Mira satu ekor, Alicia dua. -->
  <path d="${strand(200, 330, 690, 26, -10)}" fill="url(#rambutGelap)"/>
  ${kar && kar.ekor === 1 ? '' : `<path d="${strand(440, 330, 690, 26, 10)}" fill="url(#rambutGelap)"/>`}

  <!-- 3. badan -->
  <path d="M320 534 C246 534 182 566 150 624 C126 666 118 732 116 820 L524 820
    C522 732 514 666 490 624 C458 566 394 534 320 534 Z" fill="url(#pakaian)"/>
  <path d="M320 534 C246 534 182 566 150 624 C126 666 118 732 116 820 L524 820
    C522 732 514 666 490 624 C458 566 394 534 320 534 Z" fill="none"
    stroke="${papanTerang ? p.pakaian2 : p.garis}" stroke-opacity="${papanTerang ? '.55' : '.3'}" stroke-width="2"/>
  <!-- kemeja dalam -->
  <path d="M320 552 L282 638 L320 716 L358 638 Z" fill="${p.pakaian2}"/>
  <!-- kerah selendang -->
  <path d="M300 538 C262 566 238 606 228 656 C250 664 276 656 296 636 C314 618 322 590 320 566 Z"
    fill="${p.pakaian1}" stroke="${p.garis}" stroke-opacity=".42" stroke-width="2"/>
  <path d="M340 538 C378 566 402 606 412 656 C390 664 364 656 344 636 C326 618 318 590 320 566 Z"
    fill="${p.pakaian1}" stroke="${p.garis}" stroke-opacity=".42" stroke-width="2"/>
  <path d="M320 566 C320 596 300 628 268 648" fill="none" stroke="${p.garis}" stroke-opacity=".2" stroke-width="1.6"/>
  <path d="M320 566 C320 596 340 628 372 648" fill="none" stroke="${p.garis}" stroke-opacity=".2" stroke-width="1.6"/>
  <!-- syal tipis -->
  <path d="M300 534 C310 546 330 546 340 534 L340 546 C330 558 310 558 300 546 Z" fill="${p.aksen}" opacity=".92"/>
  <path d="M318 550 L312 584 L320 578 L320 552 Z" fill="${p.aksen}" opacity=".8"/>
  <path d="M322 550 L328 584 L320 578 L320 552 Z" fill="${p.aksen}" opacity=".65"/>
  <!-- lencana -->
  <g transform="translate(320 676)">
    <circle r="19" fill="${p.latar1}" stroke="${p.garis}" stroke-width="1.8" stroke-opacity=".8"/>
    <rect x="-6" y="-8" width="4" height="16" rx="1" fill="${p.garis}"/>
    <rect x="-2" y="-8" width="8" height="3.6" rx="1" fill="${p.garis}"/>
    <rect x="-2" y="-1.8" width="6" height="3.6" rx="1" fill="${p.garis}"/>
    <rect x="-2" y="4.4" width="8" height="3.6" rx="1" fill="${p.garis}"/>
  </g>
  <path d="M320 716 L320 820" stroke="${p.garis}" stroke-opacity=".22" stroke-width="2"/>

  <!-- 3. leher -->
  <path d="M288 460 L286 512 C286 534 300 546 320 546 C340 546 354 534 354 512 L352 460 Z" fill="${p.kulitBayang}"/>
  <path d="M288 464 C288 494 302 504 320 504 C338 504 352 494 352 464 Z" fill="${p.kulitGelap}" opacity=".9"/>

  <!-- 4. telinga -->
  <ellipse cx="204" cy="366" rx="15" ry="27" fill="${p.kulitGelap}"/>
  <ellipse cx="436" cy="366" rx="15" ry="27" fill="${p.kulitGelap}"/>

  <!-- 5. wajah -->
  <path d="M320 120 C248 120 206 178 204 264 C202 326 210 378 234 416
    C255 450 288 470 320 470 C352 470 385 450 406 416 C430 378 438 326 436 264
    C434 178 392 120 320 120 Z" fill="url(#kulit)"/>
  <path d="M206 250 C232 300 282 316 320 310 C358 316 408 300 434 250 C430 330 390 362 320 362
    C250 362 210 330 206 250 Z" fill="${p.kulitBayang}" opacity=".22"/>
  <ellipse cx="254" cy="410" rx="33" ry="19" fill="url(#blush)"/>
  <ellipse cx="386" cy="410" rx="33" ry="19" fill="url(#blush)"/>

  <!-- 6. rambut: kubah + poni satu siluet (ujung runcing, tanpa sambungan) -->
  <path d="${kubah(134, 300)}" fill="url(#rambut)"/>
  <path d="M196 296 C196 164 248 96 320 96 C392 96 444 164 444 296
    C398 302 356 322 320 322 C284 322 242 302 196 296 Z" fill="url(#rambut)"/>
  <!-- helai panjang yang membingkai pipi -->
  <path d="${strand(212, 236, 428, 15, -3)}" fill="url(#rambut)"/>
  <path d="${strand(428, 236, 428, 15, 3)}" fill="url(#rambut)"/>
  <g fill="none" stroke="${p.rambut1}" stroke-opacity=".3" stroke-width="2" stroke-linecap="round">
    <path d="M256 150 C266 202 262 260 254 298"/>
    <path d="M304 140 C310 198 306 258 302 308"/>
    <path d="M348 140 C342 198 344 258 348 306"/>
    <path d="M394 152 C386 202 390 258 396 296"/>
  </g>
  <path d="M258 132 C290 112 352 112 384 130" fill="none" stroke="${p.sorot}" stroke-opacity=".36" stroke-width="8" stroke-linecap="round"/>
  <path d="M232 190 C248 172 268 164 284 166" fill="none" stroke="${p.sorot}" stroke-opacity=".22" stroke-width="4.5" stroke-linecap="round"/>

  <!-- 7. alis -->
  <path d="${alis.kiri}" fill="none" stroke="${p.mataTepi}" stroke-width="${alis.tebal}" stroke-linecap="round" opacity=".92"/>
  <path d="${alis.kanan}" fill="none" stroke="${p.mataTepi}" stroke-width="${alis.tebal}" stroke-linecap="round" opacity=".92"/>

  <!-- 8. mata -->
  ${mata(268, -1, 'kelopakKiri')}
  ${mata(372, 1, 'kelopakKanan')}

  <!-- 9. hidung & mulut -->
  <path d="M320 406 C326 413 326 419 320 421" fill="none" stroke="${p.kulitBayang}" stroke-width="3.2" stroke-linecap="round" opacity=".8"/>
  <g id="mulut">
    ${mulutTerbuka ? `<ellipse cx="320" cy="${442 + bukaMulut * 0.35}" rx="${lebarMulut / 2}" ry="${bukaMulut / 2 + 3}" fill="#732741"/>` : ''}
    <path d="${mulut}" fill="none" stroke="#a83b58" stroke-width="${mood === 'fokus' ? 4 : 4.6}" stroke-linecap="round"/>
    ${['fokus', 'error'].includes(mood) ? `<path d="M${xa + 6} 452 L${xb - 6} 452" stroke="#a83b58" stroke-width="2.8" stroke-linecap="round" opacity=".6"/>` : ''}
  </g>

  <!-- 10. headset -->
  <g>
    <path d="M212 296 C194 298 186 318 186 348 C186 380 196 400 212 404" fill="none" stroke="${p.garis}" stroke-opacity=".55" stroke-width="6"/>
    <path d="M428 296 C446 298 454 318 454 348 C454 380 444 400 428 404" fill="none" stroke="${p.garis}" stroke-opacity=".55" stroke-width="6"/>
    <ellipse cx="186" cy="354" rx="24" ry="32" fill="${p.pakaian1}" stroke="${p.garis}" stroke-width="2.2" stroke-opacity=".8" transform="rotate(-10 176 352)"/>
    <ellipse cx="186" cy="354" rx="13" ry="18" fill="${p.latar1}" opacity=".92" transform="rotate(-10 176 352)"/>
    <circle cx="186" cy="354" r="4.6" fill="${p.garis}" filter="url(#cahaya)"/>
    <ellipse cx="454" cy="354" rx="24" ry="32" fill="${p.pakaian1}" stroke="${p.garis}" stroke-width="2.2" stroke-opacity=".8" transform="rotate(10 464 352)"/>
    <ellipse cx="454" cy="354" rx="13" ry="18" fill="${p.latar1}" opacity=".92" transform="rotate(10 464 352)"/>
    <circle cx="454" cy="354" r="4.6" fill="${p.garis}" filter="url(#cahaya)"/>
    <path d="M170 384 C176 428 206 462 250 476 C264 480 274 472 272 462 C270 453 262 449 250 447
      C218 441 194 416 186 378 Z" fill="${p.pakaian2}" stroke="${p.garis}" stroke-opacity=".4" stroke-width="2"/>
    <circle cx="262" cy="464" r="7" fill="${p.aksen}" filter="url(#cahaya)"/>
    <circle cx="262" cy="464" r="2.6" fill="#ffffff" opacity=".9"/>
  </g>

  <!-- 11. aksesori karakter (Mira: pita rambut) — pembeda wajah, bukan hiasan
       dokumen: tanpa ini dua karakter menghasilkan gambar yang sama. -->
  ${kar && kar.aksesori === 'pita' ? `<g transform="translate(226 176) rotate(-18)">
    <path d="M0 0 L-46 -26 L-46 30 Z" fill="${p.aksen}" opacity=".95"/>
    <path d="M0 0 L46 -26 L46 30 Z" fill="${p.aksen}" opacity=".78"/>
    <circle r="11" fill="${p.latar1}" stroke="${p.aksen}" stroke-width="2.4"/>
  </g>` : ''}
</g>

${papan ? `
<g>
  <rect x="148" y="748" width="344" height="56" rx="18" fill="${p.latar1}" fill-opacity="${papanTerang ? '.94' : '.88'}"
    stroke="${papanTerang ? p.pakaian2 : p.garis}" stroke-opacity=".5" stroke-width="1.6"/>
  <circle cx="180" cy="776" r="6.5" fill="${status === 'bicara' ? p.aksen : p.garis}" filter="url(#cahaya)"/>
  <text x="200" y="783" font-family="ui-sans-serif,system-ui,Segoe UI,Roboto,Arial" font-size="22" font-weight="700" fill="${teksPapan}">${nama}</text>
  <text x="472" y="783" text-anchor="end" font-family="ui-sans-serif,system-ui,Segoe UI,Roboto,Arial" font-size="15.5" font-weight="600" fill="${statusPapan}" opacity=".95">● ${status}</text>
</g>` : ''}
</svg>`;
}

/* -------------------------------------------------------------- HTML hidup --- */
function html(o = {}) {
  const base = svg({ ...o, papan: true });
  const paletAwal = (o.palet && PALET[o.palet]) ? o.palet : 'malam';
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avatar Agent · ${esc(o.nama || 'Eyan')}</title>
<style>
  :root{--bg:#080b18;--kartu:#101632;--garis:#2a3768;--teks:#eaf0ff;--redup:#93a0cc;--neon:#38e8d0;--pink:#ff5fa2}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:radial-gradient(900px 600px at 50% -10%,#18204a 0%,#0a0e20 55%,#070a14 100%);
       color:var(--teks);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
       display:flex;flex-direction:column;align-items:center;padding:22px 16px 40px;gap:18px}
  h1{font-size:17px;margin:0;letter-spacing:.4px;font-weight:700}
  header{display:flex;align-items:center;gap:10px;width:100%;max-width:720px;justify-content:space-between}
  .badge{font-size:11.5px;padding:4px 10px;border-radius:99px;background:#132a52;color:var(--neon);font-weight:700;
         border:1px solid #1d3f77;letter-spacing:.3px}
  .panggung{position:relative;width:100%;max-width:520px;aspect-ratio:640/820;border-radius:26px;overflow:hidden;
            border:1px solid #1d2750;box-shadow:0 26px 60px -22px #000a,0 0 0 1px #38e8d01a inset}
  .panggung svg{display:block;width:100%;height:100%}
  .panggung::after{content:"";position:absolute;inset:0;pointer-events:none;
    background:radial-gradient(120% 80% at 50% 0%,transparent 55%,#00000055 100%)}
  .balon{position:absolute;top:16px;left:14px;right:14px;padding:11px 14px;border-radius:14px;background:#0b1230ee;
         border:1px solid #2b3a72;font-size:13.5px;color:#dfe8ff;opacity:0;transform:translateY(-6px);
         transition:.28s ease;line-height:1.45}
  .balon.tampil{opacity:1;transform:none}
  .balon b{color:var(--neon)}
  .kendali{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;width:100%;max-width:720px}
  button{font:inherit;font-size:13.5px;font-weight:650;padding:9px 14px;border-radius:12px;cursor:pointer;
         background:#141c3d;color:#cfe0ff;border:1px solid #27346a;transition:.16s}
  button:hover{background:#1b2550;border-color:#3b4f95;transform:translateY(-1px)}
  button.aktif{background:linear-gradient(135deg,#1f7fbe,#38e8d0);color:#04121a;border-color:#38e8d0}
  @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head>
<body>
<header>
  <h1>Avatar Agent · ${esc(o.nama || 'Eyan')}</h1>
  <span class="badge" id="status">Menyambung</span>
</header>

<div class="panggung" id="panggung">
  ${base}
  <div class="balon" id="balon"></div>
</div>

<div class="kendali">
  <button data-mood="netral" class="aktif">Netral</button>
  <button data-mood="senang">Senang</button>
  <button data-mood="fokus">Fokus</button>
  <button data-mood="kaget">Kaget</button>
  <button data-mood="sedih">Sedih</button>
  <button data-mood="error">Error</button>
</div>
<div class="kendali">
  <button id="bicara">Coba bicara</button>
  <button data-palet="malam" class="aktif">Malam</button>
  <button data-palet="sakura">Sakura</button>
  <button data-palet="siang">Siang</button>
</div>

<script>
(function(){
  var panggung=document.getElementById('panggung');
  var balon=document.getElementById('balon');
  var lencana=document.getElementById('status');
  var svg=panggung.querySelector('svg');
  var mood='netral', palet='${paletAwal}';
  var sasaranBicara=0, bicaraSekarang=0, kedip=0, kedipTimer=0, putar=0, arahPutar=1, t;

  function el(id){ return svg.querySelector('#'+id); }
  function atur(sel,fn){ var n=svg.querySelectorAll(sel); for(var i=0;i<n.length;i++) fn(n[i],i); }

  /* --- kedip: acak 2,4–5,2 dtk, 110 ms tutup --- */
  function jadwalkedip(){
    clearTimeout(kedipTimer);
    kedipTimer=setTimeout(function(){
      kedip=1; gambar();
      setTimeout(function(){ kedip=0; gambar(); jadwalkedip(); }, 110);
    }, 2400+Math.random()*2800);
  }

  /* --- mulut bergerak halus menuju sasaran (lip-sync sederhana) --- */
  function gambar(){
    /* kelopak mata: tinggi tirai kulit 0..86 px */
    atur('.kelopak',function(n){ n.setAttribute('height', (kedip*86).toFixed(1)); });
    /* mulut: digambar ulang oleh server? tidak — cukup skala vertikal */
    var buka=Math.min(1,bicaraSekarang);
    var mulut=el('mulut');
    if(mulut) mulut.setAttribute('transform','translate(320 442) scale(1 '+(1+buka*1.9).toFixed(2)+') translate(-320 -442)');
    putar+=arahPutar*0.06;
    if(putar>1.6||putar<-1.6) arahPutar*=-1;
    if(svg) svg.style.transform='rotate('+(putar*0.35).toFixed(2)+'deg)';
  }

  function detak(){
    bicaraSekarang+=(sasaranBicara-bicaraSekarang)*0.22;
    if(sasaranBicara>0 && bicaraSekarang>0.9*Math.min(1,sasaranBicara)) sasaranBicara=0.25+Math.random()*0.55;
    gambar();
    requestAnimationFrame(detak);
  }

  function ucap(teks){
    balon.innerHTML=teks; balon.classList.add('tampil');
    sasaranBicara=1;
    clearTimeout(t);
    t=setTimeout(function(){ sasaranBicara=0; balon.classList.remove('tampil'); }, Math.min(9000, 1200+String(teks).length*45));
  }

  var tombolMood=document.querySelectorAll('[data-mood]');
  for(var i=0;i<tombolMood.length;i++){
    tombolMood[i].onclick=function(){
      mood=this.getAttribute('data-mood');
      for(var j=0;j<tombolMood.length;j++) tombolMood[j].classList.remove('aktif');
      this.classList.add('aktif');
      muat();
    };
  }
  var tombolPalet=document.querySelectorAll('[data-palet]');
  for(var k=0;k<tombolPalet.length;k++){
    tombolPalet[k].onclick=function(){
      palet=this.getAttribute('data-palet');
      for(var j=0;j<tombolPalet.length;j++) tombolPalet[j].classList.remove('aktif');
      this.classList.add('aktif');
      muat();
    };
  }
  document.getElementById('bicara').onclick=function(){
    ucap('<b>Halo!</b> Saya ' + ${JSON.stringify(String(o.nama || 'Eyan'))} + ', agen WhatsApp kamu. Ada yang bisa saya bantu?');
  };

  /* ganti SVG tanpa memuat ulang halaman (server yang menggambar) */
  function muat(){
    fetch('avatar.svg?mood='+mood+'&palet='+palet,{cache:'no-store'})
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

  /* ikuti keadaan agen (poll 2,5 dtk — sama dengan aturan panel) */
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

/* --------------------------------------------------------------- PNG -------- */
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
