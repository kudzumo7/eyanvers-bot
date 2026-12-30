'use strict';
/* ============================================================================
 * UJI MIGRASI SESI — folder sesi Baileys asli → MongoDB (adapter memori)
 *
 *   node tools/uji-migrasi-sesi.js
 *
 * Yang dibuktikan (tanpa jaringan, tanpa MongoDB sungguhan):
 *  1. Nama berkas Baileys yang lossy (`:`→`-`, `/`→`__`) masih bisa dipulihkan
 *     ke bentuk id yang benar-benar diminta Baileys.
 *  2. Folder ditulis oleh `useMultiFileAuthState` ASLI Baileys, lalu dimigrasi,
 *     lalu dibaca lewat `buatStateMongo` — hasil `keys.get()` dan `creds`
 *     harus SAMA PERSIS dengan yang dibaca Baileys dari folder.
 *  3. app-state-sync-key kembali sebagai objek proto (bukan objek biasa).
 *  4. creds yang sudah ada di database TIDAK ditimpa tanpa --timpa.
 *  5. `--dry-run` benar-benar tidak menulis apa pun.
 *  6. Folder yang tidak ada → pesan jelas, bukan stack trace.
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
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

const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
const { buatStateMongo, adapterMemori } = require(path.join(AKAR, 'lib', 'sesi-mongo'));
const { parseNamaBerkas, migrasikan, verifikasi } = require(path.join(AKAR, 'tools', 'migrasi-sesi-mongo'));

const keMongo = (adapter) => buatStateMongo({
  ambil: adapter.ambil,
  ambilBanyak: adapter.ambilBanyak,
  simpan: adapter.simpan,
  BufferJSON: Baileys.BufferJSON,
  initAuthCreds: Baileys.initAuthCreds,
  proto: Baileys.proto,
});
const j = (v) => JSON.stringify(v, Baileys.BufferJSON.replacer);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'uji-migrasi-'));

/* id-id yang sengaja "sulit": mengandung ':' dan '/' seperti aslinya */
const JID = '6281234567890:12@s.whatsapp.net';
const GRUP = '120363012345678901@g.us';
const ID_SENDER = `${GRUP}::6281234:5@s.whatsapp.net`;
const ID_APPSTATE = 'AbCdEf12/34+56==';

async function siapkanFolder() {
  const folder = tmp();
  const file = await Baileys.useMultiFileAuthState(folder);
  file.state.creds.registrationId = 4242;
  file.state.creds.me = { id: `${JID.split(':')[0]}@s.whatsapp.net`, name: 'bot uji' };
  await file.saveCreds();
  await file.state.keys.set({
    'pre-key': { 7: { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5]) } },
    session: { [JID]: { _sessions: { a: Buffer.from('sesi-a') } } },
    'sender-key': { [ID_SENDER]: { '6281234:5': Buffer.from('sender') } },
    'sender-key-memory': { [GRUP]: { '6281234:5@s.whatsapp.net': true } },
    'app-state-sync-key': { [ID_APPSTATE]: { fingerprint: { rawId: 9, currentIndex: 0, deviceIndexes: [1] } } },
    'app-state-sync-version': { [GRUP]: { version: 3, hash: Buffer.from([9, 9]) } },
  });
  return { folder, file };
}

console.log('='.repeat(68));
console.log(' UJI MIGRASI SESI (folder Baileys asli → MongoDB)');
console.log('='.repeat(68));

(async () => {
  await cek('pemulihan id dari nama berkas yang lossy', () => {
    assert.ok(parseNamaBerkas('session-6281234567890-12@s.whatsapp.net.json').varian.includes(JID));
    assert.ok(parseNamaBerkas('app-state-sync-key-AbCdEf12__34+56==.json').varian.includes(ID_APPSTATE));
    const sender = parseNamaBerkas('sender-key-120363012345678901@g.us--6281234-5@s.whatsapp.net.json');
    assert.ok(sender.varian.includes(ID_SENDER), `varian: ${JSON.stringify(sender.varian)}`);
    assert.equal(parseNamaBerkas('creds.json').kategori, 'creds');
    assert.equal(parseNamaBerkas('aneh.json').kategori, null);
  });

  const { folder, file } = await siapkanFolder();

  await cek('migrasi menulis creds + kunci ke database', async () => {
    const adapter = adapterMemori();
    const laporan = await migrasikan({ adapter, folder });
    assert.ok(adapter.isi.has('creds'), 'creds tidak tertulis');
    assert.ok(laporan.dokumen >= 6, `dokumen hanya ${laporan.dokumen}`);
    assert.deepEqual(laporan.takDikenal, []);
  });

  await cek('kredensial identik dengan folder asli', async () => {
    const adapter = adapterMemori();
    await migrasikan({ adapter, folder });
    const mongo = keMongo(adapter);
    const credsMongo = await mongo.muatCreds();
    assert.equal(j(credsMongo), j(file.state.creds));
  });

  await cek('semua kunci terbaca sama seperti dari folder (termasuk id sulit)', async () => {
    const adapter = adapterMemori();
    await migrasikan({ adapter, folder });
    const mongo = keMongo(adapter);
    const kasus = [
      ['pre-key', ['7']],
      ['session', [JID]],
      ['sender-key', [ID_SENDER]],
      ['sender-key-memory', [GRUP]],
      ['app-state-sync-version', [GRUP]],
    ];
    for (const [tipe, ids] of kasus) {
      const dariFolder = await file.state.keys.get(tipe, ids);
      const dariMongo = await mongo.state.keys.get(tipe, ids);
      for (const id of ids) {
        assert.ok(dariMongo[id], `${tipe}:${id} tidak ditemukan di Mongo`);
        assert.equal(j(dariMongo[id]), j(dariFolder[id]), `${tipe}:${id} beda isi`);
      }
    }
  });

  await cek('app-state-sync-key kembali sebagai objek proto (bukan objek biasa)', async () => {
    const adapter = adapterMemori();
    await migrasikan({ adapter, folder });
    const mongo = keMongo(adapter);
    const kunci = (await mongo.state.keys.get('app-state-sync-key', [ID_APPSTATE]))[ID_APPSTATE];
    assert.ok(kunci, 'kunci app-state tidak ada');
    assert.ok(kunci instanceof Baileys.proto.Message.AppStateSyncKeyData, 'bukan instance proto');
    assert.equal(kunci.fingerprint.rawId, 9);
    assert.equal(j(kunci), j(await file.state.keys.get('app-state-sync-key', [ID_APPSTATE]).then((r) => r[ID_APPSTATE])));
  });

  await cek('verifikasi baca-balik melaporkan cocok', async () => {
    const adapter = adapterMemori();
    await migrasikan({ adapter, folder });
    const v = await verifikasi({ adapter, folder, BufferJSON: Baileys.BufferJSON });
    assert.equal(v.credsCocok, true);
    assert.ok(v.kunciDiperiksa > 0, 'tidak ada kunci diperiksa');
    assert.equal(v.kunciCocok, v.kunciDiperiksa);
    assert.equal(v.urai, true);
  });

  await cek('dry-run tidak menulis apa pun', async () => {
    const adapter = adapterMemori();
    const laporan = await migrasikan({ adapter, folder, dryRun: true });
    assert.equal(adapter.isi.size, 0, 'dry-run menulis data');
    assert.ok(laporan.dokumen > 0, 'dry-run tidak melaporkan dokumen');
  });

  await cek('creds lama tidak ditimpa tanpa --timpa, ditimpa kalau --timpa', async () => {
    const adapter = adapterMemori();
    await adapter.simpan('creds', '{"lama":true}');
    const r1 = await migrasikan({ adapter, folder });
    assert.match(r1.creds, /DIPERTAHANKAN/);
    assert.equal(await adapter.ambil('creds'), '{"lama":true}');
    const r2 = await migrasikan({ adapter, folder, timpa: true });
    assert.equal(r2.creds, 'ditulis');
    assert.notEqual(await adapter.ambil('creds'), '{"lama":true}');
  });

  await cek('migrasi dua kali tidak menggandakan dokumen creds', async () => {
    const adapter = adapterMemori();
    await migrasikan({ adapter, folder });
    const jumlah1 = adapter.isi.size;
    await migrasikan({ adapter, folder, timpa: true });
    assert.equal(adapter.isi.size, jumlah1, 'jumlah dokumen berubah');
  });

  await cek('folder tidak ada → pesan jelas', async () => {
    const adapter = adapterMemori();
    await assert.rejects(() => migrasikan({ adapter, folder: path.join(os.tmpdir(), 'tidak-ada-xyz') }), /folder sesi tidak ditemukan/);
  });

  await cek('folder kosong → laporan jujur (creds tidak ada)', async () => {
    const kosong = tmp();
    try {
      const adapter = adapterMemori();
      const r = await migrasikan({ adapter, folder: kosong });
      assert.match(r.creds, /tidak ada/);
      assert.equal(r.dokumen, 0);
    } finally { fs.rmSync(kosong, { recursive: true, force: true }); }
  });

  fs.rmSync(folder, { recursive: true, force: true });
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
