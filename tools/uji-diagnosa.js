'use strict';
/* ============================================================================
 * UJI DIAGNOSA BOT (tools/diagnosa-bot.js)
 *
 *   node tools/uji-diagnosa.js
 *
 * Alat diagnosa hanya berguna kalau penilaiannya BENAR. Di sini setiap
 * kesimpulan dipancing dengan data tiruan, lalu keluaran alat diperiksa:
 *  1. bot sedang .mati            → harus disebut BLOCKER
 *  2. settings.public = false     → saat AGEN_SAJA aktif hanya PERHATIAN
 *                                   (chat biasa tetap dijawab agen)
 *  3. jejak koneksi segar         → harus "TERHUBUNG"
 *  4. tanpa sesi                  → harus "TIDAK ADA creds"
 *  5. tidak membocorkan kunci     → kunci privat tidak boleh tercetak
 *  6. cek jauh (tools/cek-jauh.js) membaca server hidup dengan benar, dan
 *     melaporkan "tidak menjawab" saat hostnya mati
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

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

const jalan = (env = {}) => {
  const r = spawnSync(process.execPath, [path.join('tools', 'diagnosa-bot.js'), ...(env.args || [])], {
    cwd: AKAR, encoding: 'utf8', timeout: 120000, stdio: 'pipe',
    env: {
      ...process.env, MONGODB_URI: '', SESI_MODE: 'berkas', ...env.env,
    },
  });
  return { kode: r.status == null ? 1 : r.status, keluaran: String(r.stdout || '') + String(r.stderr || '') };
};

/* versi tidak-blokir: dipakai saat server tiruan hidup di proses yang sama
   (spawnSync akan mengunci event loop sehingga server tiruan tak bisa menjawab) */
const jalankanAsync = (argv, env = {}) => new Promise((selesai) => {
  const anak = require('child_process').spawn(process.execPath, argv, {
    cwd: AKAR, env: { ...process.env, ...env },
  });
  let keluaran = '';
  anak.stdout.on('data', (d) => { keluaran += d; });
  anak.stderr.on('data', (d) => { keluaran += d; });
  anak.on('close', (kode) => selesai({ kode: kode == null ? 1 : kode, keluaran }));
});

/* jalankan skrip apa pun dari akar repo, kembalikan kode keluar + keluarannya */
const jalankan = (argv, env = {}) => {
  const r = spawnSync(process.execPath, argv, {
    cwd: AKAR, encoding: 'utf8', timeout: 120000, stdio: 'pipe',
    env: { ...process.env, ...env },
  });
  return { kode: r.status == null ? 1 : r.status, keluaran: String(r.stdout || '') + String(r.stderr || '') };
};

const buatDb = (setelan) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-diag-db-'));
  const berkas = path.join(dir, 'db.json');
  fs.writeFileSync(berkas, JSON.stringify({ settings: { public: true, ...setelan }, groups: {}, stats: {} }));
  return { dir, berkas };
};

console.log('='.repeat(66));
console.log(' UJI DIAGNOSA BOT');
console.log('='.repeat(66));

(async () => {
  const sesiKosong = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-diag-sesi-'));

  await cek('tanpa sesi → "TIDAK ADA creds" dan exit 1', () => {
    const { dir, berkas } = buatDb({ public: true, botMati: false });
    try {
      const r = jalan({ env: { SESSION_DIR: sesiKosong }, args: ['--db', berkas] });
      assert.match(r.keluaran, /TIDAK ADA/);
      assert.match(r.keluaran, /belum pernah pairing/);
      assert.equal(r.kode, 1, 'exit harus 1 saat ada blocker');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await cek('bot .mati → BLOCKER menyebut .mati / botMati', () => {
    const { dir, berkas } = buatDb({ public: true, botMati: true });
    try {
      const r = jalan({ env: { SESSION_DIR: sesiKosong }, args: ['--db', berkas] });
      assert.match(r.keluaran, /BLOCKER.*DIMATIKAN|DIMATIKAN.*\.mati/i);
      assert.match(r.keluaran, /status bot\s*: ⛔ MATI/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await cek('public=false → BLOCKER (penyebab "tidak ada respon")', () => {
    const { dir, berkas } = buatDb({ public: false, botMati: false });
    try {
      const r = jalan({ env: { SESSION_DIR: sesiKosong }, args: ['--db', berkas] });
      assert.match(r.keluaran, /Mode public = FALSE/);
      assert.match(r.keluaran, /diabaikan TANPA balasan/);
      assert.match(r.keluaran, /BLOCKER.*public/i);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await cek('jejak koneksi segar → "TERHUBUNG" dan tidak menyebut belum pairing', () => {
    const dirSesi = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-diag-sesi2-'));
    const { dir, berkas } = buatDb({ public: true, botMati: false });
    try {
      const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
      const creds = Baileys.initAuthCreds();
      creds.me = { id: '628777@s.whatsapp.net', name: 'Bot Uji' };
      fs.writeFileSync(path.join(dirSesi, 'creds.json'), JSON.stringify(creds, Baileys.BufferJSON.replacer));
      fs.writeFileSync(path.join(dirSesi, 'jejak.json'), JSON.stringify({
        terhubung: true, peristiwa: 'heartbeat', waktu: new Date().toISOString(),
        jid: '628777@s.whatsapp.net', mode: 'berkas',
      }));
      const r = jalan({ env: { SESSION_DIR: dirSesi }, args: ['--db', berkas] });
      assert.match(r.keluaran, /TERHUBUNG/);
      assert.match(r.keluaran, /628777@s\.whatsapp\.net/);
      assert.ok(!/belum pernah pairing/.test(r.keluaran), 'masih bilang belum pairing padahal creds ada');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(dirSesi, { recursive: true, force: true });
    }
  });

  await cek('kunci privat tidak ikut tercetak', () => {
    const dirSesi = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-diag-sesi3-'));
    const { dir, berkas } = buatDb({ public: true, botMati: false });
    try {
      const Baileys = require(path.join(__dirname, 'tenang')).requireTenang('@whiskeysockets/baileys');
      const creds = Baileys.initAuthCreds();
      creds.me = { id: '628888@s.whatsapp.net', name: 'Rahasia' };
      fs.writeFileSync(path.join(dirSesi, 'creds.json'), JSON.stringify(creds, Baileys.BufferJSON.replacer));
      const potongan = Buffer.from(creds.noiseKey.private).toString('base64').slice(0, 12);
      const r = jalan({ env: { SESSION_DIR: dirSesi }, args: ['--db', berkas] });
      assert.ok(!r.keluaran.includes(potongan), 'kunci privat tercetak!');
      assert.ok(!/noiseKey|advSecretKey|signedIdentityKey/.test(r.keluaran), 'nama kunci privat tercetak');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(dirSesi, { recursive: true, force: true });
    }
  });

  await cek('menjelaskan aturan penting: prefix vs chat biasa', () => {
    const { dir, berkas } = buatDb({ public: true, botMati: false });
    try {
      const r = jalan({ env: { SESSION_DIR: sesiKosong }, args: ['--db', berkas] });
      assert.match(r.keluaran, /prefix/i);
      assert.match(r.keluaran, /\.ping/);
      assert.match(r.keluaran, /\.hermes/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(sesiKosong, { recursive: true, force: true });
    }
  });

  await cek('cek jauh: server hidup & belum tersambung dilaporkan apa adanya', async () => {
    const http = require('http');
    const server = http.createServer((req, res) => {
      const jalur = String(req.url || '/').split('?')[0];
      res.setHeader('content-type', 'application/json');
      if (jalur === '/health') return res.end('{"ok":true}');
      if (jalur === '/api/status') {
        return res.end(JSON.stringify({ connected: false, code: 'ABCD-EFGH', number: '628111', busy: false, error: '', age: 3 }));
      }
      if (jalur === '/api/agent/status') {
        return res.end(JSON.stringify({ agent: { aktif: true, modelSiap: 3, modelTotal: 15 }, penyedia: [{ nama: 'groq', kunci: true }] }));
      }
      res.statusCode = 404;
      res.end('{}');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
      const r = await jalankanAsync(['tools/cek-jauh.js', 'http://127.0.0.1:' + port]);
      assert.match(r.keluaran, /PROSES\s*: hidup/, 'proses hidup tidak dilaporkan');
      assert.match(r.keluaran, /WHATSAPP\s*: BELUM TERHUBUNG/, 'keadaan belum tersambung tidak dilaporkan');
      assert.match(r.keluaran, /ABCD-EFGH/, 'kode pairing tidak ditampilkan');
      assert.match(r.keluaran, /3\/15 model siap/, 'keadaan AI tidak terbaca');
      assert.match(r.keluaran, /BELUM tersambung/, 'kesimpulan akhir tidak menyebut pairing');
    } finally {
      server.close();
    }
  });

  await cek('cek jauh: host mati → "TIDAK MENJAWAB" dan saran memeriksa log', () => {
    const r = jalankan(['tools/cek-jauh.js', 'http://127.0.0.1:9']);
    assert.match(r.keluaran, /TIDAK MENJAWAB/, 'kegagalan sambung tidak dilaporkan');
    assert.match(r.keluaran, /log/, 'tidak menyarankan memeriksa log');
    assert.notStrictEqual(r.kode, 0, 'kode keluar seharusnya bukan 0');
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
