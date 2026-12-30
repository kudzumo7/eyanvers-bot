'use strict';
/* ============================================================================
 * UJI JEJAK — membuktikan "bot terhubung" bisa dibuktikan, bukan diklaim
 *
 *   node tools/uji-jejak.js
 *
 * Yang diuji:
 *  1. jejak ditulis & dibaca kembali utuh (tanpa kunci rahasia di dalamnya)
 *  2. penilaian jejak: TERHUBUNG / TIDAK PASTI (basi) / TERPUTUS / TIDAK ADA BUKTI
 *  3. mode folder: jejak benar-benar jadi berkas `jejak.json`, dan siapkanSesi
 *     menyediakan `jejak` untuk index.js
 *  4. CLI `status-sesi.js`: keluar 0 + "TERHUBUNG" saat jejak segar;
 *     keluar 1 saat tidak ada bukti; keluar 1 saat jejak basi
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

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

const { buatJejak, nilaiJejak, siapkanSesi } = require(path.join(AKAR, 'lib', 'sesi'));
const { adapterMemori } = require(path.join(AKAR, 'lib', 'sesi-mongo'));

const jalankanStatus = (env) => {
  try {
    const keluaran = execFileSync(process.execPath, [path.join('tools', 'status-sesi.js')], {
      cwd: AKAR, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...env },
    });
    return { kode: 0, keluaran };
  } catch (e) {
    return { kode: e.status == null ? 1 : e.status, keluaran: String(e.stdout || '') + String(e.stderr || '') };
  }
};

(async () => {
  console.log('='.repeat(66));
  console.log(' UJI JEJAK (bukti koneksi WhatsApp)');
  console.log('='.repeat(66));

  await cek('jejak ditulis & dibaca utuh, tanpa kunci rahasia', async () => {
    const adapter = adapterMemori();
    const jejak = buatJejak({ simpan: adapter.simpan, ambil: adapter.ambil });
    const ditulis = await jejak.tulis({
      terhubung: true, peristiwa: 'terhubung',
      jid: '628111@s.whatsapp.net', nama: 'Eyan', mode: 'mongo', uptimeDetik: 12.7,
      /* kunci rahasia yang TIDAK boleh ikut tersimpan */
      noiseKey: { private: 'RAHASIA' }, signedIdentityKey: { private: 'RAHASIA' },
    });
    const dibaca = await jejak.baca();
    assert.deepEqual(dibaca, ditulis);
    assert.equal(dibaca.uptimeDetik, 13);
    const teks = adapter.isi.get('jejak');
    assert.ok(!/RAHASIA/.test(teks), 'kunci rahasia ikut tersimpan di jejak');
  });

  await cek('penilaian: jejak segar → TERHUBUNG', () => {
    const n = nilaiJejak({ terhubung: true, waktu: new Date().toISOString() });
    assert.equal(n.status, 'TERHUBUNG');
  });

  await cek('penilaian: jejak basi 20 menit → TIDAK PASTI (bukan TERHUBUNG)', () => {
    const n = nilaiJejak({ terhubung: true, waktu: new Date(Date.now() - 20 * 60000).toISOString() });
    assert.equal(n.status, 'TIDAK PASTI');
    assert.match(n.pesan, /heartbeat berhenti/);
  });

  await cek('penilaian: terputus & tanpa jejak', () => {
    assert.equal(nilaiJejak({ terhubung: false, kode: 428, waktu: new Date().toISOString() }).status, 'TERPUTUS');
    assert.equal(nilaiJejak(null).status, 'TIDAK ADA BUKTI');
  });

  await cek('mode folder: jejak jadi berkas jejak.json dan dipakai siapkanSesi', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-jejak-'));
    const lama = process.env.SESI_MODE;
    process.env.SESI_MODE = 'berkas';
    try {
      const sesi = await siapkanSesi({ sessionDir: folder, mongoUri: '' }, { punyaPaketMongo: false });
      assert.ok(sesi.jejak, 'siapkanSesi tidak menyediakan jejak');
      await sesi.jejak.tulis({ terhubung: true, peristiwa: 'terhubung', jid: '628222@s.whatsapp.net', mode: sesi.jenis });
      const berkas = path.join(folder, 'jejak.json');
      assert.ok(fs.existsSync(berkas), 'jejak.json tidak ditulis');
      const dibaca = await sesi.jejak.baca();
      assert.equal(dibaca.jid, '628222@s.whatsapp.net');
      await sesi.hapusSesi();
      assert.ok(!fs.existsSync(berkas), 'hapusSesi tidak membersihkan jejak');
    } finally {
      if (lama == null) delete process.env.SESI_MODE; else process.env.SESI_MODE = lama;
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  await cek('CLI status:sesi → exit 0 & TERHUBUNG saat jejak segar', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-status-'));
    try {
      const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
      const creds = Baileys.initAuthCreds();
      creds.me = { id: '628333:7@s.whatsapp.net', name: 'Bot Uji' };
      creds.registered = true;
      fs.writeFileSync(path.join(folder, 'creds.json'), JSON.stringify(creds, Baileys.BufferJSON.replacer));
      fs.writeFileSync(path.join(folder, 'jejak.json'), JSON.stringify({
        terhubung: true, peristiwa: 'terhubung', waktu: new Date().toISOString(),
        jid: '628333:7@s.whatsapp.net', nama: 'Bot Uji', mode: 'berkas', uptimeDetik: 120,
      }));
      const r = jalankanStatus({ SESSION_DIR: folder, SESI_MODE: 'berkas', MONGODB_URI: '' });
      assert.equal(r.kode, 0, `exit ${r.kode}: ${r.keluaran.slice(-200)}`);
      assert.match(r.keluaran, /TERHUBUNG/);
      assert.match(r.keluaran, /628333:7@s\.whatsapp\.net/);
      assert.match(r.keluaran, /Bot Uji/);
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });

  await cek('CLI status:sesi → exit 1 saat jejak basi', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-status-'));
    try {
      fs.writeFileSync(path.join(folder, 'jejak.json'), JSON.stringify({
        terhubung: true, peristiwa: 'heartbeat', waktu: new Date(Date.now() - 3600e3).toISOString(), mode: 'berkas',
      }));
      const r = jalankanStatus({ SESSION_DIR: folder, SESI_MODE: 'berkas', MONGODB_URI: '' });
      assert.equal(r.kode, 1);
      assert.match(r.keluaran, /TIDAK PASTI/);
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });

  await cek('CLI status:sesi → exit 1 tanpa creds & tanpa jejak', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-status-'));
    try {
      const r = jalankanStatus({ SESSION_DIR: folder, SESI_MODE: 'berkas', MONGODB_URI: '' });
      assert.equal(r.kode, 1);
      assert.match(r.keluaran, /BELUM ADA BUKTI/);
      assert.match(r.keluaran, /belum pernah pairing/);
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });

  await cek('status:sesi tidak mencetak kunci rahasia', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-status-'));
    try {
      const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
      const creds = Baileys.initAuthCreds();
      creds.me = { id: '628444@s.whatsapp.net', name: 'Rahasia?' };
      fs.writeFileSync(path.join(folder, 'creds.json'), JSON.stringify(creds, Baileys.BufferJSON.replacer));
      fs.writeFileSync(path.join(folder, 'jejak.json'), JSON.stringify({ terhubung: true, waktu: new Date().toISOString() }));
      const r = jalankanStatus({ SESSION_DIR: folder, SESI_MODE: 'berkas', MONGODB_URI: '' });
      const privat = Buffer.from(creds.noiseKey.private).toString('base64').slice(0, 12);
      assert.ok(!r.keluaran.includes(privat), 'kunci privat ikut tercetak');
      assert.ok(!/noiseKey|signedIdentityKey|advSecretKey/.test(r.keluaran), 'nama kunci privat ikut tercetak');
    } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
