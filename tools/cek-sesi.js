'use strict';
/* ============================================================================
 * CEK SESI — mode penyimpanan sesi WhatsApp + uji sambungan MongoDB
 *
 *   npm run cek:sesi
 *
 * Tanpa MONGODB_URI: hanya melaporkan mode yang akan dipakai bot.
 * Dengan MONGODB_URI : menyambung, menulis satu dokumen uji, membacanya kembali,
 *                      lalu menghapusnya — jadi terbukti database benar-benar
 *                      bisa menyimpan sesi, bukan cuma "kunci sudah diisi".
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { pilihMode, folderSesi } = require('../lib/sesi');

const AKAR = path.resolve(__dirname, '..');
const cfg = require(path.join(AKAR, 'config.js'));

const adaPaket = (nama) => { try { require.resolve(nama); return true; } catch (_) { return false; } };

(async () => {
  const punyaMongo = adaPaket('mongodb');
  const mode = pilihMode(cfg, punyaMongo);
  const folder = folderSesi(cfg);

  console.log('='.repeat(66));
  console.log(' CEK SESI WHATSAPP');
  console.log('='.repeat(66));
  console.log(` paket mongodb   : ${punyaMongo ? 'ADA (' + require('mongodb/package.json').version + ')' : 'TIDAK ADA'}`);
  console.log(` MONGODB_URI     : ${cfg.mongoUri ? 'terisi (' + cfg.mongoUri.replace(/\/\/[^@]*@/, '//***@').slice(0, 40) + '…)' : 'kosong'}`);
  console.log(` SESI_MODE       : ${process.env.SESI_MODE || '(otomatis)'}`);
  console.log(` folder /data    : ${fs.existsSync('/data') ? 'ADA' : 'tidak ada'}`);
  console.log(` mode terpilih   : ${mode.toUpperCase()}`);
  console.log(` folder sesi     : ${path.resolve(folder)}`);

  if (mode === 'mongo') {
    const { ambilAdapterMongo } = require('../lib/sesi-mongo');
    console.log('\n menyambung ke MongoDB…');
    let adapter = null;
    try {
      adapter = await ambilAdapterMongo(cfg.mongoUri, cfg.mongoDb, { timeout: cfg.mongoTimeout });
      const info = await adapter.info();
      console.log(` tersambung · db ${cfg.mongoDb} · ${info.dokumen} dokumen sesi · driver ${info.driver}`);

      const kunciUji = 'cek-sesi:' + Date.now();
      await adapter.simpan(kunciUji, 'halo');
      const balik = await adapter.ambil(kunciUji);
      await adapter.simpan(kunciUji, null); /* hapus lagi */
      const sisa = await adapter.ambil(kunciUji);
      const ok = balik === 'halo' && sisa === null;
      console.log(` tulis→baca→hapus: ${ok ? 'BERHASIL' : 'GAGAL'}`);
      console.log('='.repeat(66));
      console.log(ok
        ? ' SESI PERSISTEN SIAP: bot akan menyimpan login WhatsApp di MongoDB.'
        : ' MASALAH: database menjawab tapi data tidak kembali utuh.');
      console.log(ok ? ' LULUS 1 · GAGAL 0' : ' LULUS 0 · GAGAL 1');
      await adapter.tutup();
      process.exit(ok ? 0 : 1);
    } catch (e) {
      console.log(` GAGAL: ${e.message}`);
      console.log(' Bot tetap jalan memakai folder sesi, tapi akan minta pairing setelah restart.');
      console.log(' LULUS 0 · GAGAL 1');
      console.log('='.repeat(66));
      if (adapter && adapter.tutup) await adapter.tutup();
      process.exit(1);
    }
  }

  console.log('');
  if (mode === 'volume') {
    console.log(' SESI DI VOLUME: folder /data terdeteksi — sesi bertahan selama volume tidak dihapus.');
  } else {
    console.log(' SESI DI FOLDER BIASA.');
    console.log(' Di hosting tanpa volume (mis. Heroku) folder ini HILANG saat restart,');
    console.log(' sehingga bot minta pairing ulang. Isi MONGODB_URI untuk sesi permanen.');
  }
  console.log(' LULUS 1 · GAGAL 0');
  console.log('='.repeat(66));
})();
