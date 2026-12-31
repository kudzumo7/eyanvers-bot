'use strict';
/* ============================================================================
 * PENJADWAL TUGAS — pengingat & tugas berkala lewat WhatsApp.
 *
 * Disimpan di database/agen-jadwal.json, jadi TIDAK hilang saat bot restart.
 * Format waktu yang diterima (zona waktu server, biasanya Asia/Jakarta):
 *   "5 menit"   "30 menit"   "2 jam"   "90 detik"
 *   "besok 08:00"   "hari ini 15:30"   "08:30" (jam terdekat berikutnya)
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..', '..');
const MAKS_TUGAS = 200;

const angka = (s) => {
  const n = Number(String(s || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Ubah teks waktu jadi timestamp (ms). Mengembalikan null bila tidak dikenali.
 * @param {string} kapan  mis. "10 menit", "besok 07:00"
 * @param {number} sekarang  acuan (untuk uji)
 */
function parseKapan(kapan, sekarang = Date.now()) {
  const t = String(kapan || '').toLowerCase().trim();
  if (!t) return null;

  /* relatif */
  const rel = t.match(/^(\d+(?:[.,]\d+)?)\s*(detik|det|s|menit|mnt|min|m|jam|h|hari|hr|d|minggu|pekan)\b/);
  if (rel) {
    const n = angka(rel[1].replace(',', '.'));
    const satuan = rel[2];
    const detik = /^(detik|det|s)$/.test(satuan) ? n
      : /^(menit|mnt|min|m)$/.test(satuan) ? n * 60
        : /^(jam|h)$/.test(satuan) ? n * 3600
          : /^(hari|hr|d)$/.test(satuan) ? n * 86400
            : n * 7 * 86400;
    return sekarang + Math.round(detik * 1000);
  }

  /* jam tertentu, opsional "besok"/"hari ini" */
  const jam = t.match(/(besok|esok|hari ini|nanti)?\s*(\d{1,2})[:.](\d{2})/);
  if (jam) {
    const d = new Date(sekarang);
    const jj = Number(jam[2]);
    const mm = Number(jam[3]);
    if (jj > 23 || mm > 59) return null;
    d.setSeconds(0, 0);
    d.setHours(jj, mm, 0, 0);
    const besok = /besok|esok/.test(jam[1] || '');
    if (besok) d.setDate(d.getDate() + 1);
    else if (d.getTime() <= sekarang) d.setDate(d.getDate() + 1);  /* jam sudah lewat → besok */
    return d.getTime();
  }
  return null;
}

function buatJadwal({ berkas = process.env.AGEN_JADWAL_PATH || (() => {
  try { return require('../durable').berkasData('agen-jadwal.json'); } catch (_) { return path.join(AKAR, 'database', 'agen-jadwal.json'); }
})() } = {}) {
  let data = [];
  const baca = () => {
    try {
      if (!fs.existsSync(berkas)) return (data = []);
      const j = JSON.parse(fs.readFileSync(berkas, 'utf8'));
      data = Array.isArray(j) ? j : [];
    } catch (_) { data = []; }
    return data;
  };
  const simpan = () => {
    try {
      fs.mkdirSync(path.dirname(berkas), { recursive: true });
      fs.writeFileSync(berkas, JSON.stringify(data, null, 0));
      return true;
    } catch (_) { return false; }
  };
  baca();

  const lokal = (ms) => new Date(ms).toLocaleString('id-ID', { timeZone: process.env.TZ || 'Asia/Jakarta' });
  const idBaru = () => (data.reduce((m, t) => Math.max(m, t.id || 0), 0) + 1);

  const api = {
    berkas,

    tambah({ kapan, teks, chat, pengirim = '' }) {
      const waktu = parseKapan(kapan);
      if (!waktu) throw new Error(`waktu "${kapan}" tidak dikenali (contoh: "10 menit", "besok 07:00")`);
      const isi = String(teks || '').trim();
      if (!isi) throw new Error('teks pengingat kosong');
      baca();
      const tugas = {
        id: idBaru(), chat: String(chat || ''), pengirim: String(pengirim || ''),
        teks: isi.slice(0, 500), waktu, waktuLokal: lokal(waktu), dibuat: Date.now(), terkirim: false,
      };
      data.push(tugas);
      if (data.length > MAKS_TUGAS) data = data.slice(-MAKS_TUGAS);
      simpan();
      return tugas;
    },

    daftar(chat) {
      baca();
      return data.filter((t) => !t.terkirim && (!chat || t.chat === chat));
    },

    semua() { return baca().slice(); },

    batal(id, chat) {
      baca();
      const sebelum = data.length;
      data = data.filter((t) => !(t.id === Number(id) && (!chat || t.chat === chat)));
      const ok = data.length !== sebelum;
      if (ok) simpan();
      return ok;
    },

    /** tugas yang waktunya sudah lewat (belum terkirim) */
    jatuhTempo(sekarang = Date.now()) {
      baca();
      return data.filter((t) => !t.terkirim && t.waktu <= sekarang);
    },

    tandaiTerkirim(id) {
      const t = data.find((x) => x.id === Number(id));
      if (t) { t.terkirim = true; t.dikirimPada = Date.now(); simpan(); }
      return !!t;
    },

    /**
     * Jalankan pemeriksaan berkala. `kirim` = { teks(chat, teks) }.
     * Mengembalikan fungsi berhenti.
     */
    pasang({ kirim, intervalMs = 20000 } = {}) {
      if (typeof kirim?.teks !== 'function') throw new Error('kirim.teks wajib ada');
      const periksa = async () => {
        for (const t of api.jatuhTempo()) {
          try {
            await kirim.teks(t.chat, `⏰ *Pengingat:* ${t.teks}`);
            api.tandaiTerkirim(t.id);
          } catch (_) { /* dicoba lagi di putaran berikutnya */ }
        }
      };
      const timer = setInterval(() => { periksa().catch(() => {}); }, intervalMs);
      if (typeof timer.unref === 'function') timer.unref();
      periksa().catch(() => {});
      return () => clearInterval(timer);
    },
  };
  return api;
}

module.exports = { buatJadwal, parseKapan };
