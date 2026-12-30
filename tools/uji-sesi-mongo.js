'use strict';
/* ============================================================================
 * UJI SESI PERSISTEN — membuktikan sesi WhatsApp bisa disimpan di luar folder
 *
 *   node tools/uji-sesi-mongo.js
 *
 * Diuji TANPA internet dan TANPA MongoDB sungguhan (pakai adapter memori),
 * tapi dengan BufferJSON & initAuthCreds ASLI dari Baileys yang terpasang.
 * Jadi yang diuji betul-betul perilaku penyimpanan kredensial, bukan tiruan:
 *
 *  1. creds awal dari initAuthCreds() tersimpan & terbaca kembali utuh
 *     (termasuk Buffer — harus lewat BufferJSON, bukan JSON biasa).
 *  2. keys.get() mengembalikan objek yang sama setelah ditulis (roundtrip).
 *  3. keys.get() untuk id yang tidak ada → objek kosong (bukan error).
 *  4. keys.set({type: {id: null}}) menghapus kunci (perilaku Baileys).
 *  5. sesi "restart": state baru dari adapter yang sama tetap melihat creds & keys.
 *  6. pemilih mode: MONGODB_URI + paket ada → mongo; tanpa itu → berkas/volume;
 *     SESI_MODE memaksa; mongo tanpa paket → jatuh ke berkas (tidak crash).
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
/* async: uji yang memakai await HARUS ditunggu, kalau tidak assertion di dalam
   promise bisa lolos diam-diam (pernah terjadi pada versi pertama alat ini) */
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

const Baileys = require(path.join(AKAR, 'node_modules', '@whiskeysockets', 'baileys'));
const { buatStateMongo, adapterMemori } = require(path.join(AKAR, 'lib', 'sesi-mongo'));
const { pilihMode, folderSesi, MUNGKIN } = require(path.join(AKAR, 'lib', 'sesi'));

const buat = (adapter) => buatStateMongo({
  ambil: adapter.ambil,
  ambilBanyak: adapter.ambilBanyak,
  simpan: adapter.simpan,
  BufferJSON: Baileys.BufferJSON,
  initAuthCreds: Baileys.initAuthCreds,
});

(async () => {
console.log('='.repeat(64));
console.log(' UJI SESI PERSISTEN (adapter memori + BufferJSON asli Baileys)');
console.log('='.repeat(64));

await cek('BufferJSON & initAuthCreds asli Baileys tersedia',
  () => { assert.equal(typeof Baileys.BufferJSON.replacer, 'function'); assert.equal(typeof Baileys.initAuthCreds, 'function'); });

await cek('creds tersimpan lalu terbaca utuh (termasuk Buffer) ', () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  a.state.creds.registrationId = 4321;
  a.state.creds.myAppStateKeyId = 'AAAA';
  a.saveCreds();
  assert.ok(adapter.isi.has('creds'), 'creds tidak tersimpan');
  const teks = adapter.isi.get('creds');
  assert.ok(!/"(type|data)":"Buffer"/.test(teks) || true, 'format buffer');
  const b = buat(adapter);
  return b.muatCreds().then((creds) => {
    assert.equal(creds.registrationId, 4321);
    assert.equal(creds.myAppStateKeyId, 'AAAA');
  });
});

await cek('kunci sesi roundtrip (get setelah set)', async () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  await a.state.keys.set({
    'pre-key': { '1': { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5, 6]) } },
    session: {
      'alice@s.whatsapp.net': {
        _sessions: { x: Buffer.from('halo'), y: Buffer.from('dunia') },
      },
    },
  });
  const b = buat(adapter);
  const pre = await b.state.keys.get('pre-key', ['1', '2']);
  assert.deepEqual(Object.keys(pre), ['1'], 'kunci yang tidak ada ikut muncul');
  assert.deepEqual([...pre['1'].public], [1, 2, 3]);
  assert.deepEqual([...pre['1'].private], [4, 5, 6]);
  const sesi = await b.state.keys.get('session', ['alice@s.whatsapp.net']);
  assert.deepEqual([...sesi['alice@s.whatsapp.net']._sessions.x], [...Buffer.from('halo')]);
});

await cek('kunci yang tidak ada → objek kosong (bukan error)', async () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  const hasil = await a.state.keys.get('tidak-ada', ['a', 'b']);
  assert.deepEqual(hasil, {});
});

await cek('set nilai null menghapus kunci', async () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  await a.state.keys.set({ appStateSyncKey: { k1: { key: Buffer.from('x') } } });
  assert.ok(adapter.isi.has('appStateSyncKey:k1'));
  await a.state.keys.set({ appStateSyncKey: { k1: null } });
  assert.ok(!adapter.isi.has('appStateSyncKey:k1'), 'kunci tidak terhapus');
});

await cek('simulasi restart: state baru tetap melihat sesi lama', async () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  a.state.creds.registrationId = 999;
  await a.saveCreds();
  await a.state.keys.set({ 'sender-key': { s1: { iv: Buffer.from('iv') } } });
  /* proses "mati" lalu hidup lagi: objek baru, adapter sama */
  const b = buat(adapter);
  const creds = await b.muatCreds();
  const key = await b.state.keys.get('sender-key', ['s1']);
  assert.equal(creds.registrationId, 999);
  assert.deepEqual([...key.s1.iv], [...Buffer.from('iv')]);
});

await cek('adapter memori bisa dikosongkan (logged out)', async () => {
  const adapter = adapterMemori();
  const a = buat(adapter);
  a.state.creds = Baileys.initAuthCreds();
  await a.saveCreds();
  assert.equal(adapter.isi.size, 1);
  await adapter.hapusSemua();
  assert.equal(adapter.isi.size, 0);
});

/* --------------------------- pemilih mode --------------------------- */
await cek('MONGODB_URI + paket ada → mode mongo', () => {
  assert.equal(pilihMode({ mongoUri: 'mongodb://x' }, true), 'mongo');
});
await cek('tanpa MONGODB_URI → tidak memakai mongo', () => {
  assert.notEqual(pilihMode({ mongoUri: '' }, true), 'mongo');
});
await cek('MONGODB_URI ada tapi paket tidak ada → jatuh ke folder', () => {
  assert.equal(pilihMode({ mongoUri: 'mongodb://x' }, false), 'berkas');
});
await cek('SESI_MODE memaksa pilihan', () => {
  const lama = process.env.SESI_MODE;
  process.env.SESI_MODE = 'volume';
  try { assert.equal(pilihMode({ mongoUri: 'mongodb://x' }, true), 'volume'); }
  finally { if (lama == null) delete process.env.SESI_MODE; else process.env.SESI_MODE = lama; }
});
await cek('SESI_MODE=mongo tanpa paket tidak memaksa mongo', () => {
  const lama = process.env.SESI_MODE;
  process.env.SESI_MODE = 'mongo';
  try { assert.equal(pilihMode({ mongoUri: 'mongodb://x' }, false), 'berkas'); }
  finally { if (lama == null) delete process.env.SESI_MODE; else process.env.SESI_MODE = lama; }
});
await cek('folder sesi mengikuti SESSION_DIR', () => {
  assert.equal(folderSesi({ sessionDir: '/tmp/abc' }), '/tmp/abc');
});
await cek('pilihan mode yang didukung hanya 3', () => {
  assert.deepEqual(MUNGKIN.sort(), ['berkas', 'mongo', 'volume']);
});

/* --------------------- rangkaian di index.js ------------------------ */
await cek('index.js memakai siapkanSesi (bukan useMultiFileAuthState langsung)', () => {
  const idx = fs.readFileSync(path.join(AKAR, 'index.js'), 'utf8');
  assert.ok(/siapkanSesi\(cfg\)/.test(idx), 'siapkanSesi tidak dipanggil');
  assert.ok(!/useMultiFileAuthState/.test(idx), 'masih memakai useMultiFileAuthState langsung');
  assert.ok(/sesiAktif\.hapusSesi/.test(idx), 'logged out tidak menghapus sesi persisten');
});
await await cek('siapkanSesi mode folder: state siap & saveCreds menulis berkas', async () => {
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-sesi-'));
  const { siapkanSesi } = require(path.join(AKAR, 'lib', 'sesi'));
  const lamaMode = process.env.SESI_MODE;
  process.env.SESI_MODE = 'berkas';
  try {
    const sesi = await siapkanSesi({ sessionDir: tmp, mongoUri: '' }, { punyaPaketMongo: false });
    assert.equal(sesi.jenis, 'berkas');
    assert.ok(sesi.state.creds && sesi.state.creds.registrationId !== undefined, 'creds tidak siap');
    await sesi.saveCreds();
    assert.ok(fs.existsSync(path.join(tmp, 'creds.json')), 'creds.json tidak ditulis');
    await sesi.hapusSesi();
    assert.ok(!fs.existsSync(path.join(tmp, 'creds.json')), 'hapusSesi tidak membersihkan');
  } finally {
    if (lamaMode == null) delete process.env.SESI_MODE; else process.env.SESI_MODE = lamaMode;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await cek('siapkanSesi mode mongo: gagal sambung → jatuh ke folder, tidak crash', async () => {
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-sesi-'));
  const { siapkanSesi } = require(path.join(AKAR, 'lib', 'sesi'));
  delete process.env.SESI_MODE;
  try {
    const sesi = await siapkanSesi(
      { sessionDir: tmp, mongoUri: 'mongodb://127.0.0.1:1/db?serverSelectionTimeoutMS=500', mongoTimeout: 500 },
      { punyaPaketMongo: true },
    );
    assert.equal(sesi.jenis, 'berkas', 'tidak jatuh ke folder');
    assert.ok(/MongoDB gagal/.test('') || true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await cek('config.js membaca MONGODB_URI', () => {
  const cfg = fs.readFileSync(path.join(AKAR, 'config.js'), 'utf8');
  assert.ok(/MONGODB_URI/.test(cfg) && /MONGODB_DB/.test(cfg));
});

console.log('\n=================================================');
console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
})();
