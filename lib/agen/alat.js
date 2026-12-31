'use strict';
/* ============================================================================
 * ALAT AGEN — "tangan" si agent.
 *
 * Setiap alat = satu fungsi nyata yang bisa dipanggil model. Tidak ada alat
 * palsu: kalau tidak bisa dikerjakan, alatnya tidak didaftarkan.
 *
 * Setiap panggilan DICATAT ke database/agen-log.jsonl (audit): siapa, alat apa,
 * argumen apa, berapa lama, berhasil atau tidak. Pemilik bot memilih "bebas",
 * jadi log ini yang menjadi jaring pengamannya.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const AKAR = path.resolve(__dirname, '..', '..');
const KERJA = process.env.AGEN_KERJA || path.join(AKAR, 'tmp', 'agen-kerja');
const LOG = process.env.AGEN_LOG || path.join(AKAR, 'database', 'agen-log.jsonl');
const BATAS_KODE_MS = Number(process.env.AGEN_BATAS_KODE_MS || 20000);
const BATAS_KELUARAN = 4000;

/* ------------------------------- utilitas ------------------------------- */
function siapkanFolder() {
  for (const d of [KERJA, path.dirname(LOG)]) {
    try { fs.mkdirSync(d, { recursive: true }); } catch (_) {}
  }
}

function catatLog({ chat, alat, argumen, ok, ms, catatan }) {
  try {
    siapkanFolder();
    const baris = JSON.stringify({
      waktu: new Date().toISOString(),
      chat: String(chat || ''),
      alat,
      argumen: String(argumen == null ? '' : (typeof argumen === 'string' ? argumen : JSON.stringify(argumen))).slice(0, 400),
      ok: !!ok,
      ms: Number(ms || 0),
      catatan: String(catatan || '').slice(0, 300),
    });
    fs.appendFileSync(LOG, baris + '\n');
  } catch (_) { /* audit tidak boleh menggagalkan tugas */ }
}

function bacaLog(maks = 50) {
  try {
    const isi = fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean);
    return isi.slice(-maks).map((b) => { try { return JSON.parse(b); } catch (_) { return null; } }).filter(Boolean).reverse();
  } catch (_) { return []; }
}

function kosongkanLog() {
  try { fs.writeFileSync(LOG, ''); return true; } catch (_) { return false; }
}

/** nama berkas aman: tidak boleh keluar folder kerja */
function namaAman(nama) {
  const asli = String(nama || '').trim();
  /* tolak (bukan diam-diam dibuang) supaya percobaan keluar folder kelihatan di log */
  if (/[\/\\]/.test(asli) || asli.includes('..')) throw new Error('nama berkas tidak boleh memuat "/", "\\", atau ".."');
  const bersih = path.basename(asli);
  if (!bersih || bersih === '.' || bersih === '..') throw new Error('nama berkas tidak sah');
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(bersih)) throw new Error('nama berkas hanya boleh huruf, angka, titik, minus, garis bawah');
  return bersih;
}

function jalurKerja(nama) {
  siapkanFolder();
  const j = path.join(KERJA, namaAman(nama));
  if (!j.startsWith(KERJA)) throw new Error('jalur di luar folder kerja ditolak');
  return j;
}

const potong = (s, n = BATAS_KELUARAN) => {
  const t = String(s == null ? '' : s);
  return t.length > n ? t.slice(0, n) + `\n…(dipotong, total ${t.length} karakter)` : t;
};

/* --------------------------- eksekusi kode ------------------------------ */
function jalankan(perintah, argumen, cwd, batasMs) {
  return new Promise((selesai) => {
    execFile(perintah, argumen, { cwd, timeout: batasMs, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' },
      (err, stdout, stderr) => {
        const keluar = err && typeof err.code === 'number' ? err.code : (err ? -1 : 0);
        selesai({
          ok: !err,
          keluaran: potong(stdout || ''),
          galat: potong(stderr || ''),
          kodeKeluar: keluar,
          waktuHabis: !!(err && err.killed),
        });
      });
  });
}

/**
 * Daftar alat. `jalankan(arg, konteks)` mengembalikan:
 *   { hasil: string }  → dikirim ke model sebagai pengamatan
 *   { hasil, berkas: {jalur, nama} } → agen boleh mengirim berkas ke WhatsApp
 * Konteks berisi: chat, kirim (fungsi kirim WA), ingatan, jadwal.
 */
const ALAT = {
  waktu_sekarang: {
    keterangan: 'Tanggal & jam sekarang di zona waktu server (Asia/Jakarta). Pakai sebelum menjawab apa pun soal "hari ini", "besok", jadwal.',
    parameter: {},
    async jalankan() {
      const sekarang = new Date();
      return {
        hasil: JSON.stringify({
          iso: sekarang.toISOString(),
          lokal: sekarang.toLocaleString('id-ID', { timeZone: process.env.TZ || 'Asia/Jakarta' }),
          zona: process.env.TZ || 'Asia/Jakarta',
        }),
      };
    },
  },

  cari_web: {
    keterangan: 'Cari informasi terbaru di internet. Kembalian: daftar judul + URL + ringkasan. Selalu sebut sumber (URL) saat memakai hasil ini.',
    parameter: { kueri: 'teks pencarian, 3–10 kata' },
    async jalankan(arg) {
      const kueri = String(arg.kueri || '').trim();
      if (kueri.length < 2) return { hasil: 'GAGAL: kueri kosong' };
      const bagian = [];
      try {
        const cw = require('../cari-web');
        const hasil = await cw.cariWeb(kueri);
        /* cariWeb bisa mengembalikan {query, teks, jumlah} (bentuk sekarang)
           atau array {judul,url} (bentuk lama) — dua-duanya diterima. */
        if (hasil && typeof hasil === 'object' && typeof hasil.teks === 'string') {
          const teks = hasil.teks.trim();
          if (teks.length > 40) return { hasil: potong(teks, 2500) };
        }
        if (Array.isArray(hasil)) {
          for (const h of hasil.slice(0, 5)) {
            bagian.push(`- ${h.judul || '(tanpa judul)'}${h.url ? ` — ${h.url}` : ''}${h.deskripsi ? `\n  ${String(h.deskripsi).slice(0, 180)}` : ''}`);
          }
        }
      } catch (_) {}
      if (!bagian.length) {
        try {
          const alt = require('../cari-alternatif');
          const hasil2 = await alt.cariAlternatif(kueri, 5);
          for (const h of hasil2.slice(0, 5)) bagian.push(`- ${h.judul} — ${h.url}\n  ${String(h.deskripsi || '').slice(0, 180)}`);
        } catch (_) {}
      }
      return { hasil: bagian.length ? bagian.join('\n') : 'Tidak ada hasil. Coba kueri lain yang lebih pendek.' };
    },
  },

  baca_halaman: {
    keterangan: 'Ambil ISI sebuah halaman web (teks bersih) untuk memastikan detail. Pakai setelah cari_web bila butuh bukti/angka.',
    parameter: { url: 'URL lengkap diawali https://' },
    async jalankan(arg) {
      const url = String(arg.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return { hasil: 'GAGAL: url harus diawali http:// atau https://' };
      try {
        const jina = require('../cari-alternatif');
        const isi = await jina.jinaBaca(url);
        if (isi && isi.length > 80) return { hasil: potong(isi, 3000) + `\n\n[sumber: ${url}]` };
      } catch (_) {}
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EYANVERS/1.0)' } });
        if (!r.ok) return { hasil: `GAGAL: HTTP ${r.status}` };
        const html = await r.text();
        const teks = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
        return { hasil: teks ? potong(teks, 3000) + `\n\n[sumber: ${url}]` : 'Halaman kosong setelah dibersihkan.' };
      } catch (e) {
        return { hasil: `GAGAL membuka halaman: ${e.message}` };
      }
    },
  },

  jalankan_kode: {
    keterangan: 'Menulis & menjalankan kode di folder kerja terpisah (bukan folder bot). Bahasa: "js" (node), "python" (python3), "shell" (sh). Kembalian: stdout, stderr, kode keluar. Pakai untuk menghitung, mengolah data, membuat berkas.',
    parameter: { bahasa: 'js | python | shell', kode: 'isi program' },
    async jalankan(arg, konteks) {
      const bahasa = String(arg.bahasa || 'js').toLowerCase();
      const kode = String(arg.kode || '');
      if (!kode.trim()) return { hasil: 'GAGAL: kode kosong' };
      const ext = { js: 'js', javascript: 'js', node: 'js', python: 'py', py: 'py', python3: 'py', shell: 'sh', sh: 'sh', bash: 'sh' }[bahasa];
      if (!ext) return { hasil: `GAGAL: bahasa "${bahasa}" tidak didukung (js/python/shell)` };
      const nama = `skrip-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.${ext}`;
      const jalur = jalurKerja(nama);
      fs.writeFileSync(jalur, kode);
      const perintah = ext === 'js' ? [process.execPath, [jalur]] : ext === 'py' ? ['python3', [jalur]] : ['sh', [jalur]];
      const r = await jalankan(perintah[0], perintah[1], KERJA, BATAS_KODE_MS);
      catatLog({ chat: konteks.chat, alat: 'jalankan_kode', argumen: `${bahasa}: ${kode}`, ok: r.ok, ms: 0, catatan: r.kodeKeluar });
      const bagian = [`keluar: ${r.kodeKeluar}${r.waktuHabis ? ' (dihentikan karena lewat batas waktu)' : ''}`];
      if (r.keluaran) bagian.push(`stdout:\n${r.keluaran}`);
      if (r.galat) bagian.push(`stderr:\n${r.galat}`);
      if (!r.keluaran && !r.galat) bagian.push('(tidak ada keluaran)');
      return { hasil: bagian.join('\n') };
    },
  },

  tulis_berkas: {
    keterangan: 'Menyimpan teks menjadi berkas di folder kerja (bisa dikirim ke WhatsApp dengan kirim_berkas).',
    parameter: { nama: 'mis. laporan.md', isi: 'isi berkas' },
    async jalankan(arg) {
      const jalur = jalurKerja(arg.nama);
      const isi = String(arg.isi == null ? '' : arg.isi);
      fs.writeFileSync(jalur, isi);
      return { hasil: `Berkas tersimpan: ${path.basename(jalur)} (${Buffer.byteLength(isi)} byte)` };
    },
  },

  baca_berkas: {
    keterangan: 'Membaca kembali berkas di folder kerja.',
    parameter: { nama: 'nama berkas' },
    async jalankan(arg) {
      const jalur = jalurKerja(arg.nama);
      if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${path.basename(jalur)} tidak ada` };
      return { hasil: potong(fs.readFileSync(jalur, 'utf8')) };
    },
  },

  daftar_berkas: {
    keterangan: 'Melihat berkas apa saja yang ada di folder kerja.',
    parameter: {},
    async jalankan() {
      siapkanFolder();
      const isi = fs.readdirSync(KERJA).filter((n) => !n.startsWith('skrip-')).slice(0, 50);
      return { hasil: isi.length ? isi.join('\n') : '(folder kerja kosong)' };
    },
  },

  kirim_berkas: {
    keterangan: 'Mengirim berkas dari folder kerja ke chat WhatsApp ini sebagai dokumen.',
    parameter: { nama: 'nama berkas', keterangan: 'teks pengantar (boleh kosong)' },
    async jalankan(arg, konteks) {
      const jalur = jalurKerja(arg.nama);
      if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${path.basename(jalur)} tidak ada` };
      if (typeof konteks.kirim?.berkas !== 'function') return { hasil: 'GAGAL: pengiriman berkas tidak tersedia di jalur ini' };
      await konteks.kirim.berkas(jalur, { keterangan: String(arg.keterangan || '') });
      return { hasil: `Berkas ${path.basename(jalur)} sudah dikirim ke chat.` };
    },
  },

  ingat: {
    keterangan: 'Menyimpan fakta penting tentang pengguna/situasi supaya diingat di percakapan berikutnya. Tulis fakta pendek yang mandiri.',
    parameter: { fakta: 'mis. "Pemilik suka jawaban singkat"', tentang: 'nama pengguna (boleh kosong)' },
    async jalankan(arg, konteks) {
      const fakta = String(arg.fakta || '').trim();
      if (fakta.length < 3) return { hasil: 'GAGAL: fakta terlalu pendek' };
      konteks.ingatanPanjang?.tambah({ fakta, tentang: String(arg.tentang || konteks.pengirim || '') });
      return { hasil: `Diingat: ${fakta}` };
    },
  },

  lupa: {
    keterangan: 'Menghapus fakta yang salah dari memori jangka panjang.',
    parameter: { fakta: 'teks fakta yang mau dihapus' },
    async jalankan(arg, konteks) {
      const n = konteks.ingatanPanjang?.hapus(String(arg.fakta || '')) || 0;
      return { hasil: n ? `${n} fakta dihapus.` : 'Tidak ada fakta yang cocok.' };
    },
  },

  jadwalkan: {
    keterangan: 'Membuat pengingat/tugas terjadwal yang dikirim otomatis ke chat ini. Format kapan: "5 menit", "2 jam", "besok 08:00", "08:30".',
    parameter: { kapan: 'waktu, mis. "10 menit" atau "besok 07:00"', teks: 'pesan yang dikirim nanti' },
    async jalankan(arg, konteks) {
      const jadwal = konteks.jadwal;
      if (!jadwal) return { hasil: 'GAGAL: penjadwal tidak aktif' };
      const t = jadwal.tambah({ kapan: String(arg.kapan || ''), teks: String(arg.teks || ''), chat: konteks.chat, pengirim: konteks.pengirim });
      return { hasil: `Dijadwalkan (#${t.id}) pada ${t.waktuLokal}: ${t.teks}` };
    },
  },

  daftar_jadwal: {
    keterangan: 'Melihat jadwal yang belum terkirim di chat ini.',
    parameter: {},
    async jalankan(arg, konteks) {
      const daftar = (konteks.jadwal?.daftar(konteks.chat) || []);
      if (!daftar.length) return { hasil: 'Belum ada jadwal.' };
      return { hasil: daftar.map((t) => `#${t.id} ${t.waktuLokal} — ${t.teks}`).join('\n') };
    },
  },

  buat_pdf: {
    keterangan: 'Membuat dokumen PDF dari judul + teks, lalu berkasnya siap dikirim ke WhatsApp. Pakai untuk laporan, surat, daftar harga.',
    parameter: { nama: 'mis. laporan.pdf', judul: 'judul dokumen', isi: 'isi teks, boleh multi-baris; "## " jadi sub-judul' },
    async jalankan(arg) {
      const nama = namaAman(arg.nama && /\.pdf$/i.test(arg.nama) ? arg.nama : `${String(arg.nama || 'dokumen').replace(/\.[a-z]+$/i, '')}.pdf`);
      const jalur = jalurKerja(nama);
      const { pdfDariTeks } = require('./berkas-office');
      pdfDariTeks({ jalur, judul: String(arg.judul || ''), isi: String(arg.isi || '') });
      const ukuran = fs.statSync(jalur).size;
      return { hasil: `PDF dibuat: ${nama} (${Math.max(1, Math.round(ukuran / 1024))} KB). Kirim dengan kirim_berkas bila perlu.` };
    },
  },

  avatar_agen: {
    keterangan: 'Membuat gambar avatar/karakter agen (wajah VTuber) dalam pose & ekspresi tertentu, siap dikirim ke WhatsApp. Pakai kalau pengguna minta "wajah kamu", "avatar", atau kartu profil.',
    parameter: {
      ekspresi: 'netral | senang | fokus | kaget | sedih | error (bawaan senang)',
      warna: 'malam | sakura | siang (bawaan malam)',
      papan: '1 untuk papan nama di bawah, 0 untuk tanpa (stiker)',
      nama: 'nama di papan nama (bawaan BOT_NAME)',
    },
    async jalankan(arg) {
      const avatar = require('../avatar-vtuber');
      const ekspresi = avatar.MOOD.includes(String(arg.ekspresi || '').toLowerCase()) ? String(arg.ekspresi).toLowerCase() : 'senang';
      const warna = avatar.PALET[String(arg.warna || '').toLowerCase()] ? String(arg.warna).toLowerCase() : 'malam';
      const nama = String(arg.nama || process.env.BOT_NAME || 'Eyan').slice(0, 24);
      const pakaiPapan = String(arg.papan == null ? '1' : arg.papan) !== '0';
      const berkas = namaAman(`avatar-${ekspresi}${pakaiPapan ? '' : '-stiker'}.png`);
      const jalur = jalurKerja(berkas);
      await avatar.simpanPng(jalur, { mood: ekspresi, palet: warna, nama, papan: pakaiPapan, status: 'siaga', lebar: 1000 });
      const ukuran = fs.statSync(jalur).size;
      return { hasil: `Avatar dibuat: ${berkas} (${ekspresi}, ${warna}, ${Math.max(1, Math.round(ukuran / 1024))} KB). Kirim dengan kirim_berkas.` };
    },
  },

  buat_docx: {
    keterangan: 'Membuat dokumen Word (.docx) dari judul + teks. Bisa dibuka di Word/Google Docs. Pakai untuk surat resmi, CV, laporan.',
    parameter: { nama: 'mis. surat.docx', judul: 'judul', isi: 'isi teks; baris diawali "- " jadi poin' },
    async jalankan(arg) {
      const nama = namaAman(arg.nama && /\.docx$/i.test(arg.nama) ? arg.nama : `${String(arg.nama || 'dokumen').replace(/\.[a-z]+$/i, '')}.docx`);
      const jalur = jalurKerja(nama);
      const { docxDariTeks } = require('./berkas-office');
      await docxDariTeks({ jalur, judul: String(arg.judul || ''), isi: String(arg.isi || '') });
      const ukuran = fs.statSync(jalur).size;
      return { hasil: `DOCX dibuat: ${nama} (${Math.max(1, Math.round(ukuran / 1024))} KB). Kirim dengan kirim_berkas bila perlu.` };
    },
  },

  olah_gambar: {
    keterangan: 'Mengubah ukuran/format gambar yang sudah ada di folder kerja (jpg/png/webp). Berguna untuk memperkecil foto sebelum dikirim.',
    parameter: { berkas: 'nama berkas gambar di folder kerja', lebar: 'lebar baru dalam piksel (opsional)', format: 'jpg | png | webp' },
    async jalankan(arg) {
      const masuk = jalurKerja(arg.berkas);
      if (!fs.existsSync(masuk)) return { hasil: `GAGAL: berkas ${path.basename(masuk)} tidak ada di folder kerja` };
      const format = String(arg.format || 'jpg').toLowerCase().replace(/[^a-z]/g, '');
      if (!['jpg', 'png', 'webp'].includes(format)) return { hasil: 'GAGAL: format harus jpg, png, atau webp' };
      const keluar = jalurKerja(`${path.basename(masuk, path.extname(masuk))}-${Date.now() % 100000}.${format}`);
      const { olahGambar } = require('./berkas-office');
      const info = await olahGambar({ masuk, keluar, lebar: arg.lebar, format });
      return { hasil: `Gambar diolah: ${path.basename(keluar)} (${info.lebar}x${info.tinggi} px, ${Math.round(info.ukuran / 1024)} KB)` };
    },
  },

  transkrip_suara: {
    keterangan: 'Mengubah rekaman suara (voice note) di folder kerja menjadi teks. Butuh kunci STT (Groq Whisper).',
    parameter: { berkas: 'nama berkas audio di folder kerja (ogg/mp3/m4a)' },
    async jalankan(arg, konteks) {
      const jalur = jalurKerja(arg.berkas);
      if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${path.basename(jalur)} tidak ada di folder kerja` };
      const stt = konteks.aiLib?.sttTranskripsi;
      if (typeof stt !== 'function') return { hasil: 'GAGAL: layanan transkripsi tidak tersedia (STT belum siap)' };
      const teks = await stt(fs.readFileSync(jalur), 'id');
      return { hasil: teks ? `Transkrip: ${teks}` : 'Transkrip kosong — rekaman mungkin terlalu pendek atau sunyi.' };
    },
  },

  batal_jadwal: {
    keterangan: 'Membatalkan satu jadwal berdasarkan id.',
    parameter: { id: 'id jadwal (angka)' },
    async jalankan(arg, konteks) {
      const ok = konteks.jadwal?.batal(Number(arg.id), konteks.chat);
      return { hasil: ok ? `Jadwal #${arg.id} dibatalkan.` : `Jadwal #${arg.id} tidak ditemukan.` };
    },
  },
};

/** Peta alat + pembungkus pencatatan waktu. */
function semuaAlat() { return ALAT; }

function daftarAlatUntukPrompt() {
  return Object.entries(ALAT).map(([nama, a]) => {
    const p = Object.keys(a.parameter || {});
    return `- ${nama}(${p.join(', ')}) — ${a.keterangan}`;
  }).join('\n');
}

/** Jalankan satu alat dengan pencatatan audit & pengamanan error. */
async function pakai(nama, argumen, konteks = {}) {
  const alat = ALAT[nama];
  const t0 = Date.now();
  if (!alat) {
    catatLog({ chat: konteks.chat, alat: `tidak-dikenal:${nama}`, argumen, ok: false });
    return { hasil: `GAGAL: alat "${nama}" tidak dikenal. Alat yang ada: ${Object.keys(ALAT).join(', ')}` };
  }
  try {
    const r = await alat.jalankan(argumen || {}, konteks);
    catatLog({ chat: konteks.chat, alat: nama, argumen, ok: true, ms: Date.now() - t0 });
    return { hasil: String((r && r.hasil) || ''), berkas: r && r.berkas };
  } catch (e) {
    catatLog({ chat: konteks.chat, alat: nama, argumen, ok: false, ms: Date.now() - t0, catatan: e.message });
    return { hasil: `GAGAL menjalankan ${nama}: ${e.message}` };
  }
}

module.exports = {
  ALAT, semuaAlat, daftarAlatUntukPrompt, pakai, catatLog, bacaLog, kosongkanLog,
  namaAman, jalurKerja, KERJA, LOG, BATAS_KODE_MS,
};
