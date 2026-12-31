'use strict';
/* ============================================================================
 * INTI AGEN — bukan bot perintah lagi.
 *
 * Alur satu pesan:
 *   pesan masuk → susun prompt (alat + memori + waktu) → model memilih ALAT →
 *   alat dijalankan → hasilnya dikembalikan ke model → ulangi sampai model
 *   memberi JAWABAN akhir → (opsional) peninjau memeriksa jawaban → kirim.
 *
 * Model tidak pernah mengarang hasil alat: setiap klaim harus berasal dari
 * pengamatan (output alat) yang benar-benar dijalankan.
 *
 * Protokol jawaban model (JSON satu objek):
 *   {"pikir":"...","alat":"cari_web","argumen":{"kueri":"..."}}   → bertindak
 *   {"pikir":"...","jawaban":"..."}                                → selesai
 * Teks biasa tanpa JSON juga diterima sebagai jawaban akhir (model kecil sering
 * lupa format) — lebih baik menjawab daripada gagal total.
 * ========================================================================== */
const path = require('path');

const ALAT_LIB = require('./alat');

/* pencatat pemakaian bersama (grafik kuota di panel /agent) */
let _pemakaian = null;
let _pemakaianDi = null;

/**
 * pemakaian()        → pencatat (dibuat sekali, mengikuti AGEN_PAKAI_PATH)
 * pemakaian(recorder)→ pasang pencatat lain (dipakai uji)
 */
function pemakaian(ganti) {
  if (ganti) { _pemakaian = ganti; _pemakaianDi = process.env.AGEN_PAKAI_PATH || null; return _pemakaian; }
  const di = process.env.AGEN_PAKAI_PATH || null;
  if (!_pemakaian || di !== _pemakaianDi) {
    try { _pemakaian = require('./pemakaian').buatPemakaian(); } catch (_) { _pemakaian = { catat() {}, ringkas() { return { total: 0, penyedia: [] }; } }; }
    _pemakaianDi = di;
  }
  return _pemakaian;
}

const MAKS_LANGKAH_DEFAULT = 8;
const MAKS_TOKENS = 1200;

const PROTOKOL = `Kamu EYANVERS — AGEN, bukan bot perintah.

Cara kerja kamu:
1. Pahami permintaan. Kalau butuh data nyata (berita, harga, jadwal, isi halaman), PAKAI ALAT.
2. Jangan mengarang angka, tanggal, kutipan, atau hasil alat. Kalau alat gagal, katakan gagal.
3. Kalau tugasnya berlapis, kerjakan bertahap: satu alat per balasan, lihat hasilnya, baru lanjut.
4. Kalau sudah cukup, beri jawaban akhir yang langsung berguna (bahasa Indonesia, ringkas, tanpa basa-basi).
5. Bila memakai hasil pencarian, sebutkan sumbernya (nama situs/URL) di akhir.

FORMAT BALASAN — WAJIB satu objek JSON, tanpa penjelasan di luar JSON:
  Untuk bertindak : {"pikir": "alasan singkat", "alat": "nama_alat", "argumen": { ... }}
  Untuk menjawab  : {"pikir": "alasan singkat", "jawaban": "isi jawaban untuk pengguna"}`;

/* ------------------------------ prompt ---------------------------------- */
function susunPrompt({ pengirim = '', fakta = '', persona = '', sisaLangkah = MAKS_LANGKAH_DEFAULT } = {}) {
  const alat = ALAT_LIB.daftarAlatUntukPrompt();
  let waktu = '';
  try {
    waktu = new Date().toLocaleString('id-ID', { timeZone: process.env.TZ || 'Asia/Jakarta' });
  } catch (_) { waktu = new Date().toISOString(); }
  const bagian = [PROTOKOL, '', 'ALAT YANG TERSEDIA:', alat, '', `WAKTU SEKARANG: ${waktu}`];
  if (persona) bagian.push(`GAYA: ${persona}`);
  if (pengirim) bagian.push(`PENGIRIM: ${pengirim}`);
  if (fakta) bagian.push('', 'YANG KAMU INGAT TENTANG PENGGUNA INI:', fakta);
  bagian.push('', `Sisa langkah alat untuk pesan ini: ${sisaLangkah}.`);
  return bagian.join('\n');
}

/* --------------------------- urai balasan ------------------------------- */
/** Ambil objek JSON pertama dari teks (tahan code-fence, teks pembuka, kutip). */
function uraiAksi(teks) {
  const mentah = String(teks == null ? '' : teks).trim();
  if (!mentah) return { jenis: 'kosong' };
  const bersih = mentah.replace(/```(?:json)?/gi, '').trim();

  const coba = (s) => { try { const o = JSON.parse(s); return (o && typeof o === 'object') ? o : null; } catch (_) { return null; } };

  let obj = coba(bersih);
  if (!obj) {
    /* cari blok {...} seimbang pertama */
    for (let i = 0; i < bersih.length; i++) {
      if (bersih[i] !== '{') continue;
      let dalam = 0;
      for (let j = i; j < bersih.length; j++) {
        if (bersih[j] === '{') dalam++;
        else if (bersih[j] === '}') {
          dalam--;
          if (dalam === 0) {
            const coba2 = coba(bersih.slice(i, j + 1));
            if (coba2) { obj = coba2; break; }
          }
        }
      }
      if (obj) break;
    }
  }
  if (!obj) return { jenis: 'teks', jawaban: bersih };

  if (typeof obj.alat === 'string' && obj.alat.trim()) {
    const argumen = obj.argumen && typeof obj.argumen === 'object' ? obj.argumen : {};
    return { jenis: 'alat', alat: obj.alat.trim(), argumen, pikir: String(obj.pikir || '') };
  }
  if (typeof obj.jawaban === 'string') return { jenis: 'jawaban', jawaban: obj.jawaban.trim(), pikir: String(obj.pikir || '') };
  if (typeof obj.perbaiki === 'string') return { jenis: 'perbaiki', perbaiki: obj.perbaiki.trim() };
  if (obj.ok === true) return { jenis: 'ok' };
  /* JSON tanpa kunci yang dikenal → anggap teks biasa */
  const teks2 = bersih.replace(/^\s*\{|\}\s*$/g, '').trim();
  return { jenis: 'teks', jawaban: teks2 || bersih };
}

/* ---------------------------- pemanggilan AI ---------------------------- */
function denganBatas(p, ms) {
  return Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
}

/**
 * Tanya satu model (bukan kolektif) supaya protokol alat tidak tercampur.
 * Mencoba penyedia siap satu per satu sampai ada yang menjawab.
 */
async function tanyaSatu({ aiLib, kolektif, messages, maksTokens = MAKS_TOKENS, batasMs = 25000, urut } = {}) {
  let siap = [];
  try { siap = urut || kolektif.daftarTersedia(aiLib.penyedia); } catch (_) { siap = []; }
  for (const nama of siap.slice(0, 4)) {
    const fn = aiLib.penyedia?.[nama];
    if (typeof fn !== 'function') continue;
    const t0 = Date.now();
    try {
      const t = await denganBatas(Promise.resolve(fn(messages, maksTokens)), batasMs);
      const ms = Date.now() - t0;
      if (t && String(t).trim()) {
        pemakaian().catat(nama, { ok: true, ms });
        return String(t).trim();
      }
      pemakaian().catat(nama, { ok: false, ms, galat: 'jawaban kosong / lewat batas waktu' });
    } catch (e) {
      /* lanjut penyedia berikutnya */
      pemakaian().catat(nama, { ok: false, ms: Date.now() - t0, galat: String((e && e.message) || e) });
    }
  }
  return null;
}

/* ------------------------------- inti ----------------------------------- */
/**
 * tangani({ pesan, chat, pengirim, kirim, aiLib, kolektif, ingatan, ingatanPanjang,
 *           jadwal, persona, maksLangkah, tanya, tinjau })
 * kirim = { teks(teks), berkas(jalur, {keterangan}), gambar? }
 * tanya  = fungsi suntikan untuk uji: async (messages) => string
 */
async function tangani({
  pesan, chat = '', pengirim = '', kirim = {}, aiLib = null, kolektif = null,
  ingatan = null, ingatanPanjang = null, jadwal = null, persona = '',
  maksLangkah = Number(process.env.AGEN_MAKS_LANGKAH || MAKS_LANGKAH_DEFAULT),
  tanya = null, tinjau = process.env.AGEN_TINJAU !== '0',
} = {}) {
  const teks0 = String(pesan || '').trim();
  if (!teks0) return { jawaban: '', langkah: 0, alatDipakai: [], kosong: true };
  if (!tanya && !(aiLib && kolektif)) return { jawaban: '⚠️ Mesin AI belum siap (tidak ada penyedia).', langkah: 0, alatDipakai: [], gagal: true };

  const fakta = ingatanPanjang?.untukPrompt?.(pengirim) || '';
  const konteksAlat = { chat, pengirim, kirim, ingatanPanjang, jadwal, aiLib };
  const tanyaAktual = tanya || ((messages) => tanyaSatu({ aiLib, kolektif, messages, batasMs: 25000 }));

  const riwayat = (() => {
    try {
      const r = ingatan?.sebagaiPesan?.(chat);
      return Array.isArray(r) ? r.slice(-6) : [];
    } catch (_) { return []; }
  })();

  const messages = [
    { role: 'system', content: susunPrompt({ pengirim, fakta, persona, sisaLangkah: maksLangkah }) },
    ...riwayat,
    { role: 'user', content: teks0 },
  ];

  const dipakai = [];
  let terakhir = '';
  let jawaban = '';
  let langkah = 0;

  while (langkah < Math.max(1, maksLangkah)) {
    langkah += 1;
    const balas = await tanyaAktual(messages);
    if (!balas) break;
    terakhir = balas;
    const aksi = uraiAksi(balas);

    if (aksi.jenis === 'jawaban') { jawaban = aksi.jawaban; break; }
    if (aksi.jenis === 'teks') { jawaban = aksi.jawaban; break; }

    if (aksi.jenis === 'alat') {
      messages.push({ role: 'assistant', content: balas });
      const r = await ALAT_LIB.pakai(aksi.alat, aksi.argumen, konteksAlat);
      dipakai.push(aksi.alat);
      messages.push({
        role: 'user',
        content: `[HASIL ALAT ${aksi.alat}]\n${r.hasil}\n\n(langkah ${langkah}/${maksLangkah})`,
      });
      continue;
    }
    /* kosong / tidak jelas → hentikan, pakai teks terakhir bila ada isinya */
    jawaban = aksi.jenis === 'perbaiki' ? '' : '';
    break;
  }

  if (!jawaban) {
    /* tidak ada jawaban final: rangkum apa yang sudah dikerjakan, jangan mengarang */
    const sisa = messages.filter((x) => x.role === 'user' && x.content.startsWith('[HASIL ALAT')).slice(-3)
      .map((x) => x.content.split('\n').slice(1, 4).join(' ')).join('\n');
    jawaban = dipakai.length
      ? `Saya sudah menjalankan ${dipakai.join(', ')} tapi belum sampai jawaban akhir${sisa ? `.\n\nYang didapat:\n${sisa.slice(0, 600)}` : '.'}`
      : (String(terakhir || '').trim().slice(0, 800) || '⚠️ Model tidak memberikan jawaban. Coba lagi atau periksa kunci AI di panel.');
  }

  /* ------------------------- peninjau (reviewer) ------------------------- */
  if (tinjau && dipakai.length && !(process.env.AGEN_TINJAU === '0')) {
    try {
      const periksa = await tanyaAktual([
        { role: 'system', content: 'Kamu peninjau. Periksa jawaban agen terhadap hasil alat yang benar-benar dijalankan. Jangan menambah fakta baru. Balas JSON: {"ok":true} bila sudah sesuai, atau {"perbaiki":"apa yang salah dan apa yang harus diubah"}.' },
        ...messages.slice(1),
        { role: 'user', content: `JAWABAN AGEN YANG HARUS DIPERIKSA:\n${jawaban}` },
      ]);
      const cek = uraiAksi(periksa);
      if (cek.jenis === 'perbaiki' && cek.perbaiki) {
        const ulang = await tanyaAktual([
          ...messages,
          { role: 'assistant', content: jawaban },
          { role: 'user', content: `PERBAIKI jawabanmu sesuai catatan peninjau: ${cek.perbaiki}\nBalas dengan {"jawaban":"..."} saja.` },
        ]);
        const hasilUlang = uraiAksi(ulang);
        if (hasilUlang.jenis === 'jawaban' && hasilUlang.jawaban) jawaban = hasilUlang.jawaban;
        else if (hasilUlang.jenis === 'teks' && hasilUlang.jawaban) jawaban = hasilUlang.jawaban;
      }
    } catch (_) { /* peninjau opsional, jangan menggagalkan jawaban */ }
  }

  /* ------------------------------ kirim -------------------------------- */
  if (typeof kirim.teks === 'function' && jawaban) {
    try { await kirim.teks(jawaban); } catch (_) {}
  }
  /* ------------------- ingat otomatis (fakta pengguna) ------------------ */
  let faktaBaru = [];
  try {
    const { periksaGiliran } = require('./ingat-otomatis');
    const hasilIngat = await periksaGiliran({
      pesan: teks0, pengirim, memori: ingatanPanjang,
      tanya: ingatanPanjang && (process.env.AGEN_INGAT_MODEL === '1') ? tanyaAktual : null,
    });
    faktaBaru = hasilIngat.disimpan || [];
    if (faktaBaru.length) {
      ALAT_LIB.catatLog({ chat, alat: 'ingat-otomatis', argumen: faktaBaru.join(' | '), ok: true, catatan: hasilIngat.sumber });
    }
  } catch (_) { /* mengingat tidak boleh menggagalkan jawaban */ }

  /* --------------------------- simpan giliran --------------------------- */
  try {
    ingatan?.tambah?.(chat, { tanya: teks0, jawab: jawaban });
  } catch (_) {}

  return { jawaban, langkah, alatDipakai: dipakai, terakhir, faktaBaru };
}

/** Apakah pesan ini harus ditangani agen (mode agent-saja)? */
function harusAgen(m, cfg = {}, env = process.env) {
  if (String(env.AGEN_SAJA ?? '1') === '0') return false;      /* kembali ke alur lama */
  if (!m || m.fromMe) return false;
  const teks = String((m && m.text) || '').trim();
  if (!teks) return false;
  if (cfg && cfg.agent && cfg.agent.aktif === false) return false;
  return true;
}

module.exports = { tangani, harusAgen, susunPrompt, uraiAksi, tanyaSatu, pemakaian, PROTOKOL, MAKS_LANGKAH_DEFAULT };
