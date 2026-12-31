'use strict';
/* ============================================================================
 * ANTI-SLOP / UNSLOP — penjaga bahasa sebelum jawaban dikirim.
 *
 * MASALAH YANG DISELESAIKAN
 *   Model bahasa (dan model gratis yang dipakai bot ini) punya kebiasaan buruk
 *   yang berulang dan bisa diprediksi:
 *     • pembuka kosong: "Tentu! Berikut adalah…", "Sebagai AI, saya…"
 *     • penutup kosong: "Semoga membantu! Jangan ragu bertanya."
 *     • pujian palsu: "Pertanyaan yang bagus!"
 *     • klise: "Di era digital yang semakin berkembang…"
 *     • basa-basi: "Perlu diingat bahwa…", "Pada dasarnya…"
 *     • emoji bertumpuk, tanda seru berulang, em-dash bertebaran
 *   Semua itu menambah panjang tanpa menambah isi. Di WhatsApp, jawaban seperti
 *   itu terasa seperti mesin — dan justru menyembunyikan jawaban sebenarnya.
 *
 * APA YANG DILAKUKAN (deterministik, tanpa model tambahan)
 *   1. deteksi()  → daftar nama pelanggaran (untuk uji & log)
 *   2. bersihkan()→ teks yang sama isinya, tanpa sampahnya
 *   3. periksa()  → pembersihan + penjaga keras:
 *        - "[object Object]", "undefined", "NaN"  → jawaban rusak, jangan kirim
 *        - KUNCI API yang tidak sengaja ikut tercetak → disamarkan
 *        - teks kepanjangan → dipotong dengan penanda, bukan dipotong diam-diam
 *        - teks kosong → tidak dikirim sama sekali (gelembung hampa)
 *
 * KENAPA TIDAK MEMAKAI MODEL UNTUK MERAPIKAN
 *   "Unslop" dengan model lain bisa MENAMBAH halusinasi dan mengganti arti.
 *   Aturan di bawah hanya membuang pola yang pasti sampah, dan isi kalimat
 *   tidak pernah ditulis ulang. Yang tidak bisa dipastikan → dibiarkan.
 * ========================================================================== */

let statistik = { diperiksa: 0, dibersihkan: 0, diblokir: 0, disamarkan: 0, dipotong: 0 };
function catat(kunci) { if (statistik[kunci] !== undefined) statistik[kunci]++; }
function angka() { return { ...statistik }; }
function nolkan() { statistik = { diperiksa: 0, dibersihkan: 0, diblokir: 0, disamarkan: 0, dipotong: 0 }; }

/* ---------- pola sampah ----------
 * Setiap pola punya `awal`/`akhir` (hanya di ujung teks) atau bebas. */
const POLA = [
  { nama: 'pembuka-kosong', awal: true, re: /^\s*(tentu( saja)?|baik(,|!|\.)?|siap(,|!|\.)?|oke(,|!|\.)?|tentu,?\s*(ini|berikut))\s*[!.,:-]*\s*/i },
  { nama: 'mengaku-ai', awal: true, re: /^\s*(sebagai (sebuah )?(ai|asisten|model bahasa|kecerdasan buatan)[^.,!?]*[.,!?]\s*)/i },
  /* "Berikut adalah …:" DAN "Berikut adalah …" (tanpa titik dua) — dua-duanya
     pembuka kosong; yang tersisa setelah dibuang tetap kalimat aslinya. */
  { nama: 'pembuka-berikut', awal: true, re: /^\s*berikut\s+(adalah|ini|merupakan)\s+(?=[^:\n]{0,60}[:\n])?\s*/i },
  { nama: 'label-jawaban', awal: true, re: /^\s*(jawabannya|jawaban|hasilnya|intinya|kesimpulannya)\s*:\s*/i },
  { nama: 'janji-membantu', awal: true, re: /^\s*(saya (akan )?(membantu|bantu|jelaskan)[^.\n]*[.:]\s*)/i },
  { nama: 'pujian-palsu', re: /\s*(pertanyaan yang (bagus|baik|menarik)|pertanyaan (anda )?sangat (bagus|menarik))[^.\n]*[.!]\s*/gi },
  { nama: 'penutup-kosong', re: /\s*(semoga (membantu|bermanfaat|ini membantu)[^.\n]*[.!]?|jangan (ragu|sungkan) (untuk )?[^.\n]*[.!]?|(jika|kalau) ada (pertanyaan|hal) lain[^.\n]*[.!]?|feel free to[^.\n]*[.!]?|ada yang bisa saya bantu( lagi)?\?)\s*/gi },
  { nama: 'klise-era', re: /\s*(di era (digital|modern|globalisasi)[^.\n]*[.,]|dalam dunia yang (semakin )?[^.\n]*[.,]|seiring (dengan )?perkembangan (teknologi|zaman)[^.\n]*[.,])\s*/gi },
  { nama: 'basa-basi', re: /\s*(perlu diingat bahwa|pada dasarnya|dapat dikatakan bahwa|tidak dapat dipungkiri( bahwa)?|sudah menjadi rahasia umum)\s*/gi },
  { nama: 'emoji-berlebih', re: /([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]\u{FE0F}?\s*){3,}/gu },
  { nama: 'seru-berulang', re: /[!?]{2,}/g },
  { nama: 'titik-berulang', re: /\.{4,}/g },
];

/* Kunci yang TIDAK BOLEH tercetak di chat. Disamarkan, bukan dihapus seluruh
 * kalimatnya — supaya pemilik tetap tahu ada kebocoran. */
const POLA_KUNCI = [
  { nama: 'gemini', re: /AQ\.[A-Za-z0-9_\-]{20,}/g },
  { nama: 'google', re: /AIza[0-9A-Za-z_\-]{20,}/g },
  { nama: 'openai', re: /sk-[A-Za-z0-9_\-]{20,}/g },
  { nama: 'github', re: /github_pat_[A-Za-z0-9_]{20,}/g },
  { nama: 'nvidia', re: /nvapi-[A-Za-z0-9_\-]{20,}/g },
  { nama: 'groq', re: /gsk_[A-Za-z0-9]{20,}/g },
];

const RUSAK = [
  { nama: 'objek-tercetak', re: /\[object (Object|Promise|Array)\]/ },
  /* Token alat yang bocor ke jawaban. Kasus nyata: sebuah model membalas
     `<|tool_call:start|>name="cari_web" … <|tool_call:end|>` dan teks mentah
     itu terkirim apa adanya ke WhatsApp. Token seperti ini tidak boleh pernah
     sampai ke pengguna, apa pun yang terjadi di jalur penguraian. */
  { nama: 'token-alat', re: /<\|tool_(?:call|arg)[^|]*\|>|<\/?tool_call>|<\|python_tag\|>|<\|function_call\|>/i },
  { nama: 'undefined', re: /\bundefined\b/ },
  { nama: 'nan', re: /\bNaN\b/ },
];

function samarkan(teks) {
  let hasil = String(teks);
  let ada = false;
  for (const p of POLA_KUNCI) {
    hasil = hasil.replace(p.re, (m) => { ada = true; return m.slice(0, 4) + '…(' + m.length + ' karakter disamarkan)'; });
  }
  if (ada) catat('disamarkan');
  return { teks: hasil, ada };
}

/* ---------- 1. deteksi ---------- */
function deteksi(teks) {
  let t = String(teks || '');
  const temuan = [];
  /* Pembuka berlapis ("Tentu! Berikut adalah …") hanya bisa dikenali kalau
     diperiksa berurutan: pola kedua baru kelihatan setelah yang pertama
     dibuang. Karena itu deteksi memakai salinan kerja, bukan teks aslinya. */
  for (let ronde = 0; ronde < 3; ronde++) {
    let berubah = false;
    for (const p of POLA.filter((x) => x.awal)) {
      const baru = t.replace(p.re, '');
      if (baru !== t) {
        if (!temuan.includes(p.nama)) temuan.push(p.nama);
        t = baru; berubah = true;
      }
    }
    if (!berubah) break;
  }
  for (const p of POLA) {
    if (p.awal) continue;
    const re = new RegExp(p.re.source, p.re.flags.includes('g') ? p.re.flags : p.re.flags + 'g');
    if (p.nama === 'emoji-berlebih') { if (re.test(t)) temuan.push(p.nama); continue; }
    re.lastIndex = 0;
    if (re.test(t)) temuan.push(p.nama);
  }
  /* em-dash: satu-dua masih wajar, lebih dari itu sudah jadi gaya mesin */
  const asal = String(teks || '');
  const em = (asal.match(/—/g) || []).length;
  if (em > 2) temuan.push('em-dash-berlebih');
  for (const r of RUSAK) if (r.re.test(asal)) temuan.push('rusak:' + r.nama);
  for (const k of POLA_KUNCI) { k.re.lastIndex = 0; if (k.re.test(asal)) temuan.push('bocor-kunci:' + k.nama); }
  return temuan;
}

/* ---------- 2. bersihkan ---------- */
function bersihkan(teks) {
  let t = String(teks || '');
  if (!t.trim()) return t;

  /* pembuka: hanya di awal teks dan hanya satu lapis */
  for (let i = 0; i < 3; i++) {
    let berubah = false;
    for (const p of POLA.filter((x) => x.awal)) {
      const baru = t.replace(p.re, '');
      if (baru !== t) { t = baru; berubah = true; }
    }
    if (!berubah) break;
  }

  /* sisanya bebas posisi */
  for (const p of POLA.filter((x) => !x.awal)) {
    const re = new RegExp(p.re.source, p.re.flags);
    if (p.nama === 'emoji-berlebih') t = t.replace(re, (m) => (m.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u) || [''])[0]);
    else if (p.nama === 'seru-berulang') t = t.replace(re, '!');
    else if (p.nama === 'titik-berulang') t = t.replace(re, '…');
    else t = t.replace(re, (m) => (/^\s/.test(m) ? ' ' : ''));
  }

  /* em-dash berlebih → koma; dua pertama dibiarkan (dipakai manusia juga) */
  let sisa = 2;
  t = t.replace(/—/g, (m) => (sisa-- > 0 ? m : ','));

  /* rapikan spasi & baris kosong beruntun, tanpa mengubah isi */
  t = t.replace(/[ \t]{2,}/g, ' ')
    /* spasi sebelum tanda baca dibuang HANYA kalau tanda itu memang penutup
       kalimat. Tanpa syarat ini, prefiks perintah seperti ".stiker" berubah
       jadi menempel ke kata sebelumnya ("dengan.stiker") — merusak perintah. */
    .replace(/\s+([.,;:!?])(?=\s|$)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n').map((b) => b.replace(/\s+$/, '')).join('\n')
    .trim();

  if (t !== String(teks || '').trim()) catat('dibersihkan');
  return t;
}

/* ---------- 3. periksa sebelum kirim ---------- */
const MAKS_PANJANG = Number(process.env.AGEN_MAKS_JAWABAN || 4000);

function periksa(teks, { maksPanjang = MAKS_PANJANG } = {}) {
  catat('diperiksa');
  const asli = String(teks || '');
  const masalah = [];
  const tanpaSampah = bersihkan(asli);
  const { teks: tanpaKunci } = samarkan(tanpaSampah);

  let hasil = tanpaKunci;
  /* JAWABAN RUSAK = JANGAN DIKIRIM. Dulu temuan ini hanya dicatat di `masalah`
     tanpa mengubah ok, sehingga "[object Object]" tetap lolos ke chat. */
  const rusak = deteksi(asli).filter((m) => m.startsWith('rusak:'));
  if (rusak.length) {
    catat('diblokir');
    return { ok: false, teks: '', masalah: [...rusak], asli: asli.length, akhir: 0 };
  }
  if (!hasil.trim()) { catat('diblokir'); return { ok: false, teks: '', masalah: [...masalah, 'kosong'], asli: asli.length, akhir: 0 }; }

  if (hasil.length > maksPanjang) {
    hasil = hasil.slice(0, maksPanjang).replace(/\s+\S*$/, '') + '\n\n_[dipotong, terlalu panjang]_';
    masalah.push('kepanjangan');
    catat('dipotong');
  }
  for (const m of deteksi(asli)) if (!masalah.includes(m)) masalah.push(m);

  return { ok: true, teks: hasil, masalah, asli: asli.length, akhir: hasil.length };
}

/* Label/status UI: 1–4 kata, tanpa basa-basi. */
function label(teks, maksKata = 4) {
  const kata = String(teks || '').replace(/[.!?]+$/, '').trim().split(/\s+/).filter(Boolean);
  const pendek = kata.slice(0, maksKata).join(' ');
  return pendek.replace(/^[a-z]/, (c) => c.toUpperCase());
}

/* ---------- baris aturan untuk prompt agen ---------- */
const ATURAN_PROMPT = [
  'TULIS SEPERTI MANUSIA YANG TERBURU-BURU, BUKAN SEperti brosur:',
  '- Jawab langsung. Tanpa "Tentu!", "Baik,", "Sebagai AI", "Berikut adalah".',
  '- Tanpa penutup kosong: "Semoga membantu", "Jangan ragu bertanya".',
  '- Tanpa pujian ke pertanyaan, tanpa klise "di era digital".',
  '- Tanpa "perlu diingat bahwa", "pada dasarnya".',
  '- Maksimal satu emoji, dan hanya kalau menambah arti.',
  '- Sebut angka, nama, langkah. Kalau tidak tahu, bilang tidak tahu.',
].join('\n');

module.exports = { POLA, deteksi, bersihkan, periksa, label, samarkan, angka, nolkan, ATURAN_PROMPT };
