'use strict';
/* ============================================================================
 * MEMORI JANGKA PANJANG — fakta yang bertahan lintas percakapan & lintas restart.
 *
 * Berbeda dari lib/ingatan.js (riwayat 6 giliran terakhir per chat), berkas ini
 * menyimpan FAKTA ringkas: "namanya Budi", "suka jawaban singkat", "kerjanya
 * jualan online". Agen menulis lewat alat `ingat`, membaca otomatis di setiap
 * percakapan, dan bisa menghapus lewat alat `lupa`.
 *
 * Berkas: database/agen-fakta.json (atau AGEN_FAKTA_PATH)
 * Batas : AGEN_FAKTA_MAKS (default 200 fakta) — yang terlama dibuang.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..', '..');
const MAKS = Math.max(10, Number(process.env.AGEN_FAKTA_MAKS || 200));

function buatMemoriPanjang({ berkas = process.env.AGEN_FAKTA_PATH || (() => {
  /* fakta pengguna ikut hilang tiap deploy kalau disimpan di folder kontainer */
  try { return require('../durable').berkasData('agen-fakta.json'); } catch (_) { return path.join(AKAR, 'database', 'agen-fakta.json'); }
})() } = {}) {
  let data = [];
  let terakhirBaca = 0;

  const baca = () => {
    try {
      if (!fs.existsSync(berkas)) return (data = []);
      data = JSON.parse(fs.readFileSync(berkas, 'utf8'));
      if (!Array.isArray(data)) data = [];
      terakhirBaca = Date.now();
    } catch (_) { data = []; }
    return data;
  };

  const simpan = () => {
    try {
      fs.mkdirSync(path.dirname(berkas), { recursive: true });
      fs.writeFileSync(berkas, JSON.stringify(data.slice(-MAKS), null, 0));
      return true;
    } catch (_) { return false; }
  };

  /* muat sekali di awal; kalau berkas berubah di luar, baca ulang */
  baca();
  try {
    fs.watchFile(berkas, { interval: 2000 }, () => { if (Date.now() - terakhirBaca > 1500) baca(); });
  } catch (_) {}

  const normal = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

  return {
    berkas,

    /** tambah fakta; fakta kembar tidak digandakan */
    tambah({ fakta, tentang = '' }) {
      const teks = String(fakta || '').trim().slice(0, 240);
      if (teks.length < 3) return null;
      baca();
      const kunci = normal(teks);
      if (data.some((d) => normal(d.fakta) === kunci)) return data.find((d) => normal(d.fakta) === kunci);
      const item = { fakta: teks, tentang: String(tentang || '').slice(0, 60), waktu: Date.now() };
      data.push(item);
      if (data.length > MAKS) data = data.slice(-MAKS);
      simpan();
      return item;
    },

    /** hapus fakta yang memuat teks tertentu; mengembalikan jumlah terhapus */
    hapus(teks) {
      baca();
      const kunci = normal(teks);
      if (!kunci) return 0;
      const sebelum = data.length;
      data = data.filter((d) => !normal(d.fakta).includes(kunci));
      const terhapus = sebelum - data.length;
      if (terhapus) simpan();
      return terhapus;
    },

    semua() { return baca().slice(); },

    /** fakta yang relevan untuk pengirim ini + fakta umum */
    untuk(pengirim = '') {
      baca();
      const siapa = normal(pengirim);
      return data.filter((d) => !d.tentang || !siapa || normal(d.tentang) === siapa).slice(-40);
    },

    /** siap ditempel ke prompt */
    untukPrompt(pengirim = '') {
      const fakta = this.untuk(pengirim);
      if (!fakta.length) return '';
      return fakta.map((d) => `- ${d.fakta}`).join('\n');
    },

    kosongkan() { data = []; simpan(); return true; },
    jumlah() { return baca().length; },
  };
}

module.exports = { buatMemoriPanjang, MAKS };
