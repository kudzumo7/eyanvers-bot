'use strict';
/* ============================================================================
 * PEMUAT PLUGIN — cara menambah KEMAMPUAN BOT tanpa menyentuh kode inti.
 *
 * Kenapa ini ada (dan kenapa "skill" Hermes tidak cukup):
 *   Skill Hermes adalah panduan berbahasa untuk agen Python — ia tidak
 *   menambah satu pun tindakan yang bisa dilakukan bot WhatsApp ini. Yang
 *   benar-benar menambah kemampuan adalah ALAT: fungsi yang dipanggil model
 *   dan menghasilkan berkas/data nyata. Pemuat ini membuat alat baru bisa
 *   ditambahkan sebagai satu berkas di folder `plugins/`.
 *
 * ATURAN KESELAMATAN
 *   1. Berkas rusak, tanpa `jalankan`, atau dengan id aneh DILEWATI dan
 *      dilaporkan — satu plugin salah tidak boleh mematikan bot.
 *   2. Id plugin tidak boleh menimpa alat inti (kalau menimpa, ditolak).
 *   3. Id ganda antar-plugin ditolak.
 *   4. Plugin hanya mendapat yang ia butuhkan: jalur kerja, kirim, chat, dan
 *      keterangan waktu. Tidak ada akses ke kunci API dari sini.
 *
 * FORMAT BERKAS PLUGIN (plugins/nama.js):
 *   module.exports = {
 *     id: 'buat_qr',                     // huruf kecil, garis bawah
 *     keterangan: 'apa yang dilakukan (kalimat lengkap)',
 *     parameter: { teks: 'isi QR' },     // dipakai menyusun prompt model
 *     async jalankan(argumen, konteks) { return { hasil: '...', berkas: '...' }; },
 *   };
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..', '..');
const POLA_ID = /^[a-z][a-z0-9_]{2,32}$/;

function folderPlugin() {
  const tambahan = String(process.env.AGEN_PLUGIN_DIR || '').split(path.delimiter).filter(Boolean);
  return [path.join(AKAR, 'plugins'), ...tambahan];
}

/**
 * muat({ inti }) → { alat, galat, jumlah }
 * inti = daftar id alat bawaan, supaya plugin tidak bisa menimpanya.
 */
function muat({ inti = [] } = {}) {
  const alat = {};
  const galat = [];
  const intiSet = new Set(inti);

  for (const folder of folderPlugin()) {
    if (!fs.existsSync(folder)) continue;
    let berkas = [];
    try { berkas = fs.readdirSync(folder).filter((f) => f.endsWith('.js')).sort(); }
    catch (e) { galat.push({ berkas: folder, alasan: 'folder tidak terbaca: ' + e.message }); continue; }

    for (const nama of berkas) {
      const jalur = path.join(folder, nama);
      let def = null;
      try { def = require(jalur); }
      catch (e) {
        /* Satu plugin yang error TIDAK boleh menjatuhkan seluruh bot. */
        galat.push({ berkas: nama, alasan: 'gagal dimuat: ' + String((e && e.message) || e).slice(0, 160) });
        continue;
      }
      if (!def || typeof def !== 'object') { galat.push({ berkas: nama, alasan: 'tidak mengekspor objek' }); continue; }
      const id = String(def.id || '');
      if (!POLA_ID.test(id)) { galat.push({ berkas: nama, alasan: `id tidak sah: "${id}" (huruf kecil/angka/garis bawah, 3-33 huruf)` }); continue; }
      if (intiSet.has(id)) { galat.push({ berkas: nama, alasan: `id "${id}" menimpa alat inti — ditolak` }); continue; }
      if (alat[id]) { galat.push({ berkas: nama, alasan: `id "${id}" sudah dipakai plugin lain` }); continue; }
      if (typeof def.jalankan !== 'function') { galat.push({ berkas: nama, alasan: 'tidak punya fungsi jalankan()' }); continue; }
      if (!String(def.keterangan || '').trim()) { galat.push({ berkas: nama, alasan: 'tanpa keterangan — model tidak akan tahu kapan memakainya' }); continue; }

      alat[id] = {
        label: String(def.label || '').trim().slice(0, 24),
        keterangan: String(def.keterangan).trim(),
        parameter: (def.parameter && typeof def.parameter === 'object') ? def.parameter : {},
        plugin: nama,
        jalankan: def.jalankan,
      };
    }
  }

  return { alat, galat, jumlah: Object.keys(alat).length };
}

module.exports = { muat, folderPlugin, POLA_ID };
