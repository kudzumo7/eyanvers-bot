'use strict';
/* ============================================================================
 * INGAT OTOMATIS — agen menyimpan fakta penting TANPA disuruh.
 *
 * Dua lapis, bisa dipilih:
 *   1. pola (default, gratis): kalimat seperti "namaku Budi", "saya suka kopi",
 *      "jangan lupa saya kerja di X" diubah jadi fakta.
 *   2. model (AGEN_INGAT_MODEL=1): satu panggilan AI tambahan yang memilih fakta
 *      penting. Lebih pintar, tetapi memakai kuota — karena itu tidak default.
 *
 * Yang TIDAK disimpan: pertanyaan biasa, sapaan, perintah ("tolong buatkan…"),
 * dan angka matematika. Batasnya AGEN_INGAT_MAKS (default 3 fakta per pesan).
 *
 * Matikan sepenuhnya: AGEN_INGAT_OTOMATIS=0
 * ========================================================================== */

const AKTIF = (env = process.env) => String(env.AGEN_INGAT_OTOMATIS ?? '1') !== '0';
const PAKAI_MODEL = (env = process.env) => String(env.AGEN_INGAT_MODEL ?? '0') === '1';
const MAKS = (env = process.env) => Math.max(1, Math.min(10, Number(env.AGEN_INGAT_MAKS || 3)));

/* ------------------------------- lapis 1 -------------------------------- */
/** pola: [regex, pembentuk fakta] */
const POLA = [
  /* CATATAN: tiap pola hanya boleh punya SATU grup tangkap (nama), supaya
     pembentuk fakta selalu memakai m[1]. Dulu ada grup dalam "(u|u)" yang
     membuat m[1] berisi "u" sehingga fakta tersimpan sebagai "Nama: u". */
  [/\b(?:namaku|nama\s*saya|nama\s*ku|panggil(?:an)?\s*(?:aku|saya))\s*(?:adalah|itu|:)?\s*([A-Za-z][\w'’-]{1,24})/i,
    (m) => `Nama pengguna: ${m[1]}`],
  [/\b(?:aku|saya)\s+(?:tinggal|domisili|berada)\s+di\s+([^.,!?\n]{3,40})/i,
    (m) => `Tinggal di: ${m[1].trim()}`],
  [/\b(?:aku|saya)\s+(?:kerja|bekerja|kuliah|sekolah)\s+di\s+([^.,!?\n]{3,50})/i,
    (m) => `${/kuliah|sekolah/i.test(m[0]) ? 'Sekolah/kuliah' : 'Bekerja'} di: ${m[1].trim()}`],
  [/\b(?:aku|saya)\s+(?:suka|hobi|gemar|favorit)\s+([^.,!?\n]{3,50})/i,
    (m) => `Suka: ${m[1].trim()}`],
  [/\b(?:aku|saya)\s+(?:tidak\s+suka|benci|alergi)\s+([^.,!?\n]{3,50})/i,
    (m) => `Tidak suka: ${m[1].trim()}`],
  [/\b(?:umur\s*(?:ku|saya)|umurku|usiku)\s*(?:adalah)?\s*(\d{1,2})\s*(?:tahun)?/i,
    (m) => `Umur: ${m[1]} tahun`],
  [/\bingat(?:lah|kan)?\s+(?:ya\s+)?(?:bahwa\s+)?([^.!?\n]{5,120})/i,
    (m) => `Catatan: ${m[1].trim()}`],
  [/\bjangan\s+lupa\s+(?:ya\s+)?(?:bahwa\s+)?([^.!?\n]{5,120})/i,
    (m) => `Penting: ${m[1].trim()}`],
  [/\b(?:aku|saya)\s+(?:sedang|lagi)\s+([^.,!?\n]{4,70})/i,
    (m) => `Sedang: ${m[1].trim()}`],
  [/\b(?:alamat|nomor|wa|whatsapp)\s*(?:ku|saya)\s*(?:adalah|:)?\s*([^.,!?\n]{4,60})/i,
    (m) => `Kontak: ${m[1].trim()}`],
];

/** Kalimat yang jelas bukan fakta tentang pengguna. */
const BUKAN = [
  /^\s*(?:halo|hai|hi|pagi|siang|malam|sore|assalam|permisi|makasih|terima kasih|thanks|ok|oke|sip|mantap|tes|test)\b/i,
  /^\s*(?:tolong|coba|buatkan|carikan|jelaskan|hitung|apa|apakah|berapa|kapan|dimana|siapa|kenapa|mengapa|bagaimana|gimana)\b/i,
];

/**
 * Ambil calon fakta dari satu pesan (tanpa AI).
 * @returns {string[]} fakta (sudah dipotong, maks MAKS)
 */
function dariPola(teks, maks = MAKS()) {
  const pesan = String(teks || '').trim();
  if (pesan.length < 8 || pesan.length > 600) return [];
  if (BUKAN.some((r) => r.test(pesan))) return [];
  if (/^[\d\s+\-*/x×().,=]+$/i.test(pesan)) return [];      /* murni hitungan */
  const hasil = [];
  for (const [pola, bentuk] of POLA) {
    const m = pesan.match(pola);
    if (!m) continue;
    const fakta = bentuk(m).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (fakta.length < 6) continue;
    if (!hasil.includes(fakta)) hasil.push(fakta);
    if (hasil.length >= maks) break;
  }
  return hasil;
}

/* ------------------------------- lapis 2 -------------------------------- */
const PROMPT_MODEL = `Dari pesan pengguna, ambil FAKTA TENTANG PENGGUNA yang layak diingat jangka panjang
(nama, kota, pekerjaan, kesukaan, larangan, kebutuhan tetap). Jangan menyalin pertanyaan,
jangan mengarang. Balas JSON: {"fakta":["..."]} — array kosong bila tidak ada.`;

/**
 * Jalankan lapis model; mengembalikan [] bila gagal (jangan sampai
 * mengingat sesuatu yang salah hanya karena model error).
 */
async function dariModel({ tanya, pesan, maks = MAKS() } = {}) {
  if (typeof tanya !== 'function') return [];
  try {
    const balas = await tanya([
      { role: 'system', content: PROMPT_MODEL },
      { role: 'user', content: String(pesan || '').slice(0, 800) },
    ]);
    if (!balas) return [];
    const teks = String(balas);
    const mulai = teks.indexOf('{');
    const akhir = teks.lastIndexOf('}');
    if (mulai < 0 || akhir <= mulai) return [];
    const j = JSON.parse(teks.slice(mulai, akhir + 1));
    const daftar = Array.isArray(j.fakta) ? j.fakta : [];
    return daftar.map((x) => String(x || '').trim().slice(0, 200)).filter((x) => x.length >= 6).slice(0, maks);
  } catch (_) { return []; }
}

/**
 * Proses satu giliran: pilih fakta lalu simpan ke memori jangka panjang.
 * @returns {Promise<{disimpan: string[], sumber: string}>}
 */
async function periksaGiliran({ pesan, pengirim = '', memori, tanya = null, env = process.env } = {}) {
  if (!AKTIF(env) || !memori) return { disimpan: [], sumber: 'mati' };
  const maks = MAKS(env);
  let fakta = dariPola(pesan, maks);
  let sumber = 'pola';
  if (PAKAI_MODEL(env) && fakta.length < maks) {
    const tambahan = await dariModel({ tanya, pesan, maks: maks - fakta.length });
    if (tambahan.length) { fakta = [...new Set([...fakta, ...tambahan])].slice(0, maks); sumber = 'model'; }
  }
  const disimpan = [];
  for (const f of fakta) {
    const sebelum = memori.jumlah();
    memori.tambah({ fakta: f, tentang: pengirim });
    if (memori.jumlah() > sebelum) disimpan.push(f);       /* dedupe ditangani memori */
  }
  return { disimpan, sumber };
}

module.exports = { periksaGiliran, dariPola, dariModel, AKTIF, PAKAI_MODEL, MAKS, POLA };
