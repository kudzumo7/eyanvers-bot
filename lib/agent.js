'use strict';
/* ============================================================================
 * AGENT — bot berubah dari "harus pakai prefix" menjadi ngobrol biasa
 *
 * Mode agent berlaku di JAPRI; di grup hanya kalau bot di-tag / dibalas
 * (AGENT_GRUP=1 memaksa jawab semua):
 *
 *   1. Pesan yang kata pertamanya PERSIS nama perintah tetap menjalankan
 *      perintah itu — tanpa titik. Contoh: "menu", "stiker halo", "ping".
 *      (Prefix lama tetap jalan seperti biasa, tidak dihapus.)
 *   2. Pesan bebas (bukan perintah) dikirim ke beberapa AI sekaligus
 *      (lib/kolektif.js), lalu digabung jadi satu jawaban.
 *   3. AI boleh meminta menjalankan perintah: kalau jawabannya memuat baris
 *      `JALANKAN: <nama> <argumen>`, perintah itu yang dijalankan (bukan
 *      dikirim sebagai teks). Baris itu tidak pernah terlihat pengguna.
 *
 * Semua ketergantungan (AI, kolektif, registry) bisa diganti saat uji, jadi
 * perilakunya dapat dibuktikan tanpa internet dan tanpa WhatsApp.
 * ========================================================================== */

const PESAN_GAGAL = (prefix) =>
  `Aku belum bisa menjawab itu sekarang (semua model sedang tidak tersedia).\n\n` +
  `Coba *${prefix}menu* — di situ ada semua fitur yang bisa kupakai.`;

/* kata pertama = nama perintah? (tanpa prefix) */
function deteksiPerintah(teks, registry, prefix = '.') {
  const bersih = String(teks || '').trim();
  if (!bersih) return null;
  const bagian = bersih.split(/\s+/);
  const pertama = bagian[0].toLowerCase().replace(new RegExp(`^[${prefix.replace(/[\\\]]/g, '\\$&')}.!#/]+`), '');
  if (!pertama) return null;
  let cmd = null;
  try { cmd = registry.get(pertama); } catch (_) { cmd = null; }
  if (!cmd) return null;
  /* jangan bajak pesan yang jelas kalimat panjang dengan kata pertama kebetulan
     sama dengan nama perintah (mis. "menu hari ini apa ya kak, sekalian ...") */
  if (bagian.length > 6 && !/^[.\/!#]/.test(bersih)) return null;
  return { nama: cmd.name, args: bagian.slice(1), arg: bagian.slice(1).join(' ') };
}

const SISTEM = (daftarPerintah) => `Kamu EYANVERS, asisten WhatsApp yang ramah dan langsung ke inti.
Aturan:
- Bahasa Indonesia santai, maksimal 6 baris, tanpa basa-basi panjang.
- Kalau pengguna minta salah satu fitur bot, balas dengan SATU baris terakhir:
  JALANKAN: <nama perintah> <argumen opsional>
  Contoh: JALANKAN: stiker  (atau JALANKAN: menu game)
- Jangan mengarang nama perintah. Pilih hanya dari daftar ini:
${daftarPerintah}
- Kalau pertanyaannya pengetahuan umum, jawab langsung tanpa JALANKAN.`;

/* mengambil baris perintah dari jawaban AI, lalu membuangnya dari teks */
function ambilAksi(teks, registry) {
  const hasil = { teks: String(teks || ''), aksi: null };
  const m = /\n?^\s*JALANKAN:\s*([a-zA-Z0-9_-]+)\s*(.*)$/m.exec(hasil.teks);
  if (!m) return hasil;
  let cmd = null;
  try { cmd = registry.get(String(m[1]).toLowerCase()); } catch (_) { cmd = null; }
  if (cmd) {
    hasil.aksi = { nama: cmd.name, arg: (m[2] || '').trim() };
  }
  hasil.teks = hasil.teks.replace(m[0], '').trim();
  return hasil;
}

/* ringkasan nama perintah untuk prompt (dibatasi supaya prompt tetap kecil) */
function ringkasPerintah(registry, maks = 60) {
  try {
    const nama = [...new Set([...registry.values()].map((c) => c.name))].sort();
    return nama.slice(0, maks).join(', ');
  } catch (_) { return ''; }
}

/**
 * Tangani satu pesan dalam mode agent.
 * @returns {Promise<{ditangani:boolean, sebab:string, balasan?:string}>}
 */
async function tangani({ m, registry, cfg, kolektif, aiLib, kirim, ingatan }) {
  const prefix = (cfg.prefix && cfg.prefix[0]) || '.';
  const teks = String(m.text || '').trim();
  if (!teks) return { ditangani: false, sebab: 'tanpa teks' };

  /* 1. perintah tanpa prefix */
  const det = deteksiPerintah(teks, registry, prefix);
  if (det) {
    m.command = det.nama;
    m.args = det.args;
    m.arg = det.arg;
    m.prefix = prefix;
    return { ditangani: false, sebab: 'perintah tanpa prefix' };
  }

  /* 2. ngobrol biasa → tanya kolektif AI */
  const pesan = async (isi) => {
    if (typeof kirim === 'function') return kirim(isi);
    if (typeof m.reply === 'function') return m.reply(isi);
    return null;
  };

  /* daftar penyedia: bisa dipaksa lewat cfg (untuk uji / pemilihan manual) */
  const paksa = cfg.agent && Array.isArray(cfg.agent.daftarPenyedia) ? cfg.agent.daftarPenyedia : null;
  const daftar = paksa || (kolektif && kolektif.daftarTersedia(aiLib.penyedia || {})) || [];
  if (!daftar.length) {
    const balasan = PESAN_GAGAL(prefix);
    await pesan(balasan);
    return { ditangani: true, sebab: 'tidak ada model tersedia', balasan };
  }

  /* konteks percakapan sebelumnya (kalau memori aktif) */
  const ingatanAktif = !!ingatan && String(process.env.AGENT_INGATAN || '1') !== '0';
  const riwayat = ingatanAktif ? ingatan.sebagaiPesan(m.chat) : [];
  const messages = [
    { role: 'system', content: SISTEM(ringkasPerintah(registry)) },
    ...riwayat,
    { role: 'user', content: teks },
  ];

  const hasil = await kolektif.tanyaParalel({
    penyedia: aiLib.penyedia || {},
    daftar,
    messages,
    batasMs: (cfg.agent && cfg.agent.batasMs) || 25000,
    maks: (cfg.agent && cfg.agent.maksModel) || undefined,
    /* batas tunggu sesudah jawaban pertama: supaya bot menjawab secepat
       model tercepat, bukan menunggu model paling lambat */
    jeda: (cfg.agent && Number.isFinite(cfg.agent.jedaTenggang)) ? cfg.agent.jedaTenggang : undefined,
  });

  /* Juri = satu panggilan model tambahan. Kalau hasil sudah dipotong demi
     kecepatan, juri justru mengembalikan lambatnya — cukup heuristik. */
  const pakaiJuri = !hasil.dipotong && !!(aiLib.penyedia && aiLib.penyedia.groq);
  const gabung = await kolektif.gabungkan({
    hasil,
    juri: pakaiJuri ? aiLib.penyedia.groq : null,
    promptJuri: kolektif.PROMPT_JURI,
  });

  if (!gabung.teks) {
    const balasan = PESAN_GAGAL(prefix);
    await pesan(balasan);
    return { ditangani: true, sebab: 'semua model gagal', balasan };
  }

  /* 3. AI minta menjalankan perintah? */
  const { teks: isi, aksi } = ambilAksi(gabung.teks, registry);
  if (aksi) {
    m.command = aksi.nama;
    m.args = aksi.arg ? aksi.arg.split(/\s+/) : [];
    m.arg = aksi.arg || '';
    m.prefix = prefix;
    if (isi) await pesan(isi);
    return { ditangani: false, sebab: `AI memilih perintah ${aksi.nama}` };
  }

  /* jejak transparansi: model mana yang menjawab (bisa dimatikan) */
  const sumber = (cfg.agent && cfg.agent.tampilkanSumber !== false && gabung.sumber && gabung.sumber.length)
    ? `\n\n_— ${gabung.sumber.join(' + ')} (${gabung.cara})_`
    : '';
  /* nama model/penyedia tidak ikut terkirim ke pengguna (lihat sensorPenyedia) */
  let bersih = isi;
  try { bersih = require('./agen/inti').sensorPenyedia(isi, teks); } catch (_) {}
  const balasan = bersih + sumber;
  await pesan(balasan);
  /* simpan giliran ini supaya "lanjutkan yang tadi" bisa dijawab */
  if (ingatanAktif) {
    try { ingatan.tambah(m.chat, teks, isi); } catch (_) { /* memori tidak boleh mematikan bot */ }
  }
  return { ditangani: true, sebab: 'dijawab kolektif', balasan };
}

module.exports = { tangani, deteksiPerintah, ambilAksi, ringkasPerintah, SISTEM };
