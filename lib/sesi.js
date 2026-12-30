'use strict';
/* ============================================================================
 * PEMILIH PENYIMPANAN SESI
 *
 * Urutan pilihan (dipilih otomatis, bisa dipaksa lewat SESI_MODE):
 *   1. "mongo"  — kalau MONGODB_URI diisi dan paket `mongodb` ada.
 *                 → sesi awet walau server restart/dyno diganti (Heroku, Railway, VPS).
 *   2. "volume" — kalau folder /data ada (Railway volume, Docker -v).
 *                 → awet, tanpa database. Ini perilaku lama bot.
 *   3. "berkas"— folder biasa (./sessions).
 *                 → HILANG saat restart di hosting tanpa volume (mis. Heroku).
 *
 * SESI_MODE=mongo|volume|berkas memaksa salah satu. Kalau mode yang dipaksa
 * gagal (mis. Mongo tak terjangkau), bot TIDAK mati: ia kembali ke folder dan
 * menulis peringatan besar, supaya tetap bisa pairing manual.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const MUNGKIN = ['mongo', 'volume', 'berkas'];

function pilihMode(cfg, adaPaketMongo) {
  const paksa = String(process.env.SESI_MODE || '').toLowerCase();
  if (MUNGKIN.includes(paksa)) {
    if (paksa === 'mongo' && !adaPaketMongo) return 'berkas';
    return paksa;
  }
  if (cfg?.mongoUri && adaPaketMongo) return 'mongo';
  if (fs.existsSync('/data')) return 'volume';
  return 'berkas';
}

function folderSesi(cfg) {
  if (cfg?.sessionDir) return cfg.sessionDir;
  return fs.existsSync('/data') ? '/data/sessions' : './sessions';
}

function adaPaket(nama) {
  try { require.resolve(nama); return true; } catch (_) { return false; }
}

/* Mengembalikan { state, saveCreds, jenis, keterangan, tutup, hapusSesi } */
async function siapkanSesi(cfg, opsi = {}) {
  const punyaMongo = opsi.punyaPaketMongo != null ? opsi.punyaPaketMongo : adaPaket('mongodb');
  const mode = pilihMode(cfg, punyaMongo);
  const peringatan = [];
  const Baileys = require('@whiskeysockets/baileys');

  if (mode === 'mongo') {
    const { ambilAdapterMongo, buatStateMongo } = require('./sesi-mongo');
    try {
      const adapter = await ambilAdapterMongo(cfg.mongoUri, cfg.mongoDb || 'eyanvers', { timeout: cfg.mongoTimeout || 8000 });
      const inti = buatStateMongo({
        ambil: adapter.ambil,
        ambilBanyak: adapter.ambilBanyak,
        simpan: adapter.simpan,
        BufferJSON: Baileys.BufferJSON,
        initAuthCreds: Baileys.initAuthCreds,
        proto: Baileys.proto,
      });
      await inti.muatCreds();
      const info = await adapter.info().catch(() => ({ dokumen: '?', driver: '?' }));
      return {
        state: inti.state,
        saveCreds: inti.saveCreds,
        jenis: 'mongo',
        keterangan: `sesi di MongoDB (db ${adapter.namaDb}, ${info.dokumen} dokumen, driver ${info.driver})`,
        peringatan,
        hapusSesi: async () => { await adapter.hapusSemua(); },
        tutup: async () => { await adapter.tutup(); },
      };
    } catch (e) {
      /* perpustakaan tidak mencetak sendiri — alasan dikembalikan ke pemanggil
         supaya index.js yang menampilkannya (dan mudah diuji). */
      peringatan.push(`MongoDB gagal dipakai: ${e.message}`);
      peringatan.push('Kembali ke folder sesi — bot perlu pairing manual kalau host tidak punya volume.');
      /* lanjut ke mode folder di bawah */
    }
  }

  const folder = folderSesi(cfg);
  fs.mkdirSync(folder, { recursive: true });
  const { state, saveCreds } = await Baileys.useMultiFileAuthState(folder);
  const jenis = mode === 'volume' ? 'volume' : 'berkas';
  return {
    state,
    saveCreds,
    jenis,
    keterangan: `sesi di folder ${path.resolve(folder)}${jenis === 'berkas' ? ' (sementara di hosting tanpa volume)' : ''}`,
    peringatan,
    hapusSesi: async () => {
      try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* diabaikan */ }
      fs.mkdirSync(folder, { recursive: true });
    },
    tutup: async () => {},
  };
}

module.exports = { siapkanSesi, pilihMode, folderSesi, MUNGKIN };
