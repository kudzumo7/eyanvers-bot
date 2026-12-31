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
      await pdfDariTeks({ jalur, judul: String(arg.judul || ''), isi: String(arg.isi || '') });
      const ukuran = fs.statSync(jalur).size;
      return { hasil: `PDF dibuat: ${nama} (${Math.max(1, Math.round(ukuran / 1024))} KB). Kirim dengan kirim_berkas bila perlu.` };
    },
  },

  avatar_agen: {
    keterangan: 'Membuat gambar avatar/karakter agen (wajah VTuber) dalam pose & ekspresi tertentu, siap dikirim ke WhatsApp. Pakai kalau pengguna minta "wajah kamu", "avatar", atau kartu profil.',
    parameter: {
      karakter: 'yume | sora (bawaan yume) — potret asli owner; alias shiro/kuro/alicia/mira diterima',
      ekspresi: 'netral | senang | fokus | kaget | sedih | error (bawaan senang) — DIBIARKAN pada potret asli, lihat catatan',
      warna: 'gelap | terang | senja (hanya untuk gambar cadangan SVG)',
      papan: '1 untuk papan nama di bawah, 0 untuk tanpa (hanya gambar cadangan SVG)',
      nama: 'nama di papan nama (hanya gambar cadangan SVG)',
    },
    async jalankan(arg) {
      const avatar = require('../avatar-vtuber');
      const aset = require('../avatar-aset');
      /* Potret asli milik owner dipakai lebih dulu. Gambar SVG tetap ada
         sebagai cadangan kalau berkas potret hilang — bukan jalur utama,
         karena hasil SVG dinilai owner tidak layak dipakai. */
      if (aset.ada(arg.karakter)) {
        const id = aset.idSah(arg.karakter);
        const potret = aset.ambil(id);
        const ekspresiAset = avatar.MOOD.includes(String(arg.ekspresi || '').toLowerCase())
          ? String(arg.ekspresi).toLowerCase() : 'senang';
        const berkasAset = namaAman(`avatar-${id}.png`);
        const jalurAset = jalurKerja(berkasAset);
        aset.salin(id, jalurAset);
        const ukuranAset = fs.statSync(jalurAset).size;
        const catatan = ekspresiAset === 'netral' ? ''
          : ` Potret asli belum punya varian "${ekspresiAset}" — wajah pada gambar tidak berubah, hanya keterangan ini.`;
        return {
          hasil: `Avatar dibuat: ${berkasAset} (${potret.nama}, potret asli owner, `
            + `${Math.max(1, Math.round(ukuranAset / 1024))} KB).${catatan} Kirim dengan kirim_berkas.`,
        };
      }
      /* Karakter dipilih lebih dulu: ia menentukan palet & nama bawaan. Tanpa
         parameter ini, mintaan "gambar Mira" selalu menghasilkan wajah Alicia. */
      const karakter = avatar.ambilKarakter(arg.karakter) ? String(arg.karakter).toLowerCase() : 'alicia';
      const kar = avatar.KARAKTER[karakter];
      const ekspresi = avatar.MOOD.includes(String(arg.ekspresi || '').toLowerCase()) ? String(arg.ekspresi).toLowerCase() : 'senang';
      const warna = avatar.ambilPalet(arg.warna) ? String(arg.warna).toLowerCase() : kar.latar;
      const nama = String(arg.nama || kar.nama || process.env.BOT_NAME || 'Eyan').slice(0, 24);
      const pakaiPapan = String(arg.papan == null ? '1' : arg.papan) !== '0';
      const berkas = namaAman(`avatar-${karakter}-${ekspresi}${pakaiPapan ? '' : '-stiker'}.png`);
      const jalur = jalurKerja(berkas);
      await avatar.simpanPng(jalur, { karakter, mood: ekspresi, palet: warna, nama, papan: pakaiPapan, status: 'siaga', lebar: 1000 });
      const ukuran = fs.statSync(jalur).size;
      return { hasil: `Avatar dibuat: ${berkas} (${karakter}, ${ekspresi}, ${warna}, ${Math.max(1, Math.round(ukuran / 1024))} KB). Kirim dengan kirim_berkas.` };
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

  unduh_media: {
    keterangan: 'Mengunduh media dari TAUTAN (TikTok, Instagram, YouTube, atau tautan gambar/video/audio langsung), lalu MENGIRIMKANNYA ke chat ini. Pakai kalau pengguna mengirim tautan dan minta diunduh/dikirim ulang.',
    parameter: { tautan: 'URL lengkap (https://…)', keterangan: 'teks pengantar, boleh kosong' },
    async jalankan(arg, konteks) {
      const tautan = String(arg.tautan || '').trim();
      if (!/^https?:\/\//i.test(tautan)) return { hasil: 'GAGAL: tautan harus diawali http:// atau https://' };
      const kirim = konteks.kirim || {};
      const keterangan = String(arg.keterangan || '').slice(0, 200);
      const alat = require('../tools');
      const jenis = jenisTautan(tautan);

      /* tautan berkas langsung: cukup unduh lalu kirim sesuai jenisnya */
      if (jenis === 'gambar' || jenis === 'video' || jenis === 'audio') {
        const isi = await unduhByte(tautan);
        if (jenis === 'gambar' && typeof kirim.gambar === 'function') { await kirim.gambar(isi, { keterangan }); return { hasil: 'Gambar sudah dikirim ke chat (' + Math.round(isi.length / 1024) + ' KB).' }; }
        if (jenis === 'video' && typeof kirim.video === 'function') { await kirim.video(isi, { keterangan }); return { hasil: 'Video sudah dikirim ke chat (' + Math.round(isi.length / 1024) + ' KB).' }; }
        if (jenis === 'audio' && typeof kirim.audio === 'function') { await kirim.audio(isi, { keterangan }); return { hasil: 'Audio sudah dikirim ke chat (' + Math.round(isi.length / 1024) + ' KB).' }; }
      }

      if (jenis === 'tiktok' || jenis === 'instagram') {
        const hasil = jenis === 'tiktok' ? await alat.tiktok(tautan) : await alat.instagram(tautan);
        if (hasil.video && typeof kirim.video === 'function') {
          const isi = await unduhByte(hasil.video);
          await kirim.video(isi, { keterangan: keterangan || (hasil.title || jenis) + (hasil.author ? ' — ' + hasil.author : '') });
          return { hasil: 'Video ' + jenis + ' sudah dikirim (' + Math.round(isi.length / 1024) + ' KB).' };
        }
        const daftarGambar = hasil.images || [];
        if (daftarGambar.length && typeof kirim.gambar === 'function') {
          for (const url of daftarGambar.slice(0, 4)) await kirim.gambar(await unduhByte(url), { keterangan: keterangan || hasil.title || jenis });
          return { hasil: daftarGambar.length + ' gambar sudah dikirim.' };
        }
        return { hasil: 'GAGAL: media tidak ditemukan di tautan itu' };
      }

      if (jenis === 'youtube') {
        if (typeof kirim.video !== 'function') return { hasil: 'GAGAL: pengiriman video tidak tersedia di jalur ini' };
        const hasil = await alat.youtube(tautan, 'mp4');
        if (!hasil || !hasil.url) return { hasil: 'GAGAL: YouTube menolak unduhan ini (mungkin butuh yt-dlp atau video dibatasi)' };
        const isi = await unduhByte(hasil.url);
        await kirim.video(isi, { keterangan: keterangan || hasil.title || 'YouTube' });
        return { hasil: 'Video YouTube sudah dikirim (' + Math.round(isi.length / 1024) + ' KB).' };
      }

      /* tautan lain: biarkan agen membaca isinya sebagai halaman web */
      return { hasil: 'Tautan ini bukan media yang bisa kuunduh. Pakai baca_halaman kalau ingin membaca isinya.' };
    },
  },

  cari_musik: {
    keterangan: 'Mencari lagu (judul, artis, album, durasi, tautan) — bukan mengunduh berkasnya.',
    parameter: { kueri: 'judul lagu atau nama artis' },
    async jalankan(arg) {
      const alat = require('../tools');
      const hasil = await alat.spotifySearch(String(arg.kueri || '').trim());
      if (!Array.isArray(hasil) || !hasil.length) return { hasil: 'Tidak ada lagu yang cocok.' };
      return { hasil: hasil.slice(0, 5).map((t, i) => `${i + 1}. ${t.title} — ${t.artist} (${t.album || '-'}) ${t.url || ''}`).join('\n') };
    },
  },

  cuaca: {
    keterangan: 'Cuaca terkini sebuah kota (suhu, terasa, kelembapan, angin).',
    parameter: { kota: 'nama kota, mis. Pekanbaru' },
    async jalankan(arg) {
      const alat = require('../tools');
      const w = await alat.weather(String(arg.kota || 'Pekanbaru').trim());
      return { hasil: `Cuaca ${w.city}: ${w.desc}, suhu ${w.temp}°C (terasa ${w.feels}°C), kelembapan ${w.humidity}%, angin ${w.wind} km/j, awan ${w.cloud}%` };
    },
  },

  jadwal_sholat: {
    keterangan: 'Jadwal sholat hari ini untuk sebuah kota.',
    parameter: { kota: 'nama kota, mis. Pekanbaru' },
    async jalankan(arg) {
      const alat = require('../tools');
      const j = await alat.prayerTimes(String(arg.kota || 'Pekanbaru').trim());
      return { hasil: `Jadwal sholat ${arg.kota || 'Pekanbaru'}: subuh ${j.subuh}, dzuhur ${j.dzuhur}, ashar ${j.ashar}, maghrib ${j.maghrib}, isya ${j.isya}` };
    },
  },

  terjemah: {
    keterangan: 'Menerjemahkan teks ke bahasa lain (kode: id, en, ar, ja, ko, zh, dll).',
    parameter: { teks: 'teks yang diterjemahkan', ke: 'kode bahasa tujuan, mis. en' },
    async jalankan(arg, konteks) {
      const aiLib = konteks.aiLib || require('../ai');
      const hasil = await aiLib.translate(String(arg.teks || ''), String(arg.ke || 'id'));
      return { hasil: String(hasil || '').slice(0, 3000) };
    },
  },

  ringkas_teks: {
    keterangan: 'Meringkas teks panjang menjadi 3–5 poin penting.',
    parameter: { teks: 'teks yang diringkas' },
    async jalankan(arg, konteks) {
      const aiLib = konteks.aiLib || require('../ai');
      const hasil = await aiLib.summarize(String(arg.teks || ''));
      return { hasil: String(hasil || '') };
    },
  },

  wiki: {
    keterangan: 'Mengambil ringkasan ensiklopedia (Wikipedia) satu topik. Cocok untuk definisi, tokoh, tempat, sejarah.',
    parameter: { topik: 'nama topik', bahasa: 'id atau en (bawaan id)' },
    async jalankan(arg, konteks) {
      const aiLib = konteks.aiLib || require('../ai');
      const hasil = await aiLib.wikiCari(String(arg.topik || ''), String(arg.bahasa || 'id'));
      if (!hasil) return { hasil: 'Tidak ditemukan di Wikipedia.' };
      const ringkas = typeof hasil === 'string' ? hasil : (hasil.ringkasan || hasil.extract || JSON.stringify(hasil)).slice(0, 2500);
      return { hasil: String(ringkas) };
    },
  },

  buat_stiker: {
    keterangan: 'Mengubah gambar (dari folder kerja) menjadi stiker WhatsApp dan mengirimkannya.',
    parameter: { nama: 'nama berkas gambar di folder kerja' },
    async jalankan(arg, konteks) {
      const jalur = jalurKerja(arg.nama);
      if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas ${path.basename(jalur)} tidak ada` };
      if (typeof konteks.kirim?.stiker !== 'function') return { hasil: 'GAGAL: pengiriman stiker tidak tersedia di jalur ini' };
      const alat = require('../tools');
      const webp = await alat.imageToSticker(fs.readFileSync(jalur));
      await konteks.kirim.stiker(webp);
      return { hasil: 'Stiker sudah dikirim ke chat.' };
    },
  },

  unslop: {
    keterangan: 'Merapikan teks yang bertele-tele: membuang pembuka/penutup kosong, '
      + 'klise, emoji bertumpuk, dan basa-basi — tanpa mengubah isi kalimat. '
      + 'Berguna untuk merapikan caption, pesan lamaran, atau jawaban yang kepanjangan.',
    parameter: { teks: 'teks yang mau dirapikan' },
    async jalankan(arg) {
      const { periksa } = require('./anti-slop');
      const masuk = String(arg.teks || '').trim();
      if (!masuk) return { hasil: 'GAGAL: teksnya kosong' };
      const r = periksa(masuk);
      if (!r.ok) return { hasil: 'GAGAL: teks itu rusak (' + r.masalah.join(', ') + ')' };
      const hemat = Math.max(0, r.asli - r.akhir);
      return {
        hasil: r.teks + (r.masalah.length
          ? `\n\n_(rapi: ${r.masalah.join(', ')} · ${hemat} karakter dibuang)_`
          : '\n\n_(sudah rapi, tidak ada yang dibuang)_'),
      };
    },
  },

  buat_desain: {
    keterangan: 'Membuat gambar DESAIN siap pakai dari teks: poster, kutipan, promo, thumbnail, '
      + 'kartu pengumuman, atau mockup UI aplikasi (layar HP). Hasilnya PNG dengan tata letak, '
      + 'hierarki huruf, dan warna yang konsisten — bukan tempelan teks di atas kotak.',
    parameter: {
      jenis: 'poster | kutipan | promo | thumbnail | kartu | ui',
      ukuran: 'post | story | persegi | sampul | thumb | kartu | ui (opsional)',
      judul: 'teks utama',
      subjudul: 'kalimat pendukung (opsional)',
      kicker: 'label kecil di atas judul (opsional)',
      poin: 'daftar poin dipisah titik koma (opsional)',
      cta: 'teks tombol (opsional)',
      aksen: 'warna aksen hex, mis. #FF6B3D (opsional)',
      foto: 'nama berkas gambar di folder kerja untuk latar (opsional)',
    },
    async jalankan(arg, konteks) {
      const { buatDesain } = require('./desain');
      const poin = String(arg.poin || '').split(';').map((x) => x.trim()).filter(Boolean);
      const foto = arg.foto ? (fs.existsSync(jalurKerja(arg.foto)) ? jalurKerja(arg.foto) : null) : null;
      const hasil = await buatDesain({
        jenis: arg.jenis, ukuran: arg.ukuran, judul: arg.judul, subjudul: arg.subjudul,
        kicker: arg.kicker, poin, cta: arg.cta, aksen: arg.aksen, foto,
      });
      if (!hasil.ok) return { hasil: 'GAGAL membuat desain: ' + hasil.alasan };
      const nama = `desain-${hasil.jenis}-${Date.now() % 100000}.png`;
      try { fs.writeFileSync(jalurKerja(nama), hasil.buffer); } catch (_) {}
      if (typeof konteks.kirim?.gambar === 'function') {
        await konteks.kirim.gambar(hasil.buffer, { keterangan: String(arg.judul || 'desain').slice(0, 90) });
        return { hasil: `Desain ${hasil.jenis} ${hasil.lebar}x${hasil.tinggi} px sudah dikirim (${Math.round(hasil.ukuran / 1024)} KB).` };
      }
      return { hasil: `Desain ${hasil.jenis} jadi: ${nama} (${hasil.lebar}x${hasil.tinggi}).` };
    },
  },

  buat_gambar: {
    keterangan: 'Membuat gambar BARU dari deskripsi teks, lalu mengirimkannya ke chat. '
      + 'Berlapis: Gemini (bila kuota ada) → Cloudflare flux → Pollinations (tanpa kunci). '
      + 'Kalau semua gagal, laporkan alasannya apa adanya — jangan mengarang gambar.',
    parameter: { prompt: 'deskripsi gambar yang diinginkan', ukuran: 'persegi (bawaan) | potret | lanskap' },
    async jalankan(arg, konteks) {
      const prompt = String(arg.prompt || '').trim();
      if (!prompt) return { hasil: 'GAGAL: prompt kosong' };
      const ukuran = String(arg.ukuran || 'persegi').toLowerCase();
      const dim = ukuran === 'potret' ? { lebar: 768, tinggi: 1152 }
        : ukuran === 'lanskap' ? { lebar: 1152, tinggi: 768 } : { lebar: 1024, tinggi: 1024 };
      const { buatGambar } = require('./gambar-ai');
      const hasil = await buatGambar({ prompt, ...dim });
      if (!hasil.ok) return { hasil: 'GAGAL membuat gambar: ' + hasil.alasan };
      if (typeof konteks.kirim?.gambar === 'function') {
        await konteks.kirim.gambar(hasil.buffer, { keterangan: prompt.slice(0, 200) });
        return { hasil: `Gambar dibuat (${hasil.lebar}x${hasil.tinggi} px, ${Math.round(hasil.ukuran / 1024)} KB) dan sudah dikirim.` };
      }
      return { hasil: `Gambar dibuat di ${path.basename(hasil.jalur || '(tanpa berkas)')} — pengiriman gambar tidak tersedia di jalur ini.` };
    },
  },

  buat_video: {
    keterangan: 'Menyusun video mp4 dari beberapa gambar (slideshow halus). '
      + 'Bisa dari foto kiriman/berkas di folder kerja, atau dibuatkan dulu dari teks lewat prompt. '
      + 'Ini MENYUSUN gambar jadi video — bukan text-to-video (yang berbayar).',
    parameter: { prompt: 'deskripsi untuk dibuatkan gambarnya (opsional)', berkas: 'daftar nama berkas gambar, dipisah koma (opsional)', durasi: 'detik per gambar (bawaan 2,5)', ukuran: 'potret (bawaan) | lanskap' },
    async jalankan(arg, konteks) {
      const durasi = Number(arg.durasi) || 2.5;
      const potret = String(arg.ukuran || 'potret').toLowerCase() !== 'lanskap';
      const daftar = [];

      if (arg.berkas) {
        for (const nama of String(arg.berkas).split(',').map((x) => x.trim()).filter(Boolean)) {
          const jalur = jalurKerja(nama);
          if (fs.existsSync(jalur)) daftar.push(fs.readFileSync(jalur));
        }
      }
      if (!daftar.length && arg.prompt) {
        const { buatGambar } = require('./gambar-ai');
        for (let i = 0; i < 3; i++) {
          const g = await buatGambar({ prompt: String(arg.prompt), lebar: 768, tinggi: 1152, seed: i + 1, simpan: false });
          if (g.ok) daftar.push(g.buffer);
        }
        if (!daftar.length) return { hasil: 'GAGAL: gambar untuk video tidak bisa dibuat (layanan gambar menolak).' };
      }
      if (!daftar.length) return { hasil: 'GAGAL: tidak ada gambar. Sebutkan berkas di folder kerja atau beri prompt.' };

      const { dariGambar } = require('./video');
      const v = await dariGambar({ daftar, durasi, lebar: potret ? 720 : 1280, tinggi: potret ? 1280 : 720 });
      if (!v.ok) return { hasil: 'GAGAL menyusun video: ' + v.alasan };
      const mb = v.ukuran / 1048576;
      if (mb > 15) return { hasil: `Video jadi ${mb.toFixed(1)} MB — terlalu besar untuk WhatsApp. Perkecil durasi atau jumlah gambar.` };
      if (typeof konteks.kirim?.video === 'function') {
        await konteks.kirim.video(v.buffer, { keterangan: (arg.prompt ? String(arg.prompt).slice(0, 120) : 'video dari ' + v.gambar + ' gambar') });
        return { hasil: `Video ${Math.round(v.detik * 10) / 10} dtk (${v.gambar} gambar, ${mb.toFixed(1)} MB) sudah dikirim.` };
      }
      return { hasil: `Video jadi ${mb.toFixed(1)} MB, tetapi pengiriman video tidak tersedia di jalur ini.` };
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

/* ---------------------- bantu: unduh media dari internet ------------------ */
const MAKS_UNDUH_MB = Number(process.env.AGEN_MAKS_UNDUH_MB || 60);

function jenisTautan(tautan) {
  const t = String(tautan || '').toLowerCase();
  if (/tiktok\.com|vt\.tiktok|douyin/.test(t)) return 'tiktok';
  if (/instagram\.com|instagr\.am/.test(t)) return 'instagram';
  if (/youtube\.com|youtu\.be|music\.youtube/.test(t)) return 'youtube';
  if (/\.(jpe?g|png|webp|gif)(\?|$)/.test(t)) return 'gambar';
  if (/\.(mp4|mkv|mov|webm)(\?|$)/.test(t)) return 'video';
  if (/\.(mp3|m4a|ogg|wav)(\?|$)/.test(t)) return 'audio';
  return '';
}

async function unduhByte(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'Mozilla/5.0 EYANVERS' } });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' saat mengunduh media');
  const isi = Buffer.from(await r.arrayBuffer());
  if (isi.length > MAKS_UNDUH_MB * 1024 * 1024) throw new Error('media lebih dari ' + MAKS_UNDUH_MB + ' MB');
  return isi;
}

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
  /* BATAS WAKTU PER ALAT. Dulu tidak ada: kalau sebuah alat menggantung
     (situs lambat, socket setengah terbuka), janji yang belum selesai itu
     menahan SELURUH jawaban — bot tampak "sedang mengetik" lalu diam
     selamanya. Batas ini mengubah "menggantung" jadi "gagal, dan katakan". */
  const batasMs = Number(process.env.AGEN_BATAS_ALAT_MS || 45000);
  let penanda = null;
  try {
    const janji = Promise.resolve().then(() => alat.jalankan(argumen || {}, konteks));
    const batas = new Promise((selesai) => {
      /* JANGAN unref(): timer yang di-unref tidak menahan event loop, jadi
         kalau bot sedang tidak melakukan apa pun selain menunggu alat yang
         menggantung, prosesnya bisa keluar diam-diam. Timer ini selalu
         dibersihkan di `finally`, jadi tidak memperpanjang hidup proses. */
      penanda = setTimeout(() => selesai({ __lewat: true }), Math.max(1000, batasMs));
    });
    const r = await Promise.race([janji, batas]);
    if (r && r.__lewat) {
      catatLog({ chat: konteks.chat, alat: nama, argumen, ok: false, ms: Date.now() - t0, catatan: 'lewat batas waktu' });
      return { hasil: `GAGAL: ${nama} tidak selesai dalam ${Math.round(batasMs / 1000)} detik. Jangan mengarang hasilnya; bilang ke pengguna alat ini sedang lambat.` };
    }
    catatLog({ chat: konteks.chat, alat: nama, argumen, ok: true, ms: Date.now() - t0 });
    return { hasil: String((r && r.hasil) || ''), berkas: r && r.berkas };
  } catch (e) {
    catatLog({ chat: konteks.chat, alat: nama, argumen, ok: false, ms: Date.now() - t0, catatan: e.message });
    return { hasil: `GAGAL menjalankan ${nama}: ${e.message}` };
  } finally {
    if (penanda) clearTimeout(penanda);
  }
}

/* ------------------------------ PLUGIN ------------------------------------
 * Alat tambahan dari folder `plugins/` (lihat lib/agen/plugin.js). Dimuat
 * SEKALI saat modul ini dibaca supaya tidak ada biaya per pesan.
 *
 * Kalau sebuah plugin rusak, ia dilewati dan alasannya disimpan di
 * `pluginGalat` — bot tetap jalan dengan alat inti. Ini kebalikan dari
 * kebiasaan lama yang menjatuhkan seluruh bot karena satu berkas salah.
 * ---------------------------------------------------------------------- */
const pemuatPlugin = require('./plugin');
const _plugin = (() => {
  try { return pemuatPlugin.muat({ inti: Object.keys(ALAT) }); }
  catch (e) { return { alat: {}, galat: [{ berkas: '(pemuat)', alasan: String((e && e.message) || e) }], jumlah: 0 }; }
})();
for (const [id, def] of Object.entries(_plugin.alat)) ALAT[id] = def;

/* ALAT TAMBAHAN — kemampuan lama yang sempat hilang saat bot dirombak
   (lihat lib/agen/alat-tambahan.js). Dipasang SESUDAH plugin supaya nama
   bentrok tidak bisa menimpa alat plugin yang lebih dulu ada. */
try {
  const tambahan = require('./alat-tambahan').ALAT_TAMBAHAN;
  for (const [id, def] of Object.entries(tambahan)) if (!ALAT[id]) ALAT[id] = def;
} catch (e) {
  console.error('[ALAT] tambahan gagal dipasang: ' + String((e && e.message) || e).slice(0, 120));
}
const pluginGalat = _plugin.galat;
if (_plugin.jumlah) console.log(`[PLUGIN] ${_plugin.jumlah} alat tambahan aktif: ${Object.keys(_plugin.alat).join(', ')}`);
if (pluginGalat.length) {
  for (const g of pluginGalat) console.error(`[PLUGIN] dilewati ${g.berkas}: ${g.alasan}`);
}

/* ------------------------------- MENU ------------------------------------
 * Menu dibangun dari ALAT yang benar-benar terdaftar. Kalau sebuah nama tidak
 * ada di ALAT, barisnya otomatis hilang — jadi menu tidak mungkin menjual
 * fitur yang sudah tidak ada.
 * ---------------------------------------------------------------------- */
const MENU_BAGIAN = [
  ['Unduh & media', [
    ['unduh_media', 'kirim tautan TikTok/IG/YouTube/gambar/video → kuunduh lalu kukirim'],
    ['unslop', 'rapikan teks bertele-tele'],
    ['buat_desain', 'desain poster, kutipan, promo, thumbnail, mockup UI'],
    ['buat_gambar', 'buat gambar baru dari teks'],
    ['buat_video', 'susun video dari beberapa gambar'],
    ['buat_stiker', 'jadikan gambar stiker WhatsApp'],
    ['olah_gambar', 'perkecil atau ubah format gambar'],
    ['avatar_agen', 'bikin wajah avatar agen'],
    ['transkrip_suara', 'transkrip rekaman suara'],
    ['teks_ke_suara', 'ubah teks jadi pesan suara'],
  ]],
  ['Cari & info', [
    ['cari_web', 'cari info terbaru di internet (disertai sumber)'],
    ['baca_halaman', 'baca isi sebuah halaman web'],
    ['wiki', 'ringkasan Wikipedia satu topik'],
    ['cuaca', 'cuaca kota mana pun'],
    ['jadwal_sholat', 'jadwal sholat hari ini'],
    ['cari_musik', 'cari lagu: judul, artis, tautan'],
    ['waktu_sekarang', 'tanggal & jam sekarang'],
  ]],
  ['Berkas & dokumen', [
    ['tulis_berkas', 'tulis berkas dari teks'],
    ['baca_berkas', 'baca berkas yang tersimpan'],
    ['daftar_berkas', 'lihat berkas yang ada'],
    ['kirim_berkas', 'kirim berkas ke chat ini'],
    ['buat_pdf', 'buat PDF dari teks'],
    ['buat_docx', 'buat Word (.docx) dari teks'],
    ['jalankan_kode', 'hitung atau olah data dengan kode'],
    ['publikasi_berkas', 'jadikan berkas sebuah tautan'],
  ]],
  ['Ingat & jadwal', [
    ['ingat', 'ingat fakta penting tentangmu'],
    ['lupa', 'hapus fakta yang salah'],
    ['jadwalkan', 'pasang pengingat otomatis'],
    ['daftar_jadwal', 'lihat pengingat yang menunggu'],
    ['batal_jadwal', 'batalkan pengingat'],
  ]],
  ['Bahasa', [
    ['terjemah', 'terjemahkan teks'],
    ['ringkas_teks', 'ringkas teks panjang'],
  ]],
];

function menuTeks() {
  const baris = ['*Kemampuan bot ini* — tulis saja maksudmu, tanpa titik atau perintah:'];
  for (const [judul, isi] of MENU_BAGIAN) {
    const ada = (isi || []).filter(([nama]) => ALAT[nama]);
    if (!ada.length) continue;
    baris.push('', '*' + judul + '*');
    for (const [, label] of ada) baris.push('• ' + label);
  }
  /* Bagian plugin dibangun dari yang BENAR-BENAR terdaftar — tidak ada baris
     menu yang menjual alat yang gagal dimuat. */
  const idPlugin = Object.entries(ALAT).filter(([, d]) => d && d.plugin).map(([id, d]) => [id, d]);
  if (idPlugin.length) {
    baris.push('', '*Tambahan (plugin)*');
    for (const [id, d] of idPlugin) {
      /* Label 1–4 kata (aturan anti-slop), bukan kalimat teknis. */
      const label = d.label || String(d.keterangan).split(/(?<=[.!?])\s/)[0].replace(/\.$/, '').slice(0, 40);
      baris.push('• ' + label);
    }
  }
  baris.push('', '_Foto, video, stiker, dokumen, kontak, lokasi, dan polling juga bisa kubaca._');
  return baris.join('\n');
}

module.exports = {
  ALAT, semuaAlat, daftarAlatUntukPrompt, pakai, catatLog, bacaLog, kosongkanLog, menuTeks, MENU_BAGIAN,
  namaAman, jalurKerja, KERJA, LOG, BATAS_KODE_MS, pluginGalat,
};
