'use strict';
/* ============================================================================
 * UJI MONGO NYATA — sesi WhatsApp di server MongoDB sungguhan
 *
 *   node tools/uji-mongo-nyata.js
 *
 * Bedanya dengan uji lain: di sini benar-benar ada server MongoDB (dijalankan
 * lokal oleh paket dev `mongodb-memory-server`) dan driver `mongodb` sungguhan.
 * Jadi yang dibuktikan bukan tiruan: dokumen tersimpan, proses "restart"
 * membacanya kembali, dan migrasi folder → database menghasilkan isi yang sama.
 *
 * Tanpa jaringan internet dan tanpa akun Atlas — mongod dijalankan dari biner
 * lokal. Kalau paket dev-nya tidak terpasang, uji ini dilewati dengan jujur
 * (bukan dianggap lulus).
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
let dilewati = 0;
const cek = async (nama, fn) => {
  try {
    await fn();
    lulus += 1;
    console.log(`✅ ${nama}`);
  } catch (e) {
    gagal += 1;
    console.log(`❌ ${nama} — ${e.message}`);
  }
};

let MongoMemoryServer = null;
try { ({ MongoMemoryServer } = require('mongodb-memory-server')); } catch (_) { /* di bawah */ }

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI SESI DI MONGODB SUNGGUHAN (mongod lokal)');
  console.log('='.repeat(70));

  if (!MongoMemoryServer) {
    dilewati += 1;
    console.log('⏭️  DILEWATI: paket dev `mongodb-memory-server` tidak terpasang.');
    console.log('   Pasang dengan: npm i -D mongodb-memory-server');
    console.log('\n=================================================');
    console.log(` LULUS ${lulus} · GAGAL ${gagal} (dilewati ${dilewati})`);
    console.log('=================================================');
    process.exit(0);
  }

  const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
  const { ambilAdapterMongo, buatStateMongo } = require(path.join(AKAR, 'lib', 'sesi-mongo'));
  const { siapkanSesi } = require(path.join(AKAR, 'lib', 'sesi'));
  const { migrasikan, verifikasi } = require(path.join(AKAR, 'tools', 'migrasi-sesi-mongo'));
  const j = (v) => JSON.stringify(v, Baileys.BufferJSON.replacer);

  const server = await MongoMemoryServer.create();
  const uri = server.getUri();
  const namaDb = 'uji_sesi';
  const folderSementara = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-nyata-'));
  console.log(` mongod: ${uri.replace(/:\d+\//, ':<port>/')} · db ${namaDb}\n`);

  const adapterBaru = () => ambilAdapterMongo(uri, namaDb, { timeout: 8000 });
  const stateDari = (adapter) => buatStateMongo({
    ambil: adapter.ambil, ambilBanyak: adapter.ambilBanyak, simpan: adapter.simpan,
    BufferJSON: Baileys.BufferJSON, initAuthCreds: Baileys.initAuthCreds, proto: Baileys.proto,
  });

  try {
    await cek('tersambung ke server MongoDB sungguhan', async () => {
      const a = await adapterBaru();
      const info = await a.info();
      assert.equal(info.dokumen, 0);
      assert.notEqual(info.driver, '?');
      await a.tutup();
    });

    await cek('siapkanSesi memilih mode mongo saat MONGODB_URI diisi', async () => {
      const sesi = await siapkanSesi({ sessionDir: folderSementara, mongoUri: uri, mongoDb: namaDb, mongoTimeout: 8000 });
      assert.equal(sesi.jenis, 'mongo', `jenis=${sesi.jenis}`);
      assert.match(sesi.keterangan, /MongoDB/);
      await sesi.tutup();
    });

    await cek('creds + kunci tertulis, lalu terbaca oleh proses "baru" (restart)', async () => {
      /* --- proses pertama: pairing, tulis sesi --- */
      const a1 = await adapterBaru();
      const s1 = stateDari(a1);
      s1.state.creds = Baileys.initAuthCreds();
      s1.state.creds.registrationId = 13579;
      s1.state.creds.me = { id: '628111@s.whatsapp.net', name: 'bot uji' };
      await s1.saveCreds();
      await s1.state.keys.set({
        'pre-key': { 42: { public: Buffer.from([7, 7, 7]), private: Buffer.from([8, 8]) } },
        session: { '628111:4@s.whatsapp.net': { _sessions: { z: Buffer.from('sesi') } } },
      });
      await a1.tutup();

      /* --- proses kedua: tidak ada memori lama, hanya database --- */
      const a2 = await adapterBaru();
      const s2 = stateDari(a2);
      const creds = await s2.muatCreds();
      assert.equal(creds.registrationId, 13579);
      assert.equal(creds.me.id, '628111@s.whatsapp.net');
      const pre = await s2.state.keys.get('pre-key', ['42']);
      assert.deepEqual([...pre['42'].public], [7, 7, 7]);
      const ses = await s2.state.keys.get('session', ['628111:4@s.whatsapp.net']);
      assert.deepEqual([...ses['628111:4@s.whatsapp.net']._sessions.z], [...Buffer.from('sesi')]);
      const info = await a2.info();
      assert.ok(info.dokumen >= 3, `dokumen ${info.dokumen}`);
      await a2.tutup();
    });

    await cek('migrasi folder Baileys → MongoDB nyata: isi sama persis', async () => {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-nyata-mig-'));
      const file = await Baileys.useMultiFileAuthState(folder);
      file.state.creds.registrationId = 24680;
      await file.saveCreds();
      const ID_SESI = '6281234567890:12@s.whatsapp.net';
      const ID_SENDER = '120363012345678901@g.us::6281234:5@s.whatsapp.net';
      const ID_APP = 'AbC/DeF+12==';
      await file.state.keys.set({
        'pre-key': { 1: { public: Buffer.from([1]) } },
        session: { [ID_SESI]: { _sessions: { q: Buffer.from('q') } } },
        'sender-key': { [ID_SENDER]: { x: Buffer.from('x') } },
        'app-state-sync-key': { [ID_APP]: { fingerprint: { rawId: 3, currentIndex: 0, deviceIndexes: [1] } } },
      });

      const adapter = await adapterBaru();
      await adapter.hapusSemua();
      const laporan = await migrasikan({ adapter, folder, timpa: true });
      assert.ok(laporan.ditulis > 0);

      const v = await verifikasi({ adapter, folder, BufferJSON: Baileys.BufferJSON });
      assert.equal(v.credsCocok, true, 'creds tidak cocok');
      assert.equal(v.kunciCocok, v.kunciDiperiksa, `kunci cocok ${v.kunciCocok}/${v.kunciDiperiksa}`);

      const mongo = stateDari(adapter);
      await mongo.muatCreds();
      assert.equal(mongo.state.creds.registrationId, 24680);
      for (const [tipe, id] of [['session', ID_SESI], ['sender-key', ID_SENDER]]) {
        const dariMongo = await mongo.state.keys.get(tipe, [id]);
        const dariFolder = await file.state.keys.get(tipe, [id]);
        assert.ok(dariMongo[id], `${tipe} tidak ada di database`);
        assert.equal(j(dariMongo[id]), j(dariFolder[id]), `${tipe} beda isi`);
      }
      const appMongo = (await mongo.state.keys.get('app-state-sync-key', [ID_APP]))[ID_APP];
      assert.ok(appMongo instanceof Baileys.proto.Message.AppStateSyncKeyData, 'app-state bukan proto');
      await adapter.tutup();
      fs.rmSync(folder, { recursive: true, force: true });
    });

    await cek('hapusSesi (logged out) mengosongkan database', async () => {
      const adapter = await adapterBaru();
      const sesi = await siapkanSesi({ sessionDir: folderSementara, mongoUri: uri, mongoDb: namaDb, mongoTimeout: 8000 });
      await sesi.saveCreds();
      assert.ok((await adapter.info()).dokumen > 0);
      await sesi.hapusSesi();
      assert.equal((await adapter.info()).dokumen, 0, 'database tidak kosong setelah hapusSesi');
      await sesi.tutup();
      await adapter.tutup();
    });

    await cek('jejak koneksi tersimpan di MongoDB & dibaca `status:sesi`', async () => {
      const adapter = await adapterBaru();
      await adapter.hapusSemua();
      /* jalur yang persis dipakai bot: siapkanSesi → creds → jejak */
      const sesi = await siapkanSesi({ sessionDir: folderSementara, mongoUri: uri, mongoDb: namaDb, mongoTimeout: 8000 });
      sesi.state.creds = Baileys.initAuthCreds();
      sesi.state.creds.me = { id: '628999@s.whatsapp.net', name: 'Bot Mongo' };
      sesi.state.creds.registered = true;
      await sesi.saveCreds();
      await sesi.jejak.tulis({ terhubung: true, peristiwa: 'terhubung', jid: '628999@s.whatsapp.net', nama: 'Bot Mongo', mode: sesi.jenis });
      await sesi.tutup();

      const keluaran = execFileSync(process.execPath, [path.join('tools', 'status-sesi.js')], {
        cwd: AKAR, encoding: 'utf8', stdio: 'pipe',
        env: { ...process.env, MONGODB_URI: uri, MONGODB_DB: namaDb, SESI_MODE: 'mongo', SESSION_DIR: folderSementara },
      });
      assert.match(keluaran, /TERHUBUNG/, 'status:sesi tidak bilang TERHUBUNG');
      assert.match(keluaran, /628999@s\.whatsapp\.net/, 'nomor akun tidak terbaca');
      assert.match(keluaran, /Bot Mongo/, 'nama akun tidak terbaca');

      const juga = await adapter.info();
      assert.ok(juga.dokumen >= 2, 'creds + jejak tidak tersimpan');
      await adapter.tutup();
    });

    await cek('Mongo mati → bot tetap jalan pakai folder (tidak crash)', async () => {
      const sesi = await siapkanSesi({ sessionDir: folderSementara, mongoUri: 'mongodb://127.0.0.1:1/x', mongoDb: namaDb, mongoTimeout: 700 });
      assert.equal(sesi.jenis, 'berkas', `jenis=${sesi.jenis}`);
      assert.ok(sesi.state.creds, 'state tidak siap');
      assert.ok((sesi.peringatan || []).length >= 1, 'tidak ada peringatan');
      await sesi.tutup();
    });
  } finally {
    fs.rmSync(folderSementara, { recursive: true, force: true });
    await server.stop();
  }

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
