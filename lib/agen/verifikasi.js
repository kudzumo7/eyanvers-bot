'use strict';
/* ============================================================================
 * VERIFIKASI — penjaga "jangan mengaku sudah melakukan sesuatu".
 *
 * KESALAHAN YANG DICEGAH (paling sering dilakukan agen, dan paling merusak)
 *   1. "Sudah kukirim filenya" — padahal tidak ada alat yang dijalankan.
 *      Di WhatsApp, ini membuat orang menunggu berkas yang tidak akan datang.
 *   2. "Harganya Rp 250.000" / "besok 14.00" — angka & tanggal yang tidak
 *      berasal dari alat mana pun, jadi tidak ada sumbernya.
 *   3. Tautan yang tidak sah ("https://", "www.tanpa-titik") — diklik, gagal.
 *   4. Perintah yang tidak ada (".download") — pengguna mengetiknya, bot diam.
 *
 * CARA KERJA
 *   Tidak memblokir jawaban. Menambahkan SATU tanda pendek yang jujur, supaya
 *   klaim tanpa bukti tidak menyamar sebagai fakta. Yang sudah didukung alat
 *   tidak disentuh sama sekali — ini yang membuat penjaga ini tidak berisik.
 * ========================================================================== */
const ALAT = (() => { try { return require('./alat'); } catch (_) { return null; } })();

let statistik = { diperiksa: 0, klaim: 0, angka: 0, tautan: 0, perintah: 0 };
function angka() { return { ...statistik }; }
function nolkan() { statistik = { diperiksa: 0, klaim: 0, angka: 0, tautan: 0, perintah: 0 }; }

/* Kata kerja yang menyatakan SUATU TINDAKAN SUDAH SELESAI. */
const KLAIM_TINDAKAN = /(sudah|telah|udah)\s+(ku|saya\s+)?(kirim|kirimkan|buat|buatkan|simpan|jadwalkan|unduh|unduh|ubah|pasang|hapus|kirim\s+ulang)|(berikut|ini)\s+(sudah\s+)?(kukirim|kusiapkan|kubuat)/i;

/* Angka yang biasanya butuh sumber: uang, tanggal, jam, persen, tahun. */
const ANGKA_BERSumber = /(Rp\s?\d[\d.,]*|\d+\s?%|\b\d{1,2}[.:]\d{2}\s?(WIB|UTC|WITA|WIT)?\b|\b(19|20)\d{2}\b|\bhari\s+(senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b)/i;

/* Ekstensi yang JANGAN dianggap perintah. */
const EKSTENSI = /\.(jpg|jpeg|png|webp|gif|mp4|mov|mp3|ogg|wav|pdf|docx|xlsx|pptx|txt|json|csv|zip|vrm|html|js|ts|py|md)$/i;

/* Nama lama yang dulu dipakai pengguna, DIPETAKAN ke alat yang sekarang ada.
   Selama alat tujuannya benar-benar terdaftar, sebutan lama tidak dianggap
   "perintah tak dikenal" — orang menyebut .stiker, dan bot memang bisa membuat
   stiker. Yang tidak punya padanan (mis. .download) tetap ditandai. */
const ALIAS = {
  stiker: 'buat_stiker', sticker: 'buat_stiker', gambar: 'buat_gambar', video: 'buat_video',
  desain: 'buat_desain', poster: 'buat_desain', pdf: 'buat_pdf', docx: 'buat_docx',
  jadwal: 'jadwalkan', cuaca: 'cuaca', terjemah: 'terjemah', ringkas: 'ringkas_teks',
  wiki: 'wiki', ingat: 'ingat', lupa: 'lupa', cari: 'cari_web', baca: 'baca_halaman',
  transkrip: 'transkrip_suara', musik: 'cari_musik', sholat: 'jadwal_sholat',
};

function perintahTakDikenal(teks) {
  const temuan = [];
  const nama = new Set(Object.keys(ALAT?.ALAT || {}));
  /* perintah khusus pemilik yang memang dikenal walau bukan alat agen */
  const dikenal = new Set(['menu', 'help', 'bantuan', 'fitur', 'kemampuan', 'kunci', 'sandi', 'login', 'unslop', 'hapus']);
  for (const m of String(teks).matchAll(/(?:^|\s)\.([a-z_][a-z0-9_]{2,20})\b/gi)) {
    const k = m[1].toLowerCase();
    if (EKSTENSI.test('.' + k)) continue;
    if (nama.has(k) || dikenal.has(k)) continue;
    if (ALIAS[k] && nama.has(ALIAS[k])) continue;
    temuan.push(k);
  }
  return [...new Set(temuan)];
}

function tautanTakSah(teks) {
  const salah = [];
  for (const m of String(teks).matchAll(/(https?:\/\/(?:[^\s)]*)|\bwww\.[^\s)]+)/gi)) {
    const u = m[1];
    const bersih = u.replace(/[.,;:!?]+$/, '');
    if (/^https?:\/\/$/i.test(bersih)) { salah.push(u); continue; }
    const host = bersih.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0];
    if (!host || !host.includes('.') || /\s/.test(host)) salah.push(u);
  }
  return salah;
}

/**
 * periksaJawaban({ jawaban, alatDipakai, langkah })
 * → { teks, masalah[] }  (jawaban TIDAK pernah diblokir di sini)
 */
function periksaJawaban({ jawaban = '', alatDipakai = [], langkah = 0 } = {}) {
  statistik.diperiksa++;
  const teks = String(jawaban || '');
  if (!teks.trim()) return { teks, masalah: [] };

  const masalah = [];
  const tanda = [];
  /* PENTING: hanya alat yang BENAR-BENAR dijalankan yang dihitung. `langkah`
     adalah jumlah putaran percakapan (model menjawab di putaran pertama = 1),
     bukan bukti ada tindakan — dulu `langkah > 0` membuat semua klaim dianggap
     sah sehingga penjaga ini tidak pernah menandai apa pun. */
  const adaAlat = (Array.isArray(alatDipakai) ? alatDipakai : []).filter(Boolean).length > 0;

  /* 1. klaim tindakan tanpa alat — hanya untuk jawaban pendek (gaya chat),
        supaya penjelasan panjang tidak diberi tanda tanpa alasan. */
  if (!adaAlat && teks.length < 400 && KLAIM_TINDAKAN.test(teks)) {
    masalah.push('klaim-tanpa-alat');
    statistik.klaim++;
    tanda.push('_Catatan: belum ada alat yang kujalankan untuk ini — cek dulu sebelum dianggap beres._');
  }

  /* 2. angka/tanggal tanpa sumber */
  if (!adaAlat && ANGKA_BERSumber.test(teks) && teks.length < 600) {
    masalah.push('angka-tanpa-sumber');
    statistik.angka++;
    /* Dulu: "Angka di atas belum kucek ke sumber resmi." — muncul juga pada
       jawaban yang tidak memuat angka apa pun (hanya tahun masa jabatan), dan
       berbunyi seperti surat peringatan. Sekarang satu kalimat pendek yang
       tidak menyalahkan isi jawaban. */
    tanda.push('_Belum kucek ke sumber resmi._');
  }

  /* 3. perintah yang tidak ada */
  const perintah = perintahTakDikenal(teks);
  if (perintah.length) {
    masalah.push('perintah-tak-dikenal:' + perintah.join(','));
    statistik.perintah++;
    tanda.push('_Perintah `.' + perintah[0] + '` tidak ada — kirim `menu` untuk daftar yang benar._');
  }

  /* 4. tautan tidak sah */
  const tautan = tautanTakSah(teks);
  if (tautan.length) {
    masalah.push('tautan-tak-sah');
    statistik.tautan++;
    tanda.push('_Tautan di atas tidak sah; jangan dijanjikan bisa dibuka._');
  }

  if (!tanda.length) return { teks, masalah };
  /* Satu tanda saja: yang paling penting. Dua tanda sekaligus membuat balasan
     terasa seperti surat peringatan, bukan jawaban. */
  return { teks: teks.trimEnd() + '\n\n' + tanda[0], masalah };
}

module.exports = { periksaJawaban, perintahTakDikenal, tautanTakSah, angka, nolkan, KLAIM_TINDAKAN, ANGKA_BERSumber };
