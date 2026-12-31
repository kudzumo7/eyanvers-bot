'use strict';
/* ============================================================================
 * PEMAKAIAN — pencatat kuota per penyedia AI, untuk grafik di panel /agent.
 *
 * Yang dicatat per penyedia per hari:
 *   panggilan, berhasil, gagal, totalMs, terakhirMs, galat terakhir
 * Disimpan ke database/agen-pakai.json (atau AGEN_PAKAI_PATH), jadi angka
 * bertahan setelah bot restart. Hari berganti → rekor hari sebelumnya
 * dipindah ke `riwayat` (maks 14 hari) supaya berkas tidak membengkak.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..', '..');
const MAKS_RIWAYAT = 14;

const hariIni = (d = new Date()) => {
  const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return t.toISOString().slice(0, 10);
};

function buatPemakaian({ berkas = process.env.AGEN_PAKAI_PATH || path.join(AKAR, 'database', 'agen-pakai.json'), sekarang = () => new Date() } = {}) {
  let data = { tanggal: hariIni(sekarang()), penyedia: {}, riwayat: [] };

  const baca = () => {
    try {
      if (!fs.existsSync(berkas)) return data;
      const j = JSON.parse(fs.readFileSync(berkas, 'utf8'));
      if (j && typeof j === 'object') data = j;
      if (!data.penyedia) data.penyedia = {};
      if (!Array.isArray(data.riwayat)) data.riwayat = [];
    } catch (_) { /* berkas rusak → mulai baru, jangan crash */ }
    return data;
  };

  const simpan = () => {
    try {
      fs.mkdirSync(path.dirname(berkas), { recursive: true });
      fs.writeFileSync(berkas, JSON.stringify(data, null, 0));
      return true;
    } catch (_) { return false; }
  };

  const geserHari = () => {
    const ini = hariIni(sekarang());
    if (data.tanggal === ini) return;
    if (Object.keys(data.penyedia).length) {
      data.riwayat.push({ tanggal: data.tanggal, penyedia: data.penyedia });
      data.riwayat = data.riwayat.slice(-MAKS_RIWAYAT);
    }
    data.tanggal = ini;
    data.penyedia = {};
  };

  baca();
  geserHari();

  return {
    berkas,

    /** catat satu panggilan ke penyedia */
    catat(nama, { ok = false, ms = 0, galat = '' } = {}) {
      baca();
      geserHari();
      const p = data.penyedia[nama] || { panggilan: 0, berhasil: 0, gagal: 0, totalMs: 0, terakhirMs: 0, galat: '' };
      p.panggilan += 1;
      if (ok) p.berhasil += 1; else p.gagal += 1;
      p.totalMs += Math.max(0, Number(ms) || 0);
      p.terakhirMs = Math.max(0, Number(ms) || 0);
      if (!ok && galat) p.galat = String(galat).slice(0, 160);
      data.penyedia[nama] = p;
      simpan();
      return p;
    },

    /** ringkasan untuk panel */
    ringkas() {
      baca();
      geserHari();
      const daftar = Object.entries(data.penyedia).map(([nama, p]) => ({
        nama,
        panggilan: p.panggilan,
        berhasil: p.berhasil,
        gagal: p.gagal,
        rataMs: p.panggilan ? Math.round(p.totalMs / p.panggilan) : 0,
        terakhirMs: p.terakhirMs,
        galat: p.galat || '',
        persenBerhasil: p.panggilan ? Math.round((p.berhasil / p.panggilan) * 100) : 0,
      })).sort((a, b) => b.panggilan - a.panggilan);
      const total = daftar.reduce((n, x) => n + x.panggilan, 0);
      return {
        tanggal: data.tanggal,
        total,
        penyedia: daftar,
        riwayat: (data.riwayat || []).slice(-7).map((r) => ({
          tanggal: r.tanggal,
          total: Object.values(r.penyedia || {}).reduce((n, p) => n + (p.panggilan || 0), 0),
        })),
      };
    },

    kosongkan() {
      data = { tanggal: hariIni(sekarang()), penyedia: {}, riwayat: data.riwayat || [] };
      simpan();
      return true;
    },
  };
}

module.exports = { buatPemakaian, hariIni, MAKS_RIWAYAT };
