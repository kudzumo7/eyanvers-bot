'use strict';
/* ============================================================================
 * lib/agen/alat-tambahan.js — kemampuan yang sempat hilang saat bot dirombak.
 *
 * LATAR (pertanyaan owner: "kenapa skill terasa dikit padahal kemarin banyak?"):
 * Rombakan "bot → agen" menghapus 1528 nama perintah lama dan menggantinya
 * dengan 41 alat. Sebagian kemampuan lama tidak pernah dipindahkan, padahal
 * modulnya masih ada di repo. Berkas ini mengembalikan yang paling sering
 * dipakai — hanya yang benar-benar jalan, bukan daftar kosong:
 *
 *   teks_ke_suara    → voice note bahasa Indonesia (pustaka msedge-tts yang
 *                      sudah jadi dependensi tetapi tidak pernah dipakai)
 *   publikasi_berkas → berkas di folder kerja dijadikan tautan /media/…
 *                      (lib/media-publik.js + rute /media di web/server.js)
 *
 * Aturan sama seperti alat lain: kembalikan { hasil } berisi kalimat jujur.
 * Kalau gagal, katakan gagal + alasannya — jangan diam.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const KERJA = path.join(__dirname, '..', '..', 'tmp', 'kerja');
function jalurKerja(nama) {
  fs.mkdirSync(KERJA, { recursive: true });
  return path.join(KERJA, String(nama).replace(/[^a-z0-9._-]/gi, '_'));
}

const SUARA = {
  'id-id': 'id-ID-GadisNeural',
  'id-id-pria': 'id-ID-ArdiNeural',
  'en-us': 'en-US-AriaNeural',
};
const MAKS_HURUF = 1200;

async function buatSuara(teks, jenis) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
  const tts = new MsEdgeTTS();
  await tts.setMetadata(SUARA[jenis] || SUARA['id-id'], OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(teks);
  const potongan = [];
  await new Promise((selesai, gagal) => {
    const batas = setTimeout(() => gagal(new Error('pembuat suara tidak menjawab (20 dtk)')), 20000);
    audioStream.on('data', (d) => potongan.push(d));
    audioStream.on('end', () => { clearTimeout(batas); selesai(); });
    audioStream.on('error', (e) => { clearTimeout(batas); gagal(e); });
  });
  return Buffer.concat(potongan);
}

const ALAT_TAMBAHAN = {
  teks_ke_suara: {
    keterangan: 'Mengubah teks menjadi pesan suara (voice note) bahasa Indonesia dan mengirimkannya ke chat. Pakai kalau pengguna minta "bacakan", "voice note", atau "pesan suara".',
    parameter: {
      teks: 'kalimat yang dibacakan (maks 1200 huruf)',
      suara: 'id-id (wanita, bawaan) | id-id-pria | en-us',
      ptt: '1 untuk voice note (tombol putar), 0 untuk audio biasa',
    },
    async jalankan(arg, konteks = {}) {
      const teks = String(arg.teks || '').trim().slice(0, MAKS_HURUF);
      if (teks.length < 2) return { hasil: 'GAGAL: teks yang dibacakan kosong.' };
      let buf;
      try {
        buf = await buatSuara(teks, String(arg.suara || 'id-id').toLowerCase());
      } catch (e) {
        return { hasil: 'GAGAL membuat suara: ' + String((e && e.message) || e).slice(0, 120) + '. Coba lagi sebentar lagi.' };
      }
      if (!buf || buf.length < 2000) return { hasil: 'GAGAL: hasil suara kosong dari layanan pembaca teks.' };
      if (typeof konteks.kirim?.audio !== 'function') {
        return { hasil: `Suara jadi (${Math.round(buf.length / 1024)} KB) tetapi jalur kirim audio tidak tersedia di sini.` };
      }
      await konteks.kirim.audio(buf, { mimetype: 'audio/mpeg', ptt: String(arg.ptt ?? '1') !== '0' });
      return { hasil: `Pesan suara sudah dikirim (${Math.round(buf.length / 1024)} KB, ${teks.length} huruf).` };
    },
  },

  publikasi_berkas: {
    keterangan: 'Menjadikan berkas di folder kerja sebagai tautan yang bisa dibuka (butuh PUBLIC_URL di hosting). Berguna saat pengguna minta tautan, bukan lampiran.',
    parameter: { berkas: 'nama berkas di folder kerja (lihat daftar_berkas)' },
    async jalankan(arg) {
      const nama = String(arg.berkas || '').trim();
      if (!nama) return { hasil: 'GAGAL: sebutkan nama berkasnya.' };
      const jalur = jalurKerja(path.basename(nama));
      if (!fs.existsSync(jalur)) return { hasil: `GAGAL: berkas "${path.basename(nama)}" tidak ada di folder kerja.` };
      const buf = fs.readFileSync(jalur);
      const media = require('../media-publik');
      const r = media.simpan(buf, path.basename(nama));
      if (!r || !r.url) return { hasil: 'GAGAL menerbitkan tautan: ' + ((r && r.alasan) || 'tidak diketahui') + '. Kirim sebagai lampiran saja (kirim_berkas).' };
      return { hasil: `Tautan siap: ${r.url} (${Math.round((r.byte || buf.length) / 1024)} KB).` };
    },
  },
};

module.exports = { ALAT_TAMBAHAN, buatSuara, SUARA, MAKS_HURUF };
