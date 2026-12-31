'use strict';
/* ============================================================================
 * UJI PANEL & KUNCI — jalur masuk web tanpa dashboard hosting.
 *
 * Yang diuji (semua sungguhan, tanpa menebak):
 *   1. kunci dari WhatsApp tersimpan di folder tahan-restart, berlaku langsung
 *      ke objek config yang sudah dimuat (bukan cuma process.env)
 *   2. kunci tidak pernah tampil utuh (selalu tersamar)
 *   3. sandi panel: ditolak kalau terlalu pendek, berlaku setelah disimpan
 *   4. tautan `login`: sekali pakai, hangus setelah dipakai
 *   5. server web: /masuk menukar token jadi cookie, /avatar jadi terbuka,
 *      token yang sama tidak bisa dipakai dua kali, token ngawur ditolak 401
 *   6. perintah pemilik: hanya di chat pribadi; `kunci`, `sandi`, `login` jalan
 *
 * Jalankan: node tools/uji-panel.js
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-panel-'));
const SESI = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-sesi-'));
process.env.DATA_DIR = DATA;
process.env.SESSION_DIR = SESI;
process.env.DASHBOARD_USER = 'owner';
process.env.DASHBOARD_PASS = 'sandi-awal-123';
process.env.PANEL_URL = 'https://contoh.up.railway.app';

let lulus = 0; let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

const kunci = require('../lib/kunci-runtime');
const pemilik = require('../lib/perintah-pemilik');

const KUNCI_UJI = 'AIzaContohKunciUji0123456789abcdef';

function ambil(port, jalur, opsi = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: jalur, method: opsi.method || 'GET', headers: opsi.headers || {} }, (res) => {
      let isi = '';
      res.on('data', (d) => { isi += d; });
      res.on('end', () => resolve({ kode: res.statusCode, kepala: res.headers, isi }));
    });
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  /* ---------- 1. kunci ---------- */
  await cek('1. kunci gemini tersimpan & berlaku langsung ke config', async () => {
    const cfg = require('../config');
    const hasil = kunci.simpanKunci('gemini', KUNCI_UJI);
    assert.ok(hasil.ok, 'simpanKunci gagal: ' + hasil.alasan);
    assert.strictEqual(process.env.GEMINI_API_KEY, KUNCI_UJI);
    assert.deepStrictEqual(cfg.ai.geminiKeys, [KUNCI_UJI], 'config tidak ikut berubah (butuh restart)');
    assert.ok(fs.existsSync(kunci.berkasKunci()), 'berkas kunci tidak dibuat');
    assert.ok(!fs.readFileSync(kunci.berkasKunci(), 'utf8').includes('bukan-kunci'), 'isi berkas aneh');
  });

  await cek('2. kunci selalu tersamar, tidak pernah utuh', async () => {
    const s = kunci.status().kunci.gemini;
    assert.ok(s.terisi);
    assert.ok(!s.samar.includes(KUNCI_UJI), 'kunci tampil utuh!');
    assert.match(s.samar, /…/);
    assert.strictEqual(s.dari, 'berkas');
  });

  await cek('3. kunci terlalu pendek ditolak', async () => {
    const hasil = kunci.simpanKunci('gemini', 'pendek');
    assert.strictEqual(hasil.ok, false);
    assert.ok(fs.readFileSync(kunci.berkasKunci(), 'utf8').includes(KUNCI_UJI), 'kunci lama malah hilang');
  });

  /* ---------- 4. sandi ---------- */
  await cek('4. sandi panel: pendek ditolak, yang sah berlaku', async () => {
    assert.strictEqual(kunci.simpanSandi('123').ok, false);
    const hasil = kunci.simpanSandi('sandi-baru-456');
    assert.ok(hasil.ok, hasil.alasan);
    assert.strictEqual(process.env.DASHBOARD_PASS, 'sandi-baru-456');
    const st = kunci.status().panel;
    assert.ok(st.loginAktif);
    assert.strictEqual(st.sandiDari, 'berkas');
  });

  /* ---------- 5. tautan sekali pakai ---------- */
  await cek('5. tautan login hanya berlaku sekali', async () => {
    const { token } = kunci.buatSekali(10);
    assert.strictEqual(kunci.periksaSekali(token), true, 'token sah malah ditolak');
    assert.strictEqual(kunci.periksaSekali(token), false, 'token masih bisa dipakai dua kali');
    assert.strictEqual(kunci.periksaSekali('ngawur'), false);
  });

  /* ---------- 6. perintah pemilik ---------- */
  const balasan = [];
  const kirimUji = { teks: async (t) => { balasan.push(String(t)); } };

  await cek('6a. `kunci gemini <KEY>` dari owner menyimpan', async () => {
    balasan.length = 0;
    const ditangani = await pemilik.tangani({ teks: 'kunci gemini ' + KUNCI_UJI, pribadi: true, kirim: kirimUji });
    assert.ok(ditangani, 'perintah tidak dikenali');
    assert.match(balasan.join('\n'), /tersimpan/);
    assert.ok(!balasan.join('\n').includes(KUNCI_UJI), 'kunci bocor ke balasan WhatsApp!');
  });

  await cek('6b. `kunci` menampilkan keadaan tanpa membocorkan isi', async () => {
    balasan.length = 0;
    assert.ok(await pemilik.tangani({ teks: 'kunci', pribadi: true, kirim: kirimUji }));
    const t = balasan.join('\n');
    assert.match(t, /gemini/);
    assert.ok(!t.includes(KUNCI_UJI), 'kunci bocor di ringkasan');
  });

  await cek('6c. `sandi` mengganti sandi panel', async () => {
    balasan.length = 0;
    assert.ok(await pemilik.tangani({ teks: 'sandi sandi-dari-wa-789', pribadi: true, kirim: kirimUji }));
    assert.strictEqual(process.env.DASHBOARD_PASS, 'sandi-dari-wa-789');
    assert.match(balasan.join('\n'), /Sandi panel diganti/);
  });

  await cek('6d. `login` memberi tautan /masuk bertoken', async () => {
    balasan.length = 0;
    assert.ok(await pemilik.tangani({ teks: 'login', pribadi: true, kirim: kirimUji }));
    assert.match(balasan.join('\n'), /\/masuk\?token=/);
  });

  await cek('6e. di grup & pesan biasa TIDAK dicegat', async () => {
    assert.strictEqual(await pemilik.tangani({ teks: 'kunci gemini x', pribadi: false, kirim: kirimUji }), false);
    assert.strictEqual(await pemilik.tangani({ teks: 'halo bot', pribadi: true, kirim: kirimUji }), false);
  });

  /* ---------- 7. server web sungguhan ---------- */
  const PORT = 8877;
  const anak = spawn(process.execPath, [path.join(__dirname, '..', 'web', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR: DATA, SESSION_DIR: SESI,
      DASHBOARD_USER: 'owner', DASHBOARD_PASS: 'sandi-dari-wa-789',
      HOSTING: '0', BOT_AUTOSTART: '0', STATUS_PANEL: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logServer = '';
  anak.stdout.on('data', (d) => { logServer += d.toString(); });
  anak.stderr.on('data', (d) => { logServer += d.toString(); });

  const siap = await new Promise((resolve) => {
    const batas = Date.now() + 20000;
    const cek_ = async () => {
      try { await ambil(PORT, '/health'); return resolve(true); }
      catch (_) {
        if (Date.now() > batas) return resolve(false);
        setTimeout(cek_, 250);
      }
    };
    cek_();
  });

  await cek('7a. server web hidup', async () => {
    assert.ok(siap, 'server tidak menyala: ' + logServer.slice(-300));
  });

  if (siap) {
    await cek('7b. /avatar tanpa kredensial ditolak 401', async () => {
      const r = await ambil(PORT, '/avatar');
      assert.strictEqual(r.kode, 401);
    });

    await cek('7c. /masuk dengan token ngawur ditolak 401', async () => {
      const r = await ambil(PORT, '/masuk?token=ngawur');
      assert.strictEqual(r.kode, 401);
      assert.match(r.isi, /tidak berlaku/);
    });

    const { token } = kunci.buatSekali(10);
    let cookie = '';
    await cek('7d. /masuk menukar token jadi cookie & mengalihkan', async () => {
      const r = await ambil(PORT, '/masuk?token=' + encodeURIComponent(token));
      assert.strictEqual(r.kode, 302, 'kode: ' + r.kode + ' · ' + String(r.isi).slice(0, 120));
      const set = String(r.kepala['set-cookie'] || '');
      assert.match(set, /sesi=/);
      cookie = set.split(';')[0];
    });

    await cek('7e. cookie itu membuka /avatar', async () => {
      const r = await ambil(PORT, '/avatar', { headers: { Cookie: cookie } });
      assert.strictEqual(r.kode, 200, 'kode: ' + r.kode);
      assert.match(r.isi, /three|avatar|vrm/i, 'halaman avatar aneh');
    });

    await cek('7f. token yang sama hangus setelah dipakai', async () => {
      const r = await ambil(PORT, '/masuk?token=' + encodeURIComponent(token));
      assert.strictEqual(r.kode, 401);
    });

    await cek('7g. sandi panel (Basic Auth) tetap berlaku', async () => {
      const auth = 'Basic ' + Buffer.from('owner:sandi-dari-wa-789').toString('base64');
      const r = await ambil(PORT, '/avatar', { headers: { Authorization: auth } });
      assert.strictEqual(r.kode, 200);
    });

    await cek('7h. /health melaporkan kunci tersamar, bukan isinya', async () => {
      const r = await ambil(PORT, '/health');
      assert.strictEqual(r.kode, 200);
      assert.ok(!r.isi.includes(KUNCI_UJI), '/health membocorkan kunci!');
    });
  }

  try { anak.kill('SIGKILL'); } catch (_) {}
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(SESI, { recursive: true, force: true }); } catch (_) {}

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
