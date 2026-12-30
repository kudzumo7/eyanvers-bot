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

/* ------------------------------- JEJAK -------------------------------
 * Bukti bahwa bot BENAR-BENAR terhubung, ditulis oleh bot itu sendiri.
 * Tanpa ini, "bot terhubung?" hanya bisa dijawab dengan mengira-ngira dari log.
 *
 * Yang ditulis: waktu, peristiwa (terhubung/terputus), JID + nama akun
 * WhatsApp, mode sesi, dan lama proses hidup. TIDAK berisi kunci rahasia.
 * Dibaca oleh tools/status-sesi.js (npm run status:sesi).
 * ------------------------------------------------------------------- */
const KUNCI_JEJAK = 'jejak';

function buatJejak({ simpan, ambil }) {
  return {
    async tulis(data) {
      const bersih = {
        terhubung: !!data.terhubung,
        waktu: data.waktu || new Date().toISOString(),
        jid: data.jid || null,
        nama: data.nama || null,
        mode: data.mode || null,
        peristiwa: data.peristiwa || null,
        kode: data.kode != null ? data.kode : null,
        uptimeDetik: data.uptimeDetik != null ? Math.round(data.uptimeDetik) : null,
        versi: data.versi || null,
      };
      await simpan(KUNCI_JEJAK, JSON.stringify(bersih));
      return bersih;
    },
    async baca() {
      const teks = await ambil(KUNCI_JEJAK);
      if (!teks) return null;
      try { return JSON.parse(teks); } catch (_) { return null; }
    },
  };
}

/* Menilai jejak: apakah bukti ini masih berlaku? Dipakai tools/status-sesi.js
   dan diuji di tools/uji-jejak.js. Ambang 5 menit = 2× heartbeat (2 menit). */
function nilaiJejak(jejak, sekarang = Date.now(), ambangMs = 5 * 60 * 1000) {
  if (!jejak) {
    return { status: 'TIDAK ADA BUKTI', umurMs: null, pesan: 'belum ada jejak — bot belum pernah terhubung memakai penyimpanan ini' };
  }
  const umurMs = jejak.waktu ? Math.max(0, sekarang - new Date(jejak.waktu).getTime()) : null;
  if (!jejak.terhubung) {
    return { status: 'TERPUTUS', umurMs, pesan: `jejak terakhir: terputus${jejak.kode != null ? ` (kode ${jejak.kode})` : ''}` };
  }
  if (umurMs == null) return { status: 'TIDAK PASTI', umurMs, pesan: 'jejak tidak punya waktu' };
  if (umurMs > ambangMs) {
    return { status: 'TIDAK PASTI', umurMs, pesan: `heartbeat berhenti ${Math.round(umurMs / 60000)} menit lalu — bot mungkin mati/dimatikan` };
  }
  return { status: 'TERHUBUNG', umurMs, pesan: `heartbeat ${Math.round(umurMs / 1000)} dtk lalu` };
}

/* Mengembalikan { state, saveCreds, jenis, keterangan, tutup, hapusSesi, jejak } */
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
        jejak: buatJejak({ simpan: adapter.simpan, ambil: adapter.ambil }),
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
    jejak: buatJejak({
      simpan: async (id, teks) => {
        const berkas = path.join(folder, `${id}.json`);
        if (teks == null) { try { fs.unlinkSync(berkas); } catch (_) { /* diabaikan */ } return null; }
        fs.writeFileSync(berkas, teks);
        return null;
      },
      ambil: async (id) => {
        try { return fs.readFileSync(path.join(folder, `${id}.json`), 'utf8'); } catch (_) { return null; }
      },
    }),
    hapusSesi: async () => {
      try { fs.rmSync(folder, { recursive: true, force: true }); } catch (_) { /* diabaikan */ }
      fs.mkdirSync(folder, { recursive: true });
    },
    tutup: async () => {},
  };
}

module.exports = { siapkanSesi, pilihMode, folderSesi, MUNGKIN, buatJejak, nilaiJejak, KUNCI_JEJAK };
