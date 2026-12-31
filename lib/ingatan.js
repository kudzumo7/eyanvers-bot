'use strict';
/* ============================================================================
 * INGATAN — memori percakapan sang agent
 *
 * Tanpa memori, "lanjutkan yang tadi" tidak mungkin dijawab. Di sini tiap chat
 * menyimpan beberapa giliran terakhir (pertanyaan + jawaban) dan mengirimkannya
 * kembali ke model sebagai konteks.
 *
 * Aturan yang dipilih sadar:
 *   • Dibatasi (default 6 giliran) — supaya prompt tidak membengkak & hemat kuota.
 *   • Disimpan di berkas JSON, bukan di RAM — supaya tidak hilang saat restart.
 *   • Bisa dimatikan: AGENT_INGATAN=0.
 *   • Bisa dibersihkan per chat, dan ikut terhapus saat sesi di-logout.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const MAKS_GILIRAN = Number(process.env.AGENT_INGATAN_MAKS || 6);

function letakBerkas(dbPath) {
  /* INGATAN_PATH paling tinggi; lalu folder tahan-restart (volume /data),
     baru di samping database bot. Tanpa ini, memori hilang tiap deploy. */
  if (process.env.INGATAN_PATH) return process.env.INGATAN_PATH;
  try {
    const { berkasData } = require('./durable');
    return berkasData('ingatan.json');
  } catch (_) { /* jatuh ke cara lama */ }
  if (dbPath) return path.join(path.dirname(dbPath), 'ingatan.json');
  return path.join(__dirname, '..', 'database', 'ingatan.json');
}

function buatIngatan({ berkas }) {
  let isi = null;

  const muat = () => {
    if (isi) return isi;
    try {
      isi = JSON.parse(fs.readFileSync(berkas, 'utf8'));
      if (!isi || typeof isi !== 'object' || Array.isArray(isi)) isi = {};
    } catch (_) { isi = {}; }
    return isi;
  };
  const simpan = () => {
    try {
      fs.mkdirSync(path.dirname(berkas), { recursive: true });
      fs.writeFileSync(berkas, JSON.stringify(muat()));
      return true;
    } catch (_) { return false; }
  };

  return {
    berkas,
    /** tambah satu giliran: tambah(chat, tanya, jawab) ATAU tambah(chat, { tanya, jawab })
     *  BUG YANG DIPERBAIKI: agen memanggil bentuk objek, sedangkan fungsi ini
     *  hanya menerima dua argumen terpisah — akibatnya yang tersimpan adalah
     *  "[object Object]" dan "undefined", jadi riwayat yang dikirim balik ke
     *  model tidak berguna dan bot terasa LUPA INGATAN. */
    tambah(chat, tanya, jawab) {
      const d = muat();
      const kunci = String(chat || '');
      const daftar = Array.isArray(d[kunci]) ? d[kunci] : [];
      let tanyaIsi = tanya;
      let jawabIsi = jawab;
      if (tanya && typeof tanya === 'object') {
        tanyaIsi = tanya.tanya ?? tanya.pertanyaan ?? '';
        jawabIsi = tanya.jawab ?? tanya.jawaban ?? '';
      }
      daftar.push({ tanya: String(tanyaIsi || '').slice(0, 2000), jawab: String(jawabIsi || '').slice(0, 4000), waktu: Date.now() });
      d[kunci] = daftar.slice(-MAKS_GILIRAN);
      simpan();
      return d[kunci].length;
    },
    /** giliran tersimpan (untuk ditampilkan di panel / prompts) */
    ambil(chat) {
      const daftar = muat()[String(chat || '')];
      return Array.isArray(daftar) ? daftar : [];
    },
    /** bentuk siap pakai untuk messages AI */
    sebagaiPesan(chat) {
      const keluaran = [];
      for (const g of this.ambil(chat)) {
        if (g.tanya) keluaran.push({ role: 'user', content: g.tanya });
        if (g.jawab) keluaran.push({ role: 'assistant', content: g.jawab });
      }
      return keluaran;
    },
    hapus(chat) {
      const d = muat();
      delete d[String(chat || '')];
      simpan();
      return true;
    },
    hapusSemua() {
      isi = {};
      simpan();
      return true;
    },
    ringkas() {
      const d = muat();
      const chats = Object.keys(d);
      const giliran = chats.reduce((n, k) => n + (Array.isArray(d[k]) ? d[k].length : 0), 0);
      return { chats: chats.length, giliran, maksGiliran: MAKS_GILIRAN, berkas };
    },
  };
}

module.exports = { buatIngatan, letakBerkas, MAKS_GILIRAN };
