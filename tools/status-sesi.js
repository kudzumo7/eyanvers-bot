'use strict';
/* ============================================================================
 * STATUS SESI — bukti bot benar-benar terhubung ke WhatsApp
 *
 *   npm run status:sesi
 *
 * Membaca DUA hal dari tempat sesi disimpan (MongoDB atau folder):
 *   1. `creds`  → akun WhatsApp mana yang tertaut (nomor + nama). Ini bukti
 *                 bahwa sesi yang tersimpan memang milik akun bot Anda.
 *   2. `jejak`  → ditulis bot sendiri setiap kali terhubung + heartbeat 2 menit.
 *                 Kalau heartbeat basi, bot dianggap TIDAK PASTI terhubung.
 *
 * Yang TIDAK ditampilkan: kunci rahasia apa pun. Hanya nomor, nama, waktu.
 *
 * Contoh:
 *   $ npm run status:sesi
 *   mode sesi      : MONGO
 *   akun tertaut   : 6281234567890@s.whatsapp.net (Eyan)   ← dari creds.me
 *   keadaan        : TERHUBUNG — heartbeat 34 dtk lalu
 *   jejak terakhir : terhubung · 2026-12-30T12:40:11.000Z
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const cfg = require(path.join(AKAR, 'config.js'));
const { pilihMode, folderSesi, nilaiJejak } = require(path.join(AKAR, 'lib', 'sesi'));

const adaPaket = (nama) => { try { require.resolve(nama); return true; } catch (_) { return false; } };
const umur = (ms) => {
  if (ms == null) return '?';
  const d = Math.floor(ms / 86400000);
  const j = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (d) return `${d} hari ${j} jam`;
  if (j) return `${j} jam ${m} menit`;
  if (m) return `${m} menit ${s} dtk`;
  return `${s} dtk`;
};

(async () => {
  const punyaMongo = adaPaket('mongodb');
  const mode = pilihMode(cfg, punyaMongo);
  const folder = folderSesi(cfg);

  console.log('='.repeat(68));
  console.log(' STATUS SESI WHATSAPP — bukti, bukan dugaan');
  console.log('='.repeat(68));
  console.log(` mode sesi      : ${mode.toUpperCase()}`);
  if (mode === 'mongo') console.log(` database       : ${cfg.mongoDb || 'eyanvers'} (host disembunyikan)`);
  else console.log(` folder sesi    : ${path.resolve(folder)}`);

  let creds = null;
  let jejak = null;
  let catatan = '';

  if (mode === 'mongo') {
    const { ambilAdapterMongo, buatStateMongo } = require(path.join(AKAR, 'lib', 'sesi-mongo'));
    let adapter = null;
    try {
      adapter = await ambilAdapterMongo(cfg.mongoUri, cfg.mongoDb || 'eyanvers', { timeout: cfg.mongoTimeout || 8000 });
      const Baileys = require(path.join(AKAR, 'tools', 'tenang')).requireTenang('@whiskeysockets/baileys');
      const inti = buatStateMongo({
        ambil: adapter.ambil, ambilBanyak: adapter.ambilBanyak, simpan: adapter.simpan,
        BufferJSON: Baileys.BufferJSON, initAuthCreds: Baileys.initAuthCreds, proto: Baileys.proto,
      });
      const teks = await adapter.ambil('creds');
      if (teks) creds = JSON.parse(teks, Baileys.BufferJSON.reviver);
      const teksJejak = await adapter.ambil('jejak');
      if (teksJejak) { try { jejak = JSON.parse(teksJejak); } catch (_) { jejak = null; } }
      const info = await adapter.info();
      catatan = `${info.dokumen} dokumen di database · driver ${info.driver}`;
      void inti;
    } catch (e) {
      console.log(`\n❌ TIDAK BISA MEMBACA DATABASE: ${e.message}`);
      console.log('   Jadi status koneksi TIDAK BISA dipastikan dari sini.');
      console.log('='.repeat(68));
      process.exit(1);
    } finally {
      if (adapter && adapter.tutup) await adapter.tutup().catch(() => {});
    }
  } else {
    const berkasCreds = path.join(folder, 'creds.json');
    if (fs.existsSync(berkasCreds)) {
      const Baileys = require(path.join(AKAR, 'tools', 'tenang')).requireTenang('@whiskeysockets/baileys');
      creds = JSON.parse(fs.readFileSync(berkasCreds, 'utf8'), Baileys.BufferJSON.reviver);
    }
    const berkasJejak = path.join(folder, 'jejak.json');
    if (fs.existsSync(berkasJejak)) { try { jejak = JSON.parse(fs.readFileSync(berkasJejak, 'utf8')); } catch (_) { jejak = null; } }
    catatan = `folder diperiksa: ${path.resolve(folder)}`;
  }

  console.log(` akun tertaut   : ${creds?.me?.id ? `${creds.me.id}${creds.me.name ? ` (${creds.me.name})` : ''}` : 'TIDAK ADA creds — bot belum pernah pairing'}`);
  if (creds?.registered != null) console.log(` terdaftar      : ${creds.registered ? 'ya' : 'belum'}`);
  console.log(` ${catatan}`);

  const nilai = nilaiJejak(jejak);
  console.log('');
  console.log(` keadaan        : ${nilai.status} — ${nilai.pesan}`);
  if (jejak) {
    console.log(` jejak terakhir : ${jejak.peristiwa || '-'} · ${jejak.waktu || '-'}`);
    console.log(` umur jejak     : ${umur(nilai.umurMs)}`);
    console.log(` dicatat oleh   : mode ${jejak.mode || '?'} · bot hidup ${jejak.uptimeDetik != null ? umur(jejak.uptimeDetik * 1000) : '?'}`);
    if (jejak.jid) console.log(` jid saat itu   : ${jejak.jid}${jejak.nama ? ` (${jejak.nama})` : ''}`);
  }
  console.log('='.repeat(68));

  /* Kesimpulan yang bisa dipegang, termasuk saat buktinya kurang */
  if (nilai.status === 'TERHUBUNG') {
    console.log(' ✅ BUKTI: bot menulis heartbeat baru-baru ini memakai sesi ini.');
    console.log('    Silang cek: WhatsApp → Perangkat tertaut harus menampilkan perangkat bot.');
    process.exit(0);
  }
  if (nilai.status === 'TERPUTUS') {
    console.log(' ⚠️  Bot terakhir mencatat TERPUTUS. Jalankan bot dan lihat log [CONNECTED].');
    process.exit(1);
  }
  if (nilai.status === 'TIDAK PASTI') {
    console.log(' ⚠️  Ada sesi, tapi tidak ada heartbeat baru.');
    console.log('    Kemungkinan: bot sedang mati, atau versi bot belum memuat fitur jejak ini.');
    process.exit(1);
  }
  console.log(' ❌ BELUM ADA BUKTI koneksi di penyimpanan ini.');
  if (creds?.me?.id) console.log('    Creds ada (pernah pairing), tapi jejak belum pernah ditulis.');
  else console.log('    Belum ada creds sama sekali — bot harus pairing dulu.');
  process.exit(1);
})();
