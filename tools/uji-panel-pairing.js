'use strict';
/* ============================================================================
 * UJI HALAMAN PAIRING WEB (/pair) — lib/panel-pairing.js + web/server.js
 *
 *   node tools/uji-panel-pairing.js
 *
 * Menguji dengan SERVER SUNGGUHAN (bukan tiruan): server dijalankan di port
 * acak dengan password dashboard + PAIR_TOKEN, lalu diperiksa lewat HTTP.
 * `PAIR_UJI=1` membuat /api/pair mengembalikan kode palsu tanpa membuka
 * koneksi WhatsApp — jadi uji ini tidak memakai nomor sungguhan.
 *
 *  1. /pair terbuka TANPA Basic Auth (bisa dibuka dari HP)
 *  2. dashboard / tetap 401 tanpa password (halaman publik tidak membuka admin)
 *  3. API pairing: 401 tanpa token, 401 token salah, 200 token benar (header & ?token=)
 *  4. nomor tidak valid ditolak 400, nomor valid menghasilkan kode (mode uji)
 *  5. reset sesi lewat token berhasil
 *  6. /health tetap publik
 *  7. nomor disisipkan ke HTML dengan aman (anti-XSS)
 *  8. urutan token: PAIR_TOKEN → STATUS_TOKEN → DASHBOARD_PASS
 * ========================================================================== */
const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) { gagal += 1; console.log(`❌ ${nama} — ${e.message}`); }
};

const { htmlPairing, tokenPairing, buatPanelPairing } = require(path.join(AKAR, 'lib', 'panel-pairing'));

const PORT = 18000 + Math.floor(Math.random() * 900);
const SANDI = 'rahasia-dashboard-123';
const TOKEN = 'pair-token-uji-999';
const SESI = fs.mkdtempSync(path.join(os.tmpdir(), 'sesi-uji-'));
const DASAR = `http://127.0.0.1:${PORT}`;

console.log('='.repeat(70));
console.log(` UJI HALAMAN PAIRING WEB (port ${PORT})`);
console.log('='.repeat(70));

(async () => {
  const anak = spawn(process.execPath, ['web/server.js'], {
    cwd: AKAR,
    env: {
      ...process.env,
      PORT: String(PORT),
      DASHBOARD_USER: 'admin',
      DASHBOARD_PASS: SANDI,
      PAIR_TOKEN: TOKEN,
      PAIR_UJI: '1',
      SESSION_DIR: SESI,
      BOT_AUTOSTART: '0',
    },
    stdio: 'ignore',
  });

  const tungguSiap = async () => {
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(`${DASAR}/health`); if (r.ok) return true; } catch (_) {}
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('server tidak pernah siap');
  };
  await tungguSiap();

  const ambil = (jalur, opsi = {}) => fetch(DASAR + jalur, opsi);

  await cek('/pair terbuka TANPA Basic Auth (bisa dibuka dari HP)', async () => {
    const r = await ambil('/pair');
    assert.equal(r.status, 200);
    const html = await r.text();
    for (const harus of ['Tautkan WhatsApp', 'id="nomor"', 'Buat Kode Pairing',
      'Perangkat tertaut', 'Tautkan dengan nomor telepon', 'Reset sesi']) {
      assert.ok(html.includes(harus), `isi halaman tidak memuat: ${harus}`);
    }
    assert.ok(/name="viewport"/.test(html), 'halaman tidak mobile-friendly');
  });

  await cek('token tidak tertinggal di address bar (history.replaceState)', async () => {
    const html = await (await ambil('/pair?token=' + TOKEN)).text();
    assert.ok(html.includes('history.replaceState'), 'token akan tertinggal di URL');
    assert.ok(html.includes("localStorage.getItem('pair_token')"), 'token tidak disimpan lokal');
  });

  await cek('dashboard / tetap 401 tanpa password (admin tidak terbuka)', async () => {
    assert.equal((await ambil('/')).status, 401);
    assert.equal((await ambil('/api/config')).status, 401);
  });

  await cek('/api/pair/status: 401 tanpa token, 401 token salah', async () => {
    assert.equal((await ambil('/api/pair/status')).status, 401);
    assert.equal((await ambil('/api/pair/status', { headers: { 'x-pair-token': 'salah' } })).status, 401);
  });

  await cek('/api/pair/status: 200 dengan header x-pair-token & dengan ?token=', async () => {
    const a = await ambil('/api/pair/status', { headers: { 'x-pair-token': TOKEN } });
    assert.equal(a.status, 200);
    const j = await a.json();
    assert.ok(typeof j.phase === 'string', 'fase tidak ada');
    assert.equal(j.linked, false);
    const b = await ambil('/api/pair/status?token=' + TOKEN);
    assert.equal(b.status, 200);
  });

  await cek('POST /api/pair tanpa token → 401 (kode pairing tidak bocor)', async () => {
    const r = await ambil('/api/pair', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: '6281234567890' }),
    });
    assert.equal(r.status, 401);
    const teks = await r.text();
    assert.ok(!/KODE|UJIK/.test(teks), 'respons 401 memuat kode');
  });

  await cek('nomor tidak valid → 400 dengan pesan jelas', async () => {
    const r = await ambil('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pair-token': TOKEN },
      body: JSON.stringify({ number: '123' }),
    });
    assert.equal(r.status, 400);
    const j = await r.json();
    assert.equal(j.ok, false);
    assert.match(String(j.message), /Nomor tidak valid/i);
  });

  await cek('nomor valid + token → kode dikembalikan (mode uji, tanpa WhatsApp)', async () => {
    const r = await ambil('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pair-token': TOKEN },
      body: JSON.stringify({ number: '6281234567890' }),
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.match(j.code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'format kode bukan XXXX-XXXX');
    assert.equal(j.uji, true);
    /* status setelahnya harus menampilkan kode itu juga */
    const st = await (await ambil('/api/pair/status', { headers: { 'x-pair-token': TOKEN } })).json();
    assert.equal(st.code, j.code);
    assert.equal(st.phase, 'menunggu-tautan');
  });

  await cek('reset sesi lewat token berhasil', async () => {
    const r = await ambil('/api/reset-session', { method: 'POST', headers: { 'x-pair-token': TOKEN } });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    const st = await (await ambil('/api/pair/status', { headers: { 'x-pair-token': TOKEN } })).json();
    assert.equal(st.phase, 'idle');
  });

  await cek('reset sesi tanpa token → 401', async () => {
    assert.equal((await ambil('/api/reset-session', { method: 'POST' })).status, 401);
  });

  await cek('/health tetap publik (healthcheck hosting)', async () => {
    const r = await ambil('/health');
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
  });

  await cek('nomor disisipkan dengan aman (anti-XSS)', async () => {
    const jahat = '"><script>alert(1)</script>';
    const html = htmlPairing({ nomor: jahat, adaToken: true });
    assert.ok(!html.includes('<script>alert(1)</script>'), 'HTML tidak di-escape');
    assert.ok(html.includes('&quot;&gt;&lt;script&gt;'), 'escape tidak sesuai harapan');
  });

  await cek('urutan token: PAIR_TOKEN → STATUS_TOKEN → DASHBOARD_PASS', async () => {
    assert.equal(tokenPairing({ PAIR_TOKEN: 'a', STATUS_TOKEN: 'b', DASHBOARD_PASS: 'c' }), 'a');
    assert.equal(tokenPairing({ STATUS_TOKEN: 'b', DASHBOARD_PASS: 'c' }), 'b');
    assert.equal(tokenPairing({ DASHBOARD_PASS: 'c' }), 'c');
    assert.equal(tokenPairing({}), '');
  });

  await cek('panel hanya menangani GET /pair (rute lain dilewatkan)', async () => {
    const p = buatPanelPairing({ env: { PAIR_TOKEN: 'x' } });
    const pura = (metode, jalur) => {
      const res = { writeHead() {}, end() {} };
      return p({ method: metode, url: jalur, headers: {} }, res, new URL(jalur, 'http://x'));
    };
    assert.equal(pura('GET', '/'), false);
    assert.equal(pura('GET', '/api/pair/status'), false);
    assert.equal(pura('POST', '/pair'), false);
    assert.equal(pura('GET', '/pair'), true);
    assert.equal(pura('GET', '/tautkan'), true);
  });

  try { anak.kill('SIGKILL'); } catch (_) {}
  try { fs.rmSync(SESI, { recursive: true, force: true }); } catch (_) {}
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
