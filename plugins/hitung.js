'use strict';
/* PLUGIN: hitung — kalkulator yang AMAN.
 *
 * Kenapa bukan `eval`: bot menerima teks dari siapa pun. `eval` pada teks
 * pengguna = menyerahkan server. Di sini ekspresi diurai sendiri: hanya angka,
 * + - * / % ^, tanda kurung, dan beberapa fungsi (akar, bulat, min, maks, rata).
 * Tidak ada akses ke variabel, fungsi, atau properti apa pun. */

const FUNGSI = {
  akar: Math.sqrt, bulat: Math.round, bawah: Math.floor, atas: Math.ceil,
  mutlak: Math.abs, min: Math.min, maks: Math.max, rata: (...x) => x.reduce((a, b) => a + b, 0) / x.length,
};

function urai(teks) {
  /* Koma = tanda desimal (kebiasaan Indonesia). Pemisah argumen fungsi
     memakai titik koma, supaya "maks(3,5;9)" tidak salah tafsir. */
  const s = String(teks).toLowerCase().replace(/\s+/g, '')
    .replace(/×/g, '*').replace(/÷/g, '/').replace(/:/g, '/').replace(/,/g, '.');
  let i = 0;

  const angka = () => {
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (!m) throw new Error('angka diharapkan di posisi ' + (i + 1));
    i += m[0].length;
    return Number(m[0]);
  };

  /* tata bahasa: suku -> faktor -> pangkat -> dasar */
  const dasar = () => {
    if (s[i] === '(') { i++; const v = suku(); if (s[i] !== ')') throw new Error('tanda kurung tutup hilang'); i++; return v; }
    const nama = /^[a-z]+/.exec(s.slice(i));
    if (nama) {
      const fn = FUNGSI[nama[0]];
      if (!fn) throw new Error(`fungsi "${nama[0]}" tidak dikenal (ada: ${Object.keys(FUNGSI).join(', ')})`);
      i += nama[0].length;
      if (s[i] !== '(') throw new Error('fungsi harus diikuti tanda kurung, mis. akar(9)');
      i++;
      const args = [suku()];
      while (s[i] === ';') { i++; args.push(suku()); }
      if (s[i] !== ')') throw new Error('tanda kurung tutup hilang');
      i++;
      return fn(...args);
    }
    if (s[i] === '-') { i++; return -dasar(); }
    if (s[i] === '+') { i++; return dasar(); }
    return angka();
  };
  const pangkat = () => {
    const kiri = dasar();
    if (s[i] === '^') { i++; return kiri ** pangkat(); }
    return kiri;
  };
  const faktor = () => {
    let v = pangkat();
    for (;;) {
      if (s[i] === '*') { i++; v *= pangkat(); }
      else if (s[i] === '/') { i++; const p = pangkat(); if (p === 0) throw new Error('pembagian dengan nol'); v /= p; }
      else if (s[i] === '%') { i++; const p = pangkat(); if (p === 0) throw new Error('sisa bagi dengan nol'); v %= p; }
      else break;
    }
    return v;
  };
  const suku = () => {
    let v = faktor();
    for (;;) {
      if (s[i] === '+') { i++; v += faktor(); }
      else if (s[i] === '-') { i++; v -= faktor(); }
      else break;
    }
    return v;
  };

  if (!s) throw new Error('ekspresi kosong');
  const hasil = suku();
  if (i !== s.length) throw new Error(`ada bagian yang tidak terbaca: "${s.slice(i)}"`);
  if (!Number.isFinite(hasil)) throw new Error('hasil bukan angka terbatas');
  return hasil;
}

module.exports = {
  label: 'hitung angka',
  id: 'hitung',
  keterangan: 'Menghitung ekspresi matematika dengan tepat (+, -, *, /, %, ^, kurung, akar/bulat/min/maks/rata). Pakai untuk hitungan angka apa pun; jangan mengira-ngira hasil aritmatika sendiri.',
  parameter: { ekspresi: 'mis. "(1250000 - 350000) * 12 / 100" atau "akar(144) + maks(3;9)" — koma dipakai sebagai tanda desimal, jadi pemisah argumen memakai titik koma' },
  urai,   /* diekspor supaya bisa diuji tanpa lewat agen */
  async jalankan(arg) {
    try {
      const hasil = urai(arg.ekspresi || arg.rumus || arg.teks || '');
      return { hasil: `${String(arg.ekspresi || arg.rumus || arg.teks)} = ${hasil}` };
    } catch (e) {
      return { hasil: `GAGAL menghitung: ${e.message}` };
    }
  },
};
