'use strict';
/* ============================================================================
 * lib/agen/kesegaran.js — mendeteksi pertanyaan yang JAWABANNYA BISA BASI.
 *
 * Kenapa perlu: hafalan model berhenti di satu titik waktu, dan untuk hal yang
 * berubah (pejabat yang menjabat, berita, harga, jadwal, skor) hafalan itu
 * menjawab dengan yakin tetapi salah. Kasus nyata yang dilaporkan pemilik bot:
 * ditanya "siapa wakil presiden sekarang", agen menjawab Gibran — padahal Gibran
 * mengundurkan diri dan Andi Amran Sulaiman sudah dilantik sebagai Wapres ke-15.
 * Agen menjawab TANPA menjalankan alat apa pun (`alatDipakai: []`).
 *
 * Modul ini hanya MENILAI pertanyaan (tanpa jaringan, tanpa efek samping):
 *   periksa(teks) → { perlu, kueri, alasan }
 * Pemanggil (lib/agen/inti.js) yang menjalankan pencarian lebih dulu sehingga
 * model sudah memegang data segar pada putaran pertama — bukan menebak dulu
 * lalu diberi catatan "belum kucek".
 * ========================================================================== */

/* Kata/frasa yang menandakan "butuh keadaan sekarang". */
const PENANDA = new RegExp([
  'sekarang', 'saat ini', 'sementara ini', 'terbaru', 'terkini', 'paling baru',
  'hari ini', 'tahun ini', 'bulan ini', 'minggu ini', 'kemarin', 'baru saja',
  'kabar', 'berita', 'kabar terbaru', 'update', 'perkembangan',
  'menjabat', 'menjabat sekarang', 'masih menjabat', 'diganti', 'menggantikan',
  'presiden', 'wakil presiden', 'wapres', 'menteri', 'gubernur', 'bupati',
  'ketua umum', 'panglima', 'kapolri', 'jaksa agung',
  'kurs', 'harga', 'tarif', 'biaya', 'ongkos', 'gaji',
  'jadwal', 'skor', 'klasemen', 'hasil pertandingan', 'juara',
  'terpilih', 'dilantik', 'dimakzulkan', 'pemilu', 'pilpres', 'pilkada',
  'versi terbaru', 'rilis', 'diumumkan',
].join('|'), 'i');

/* Pertanyaan yang jelas tidak butuh keadaan terkini: tugas bikin/karya & hitung. */
const BUKAN_SEGAR = /^(tolong\s+)?(buatkan|buat|tulis|tuliskan|karang|susun|ringkas|terjemahkan|ubah|hitung|carikan nama|beri contoh|jelaskan cara)\b/i;

/* Buang pembuka obrolan supaya kueri pencarian tidak berisi "halo kak". */
const PEMBUKA = /^(halo+|hai+|hi|pagi|siang|sore|malam|kak|bang|mas|mbak|bro|sis|min|bot|eyanvers|eyan)\b[\s,.:!-]*/i;

function bersihkan(teks) {
  let t = String(teks || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i += 1) {
    const baru = t.replace(PEMBUKA, '');
    if (baru === t) break;
    t = baru;
  }
  return t.trim();
}

/**
 * @param {string} teks pertanyaan pengguna apa adanya
 * @param {number} [tahunSekarang] untuk uji yang butuh waktu tetap
 * @returns {{perlu:boolean, kueri:string, alasan:string}}
 */
function periksa(teks, tahunSekarang) {
  const asli = String(teks || '').trim();
  if (asli.length < 3) return { perlu: false, kueri: '', alasan: 'terlalu pendek' };
  const inti = bersihkan(asli);
  if (!inti) return { perlu: false, kueri: '', alasan: 'kosong setelah dibersihkan' };
  if (BUKAN_SEGAR.test(inti)) return { perlu: false, kueri: '', alasan: 'tugas karya/hitung' };

  const kena = inti.match(PENANDA);
  const tahun = Number.isFinite(tahunSekarang) ? tahunSekarang : new Date().getFullYear();
  const sebutTahunIni = new RegExp('\\b' + tahun + '\\b').test(inti);
  if (!kena && !sebutTahunIni) return { perlu: false, kueri: '', alasan: 'tidak menyinggung keadaan terkini' };

  /* Kueri = pertanyaan yang sudah dibersihkan, dipotong 14 kata pertama. */
  const kueri = inti.replace(/[?!.]+$/g, '').split(' ').slice(0, 14).join(' ').trim();
  return {
    perlu: kueri.length >= 4,
    kueri,
    alasan: kena ? `menyinggung "${kena[0]}"` : `menyebut tahun ${tahun}`,
  };
}

module.exports = { periksa, bersihkan, PENANDA, BUKAN_SEGAR };
