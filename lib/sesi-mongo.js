'use strict';
/* ============================================================================
 * SESI MONGO — simpan kredensial WhatsApp (Baileys) di MongoDB
 *
 * Kenapa: hosting seperti Heroku memakai filesystem sementara. Setiap restart
 * (Heroku me-restart dyno ≥1×/hari) folder sesi hilang → bot minta pairing ulang.
 * Dengan sesi di MongoDB, kredensial tetap ada sehingga bot langsung tersambung.
 *
 * Isi modul ini:
 *   buatStateMongo({ ambil, ambilBanyak, simpan, hapus, BufferJSON, initAuthCreds })
 *     → { state: { creds, keys }, saveCreds, tutup }
 *   ambilAdapterMongo(uri, namaDb)      → adapter MongoDB sungguhan (lazy require)
 *
 * `state` bentuknya sama dengan `useMultiFileAuthState()` dari Baileys, jadi
 * cukup ditukar di index.js tanpa mengubah bagian lain.
 *
 * Adapter dipisah supaya bisa diuji tanpa jaringan (lihat tools/uji-sesi-mongo.js):
 *   ambil(id)            → string | null
 *   ambilBanyak(ids)     → [{ id, nilai }]
 *   simpan(id, nilai)    → null (nilai null = hapus)
 *   hapusBanyak(prefix)  → untuk reset sesi
 * ========================================================================== */

/* ------------------------------ inti state ------------------------------ */
function buatStateMongo({ ambil, ambilBanyak, simpan, BufferJSON, initAuthCreds, proto }) {
  if (typeof initAuthCreds !== 'function') throw new Error('initAuthCreds wajib dari Baileys');
  if (typeof BufferJSON?.replacer !== 'function') throw new Error('BufferJSON wajib dari Baileys');

  const ser = (v) => JSON.stringify(v, BufferJSON.replacer);
  const de = (t) => (t == null ? null : JSON.parse(t, BufferJSON.reviver));

  const keys = {
    async get(type, ids) {
      const hasil = {};
      const ada = await ambilBanyak(ids.map((id) => `${type}:${id}`));
      const peta = new Map(ada.map((a) => [a.id, a.nilai]));
      for (const id of ids) {
        const nilai = peta.get(`${type}:${id}`);
        if (nilai === undefined) continue;
        let v = de(nilai);
        /* Baileys (versi folder) mengubah app-state-sync-key menjadi objek proto.
           Tanpa ini, kunci app-state terbaca sebagai objek biasa dan sinkronisasi
           status aplikasi bisa gagal — sudah diuji di tools/uji-sesi-mongo.js. */
        if (type === 'app-state-sync-key' && v && proto?.Message?.AppStateSyncKeyData) {
          v = proto.Message.AppStateSyncKeyData.fromObject(v);
        }
        hasil[id] = v;
      }
      return hasil;
    },
    async set(data) {
      const tugas = [];
      for (const type of Object.keys(data)) {
        const isi = data[type] || {};
        for (const id of Object.keys(isi)) {
          const nilai = isi[id];
          tugas.push(simpan(`${type}:${id}`, nilai == null ? null : ser(nilai)));
        }
      }
      await Promise.all(tugas);
    },
  };

  let creds = null;
  return {
    state: {
      get creds() { return creds; },
      set creds(v) { creds = v; },
      keys,
    },
    async muatCreds() {
      const teks = await ambil('creds');
      creds = de(teks) || initAuthCreds();
      return creds;
    },
    async saveCreds() {
      await simpan('creds', ser(creds));
    },
  };
}

/* ------------------------- adapter MongoDB asli ------------------------- */
async function ambilAdapterMongo(uri, namaDb = 'eyanvers', opsi = {}) {
  let MongoClient;
  try {
    ({ MongoClient } = require('mongodb'));
  } catch (_) {
    const e = new Error('paket `mongodb` belum terpasang — jalankan: npm install mongodb');
    e.ramah = true;
    throw e;
  }
  const klien = new MongoClient(uri, {
    serverSelectionTimeoutMS: opsi.timeout || 8000,
    maxPoolSize: 4,
    appName: 'eyanvers-bot',
  });
  await klien.connect();
  const db = klien.db(namaDb);
  const koleksi = db.collection('sesi_wa');

  return {
    jenis: 'mongo',
    namaDb,
    ambil: async (id) => {
      const dok = await koleksi.findOne({ _id: id }, { projection: { nilai: 1 } });
      return dok ? dok.nilai : null;
    },
    ambilBanyak: async (ids) => {
      if (!ids.length) return [];
      const dok = await koleksi.find({ _id: { $in: ids } }, { projection: { nilai: 1 } }).toArray();
      return dok.map((d) => ({ id: d._id, nilai: d.nilai }));
    },
    simpan: async (id, nilai) => {
      if (nilai == null) { await koleksi.deleteOne({ _id: id }); return null; }
      await koleksi.updateOne({ _id: id }, { $set: { nilai, diubah: new Date() } }, { upsert: true });
      return null;
    },
    /* dipakai saat "logged out": bot harus lupa kredensial lama */
    hapusSemua: async () => { await koleksi.deleteMany({}); },
    info: async () => {
      const jumlah = await koleksi.countDocuments();
      let versi = '?';
      try { versi = require('mongodb/package.json').version; } catch (_) { /* diabaikan */ }
      return { dokumen: jumlah, driver: versi };
    },
    tutup: async () => { await klien.close(); },
  };
}

/* ------------------------------ adapter uji ----------------------------- */
/* Penyimpanan di memori — dipakai uji otomatis supaya tidak butuh jaringan. */
function adapterMemori() {
  const isi = new Map();
  return {
    isi,
    ambil: async (id) => (isi.has(id) ? isi.get(id) : null),
    ambilBanyak: async (ids) => ids.filter((id) => isi.has(id)).map((id) => ({ id, nilai: isi.get(id) })),
    simpan: async (id, nilai) => { if (nilai == null) isi.delete(id); else isi.set(id, nilai); return null; },
    hapusSemua: async () => { isi.clear(); },
    info: async () => ({ dokumen: isi.size, driver: 'memori' }),
    tutup: async () => {},
  };
}

module.exports = { buatStateMongo, ambilAdapterMongo, adapterMemori };
