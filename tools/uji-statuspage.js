'use strict';
/* ============================================================================
 * UJI PANEL PAIRING (lib/statuspage.js)
 *
 *   node tools/uji-statuspage.js
 *
 * Halaman inilah yang dibuka di HP/PC untuk MEMINTA KODE PAIRING.
 * Yang dibuktikan (server sungguhan di port acak, permintaan sungguhan):
 *  1. GET / mengembalikan halaman berisi tombol "Minta kode"
 *  2. GET /api/status mengembalikan keadaan bot (nomor, kode, error)
 *  3. POST /api/request-code benar-benar memanggil fungsi peminta kode
 *  4. GET /health untuk pemantau uptime
 *  5. dengan STATUS_TOKEN: tanpa token → 401, token salah → 401, token benar → 200
 *     (penting: tanpa ini, siapa pun bisa meminta kode pairing bot)
 * ========================================================================== */
const assert = require('assert');
const http = require('http');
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

const { start } = require(path.join(AKAR, 'lib', 'statuspage'));

/* jalankan panel di port acak, kembalikan { port, tutup, state } */
async function jalankanPanel(opsi = {}) {
  const state = {
    connected: false, code: '', codeAt: 0, number: '6283179900300',
    busy: false, error: '', magick: true,
  };
  let permintaanKode = 0;
  const asli = console.log;
  console.log = () => {}; /* senyapkan [STATUS] selama uji */
  const port = 19000 + Math.floor(Math.random() * 1000);
  try {
    start({
      port,
      state: () => state,
      requestCode: async () => { permintaanKode += 1; state.code = 'ABCD-1234'; state.codeAt = Date.now(); },
      token: opsi.token,
    });
  } finally { console.log = asli; }
  await new Promise((r) => setTimeout(r, 250));
  return {
    port,
    state,
    dapatPermintaanKode: () => permintaanKode,
    tutup: () => new Promise((r) => { try { r(); } catch (_) { r(); } }),
    ambil: (jalur, opsiReq = {}) => new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port, path: jalur,
        method: opsiReq.method || 'GET', headers: opsiReq.headers || {},
      }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve({ status: res.statusCode, isi: data }));
      });
      req.on('error', reject);
      req.end();
    }),
  };
}

console.log('='.repeat(66));
console.log(' UJI PANEL PAIRING (lib/statuspage.js)');
console.log('='.repeat(66));

(async () => {
  const panel = await jalankanPanel();

  await cek('halaman utama memuat tombol "Minta kode" & instruksi pairing', async () => {
    const r = await panel.ambil('/');
    assert.equal(r.status, 200);
    assert.match(r.isi, /Minta kode/);
    assert.match(r.isi, /Tautkan dengan nomor telepon/);
    assert.match(r.isi, /Perangkat Tertaut/);
  });

  await cek('/api/status mengembalikan keadaan bot', async () => {
    const r = await panel.ambil('/api/status');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.isi);
    assert.equal(j.number, '6283179900300');
    assert.equal(j.connected, false);
    assert.equal(typeof j.age, 'number');
  });

  await cek('POST /api/request-code benar-benar meminta kode', async () => {
    const r = await panel.ambil('/api/request-code', { method: 'POST' });
    assert.equal(r.status, 200);
    assert.equal(panel.dapatPermintaanKode(), 1, 'permintaan kode tidak diteruskan');
    const j = JSON.parse(r.isi);
    assert.equal(j.code, 'ABCD-1234', 'kode tidak muncul di jawaban');
  });

  await cek('/health menjawab ok', async () => {
    const r = await panel.ambil('/health');
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.isi).ok, true);
  });

  const terkunci = await jalankanPanel({ token: 'rahasia-uji' });

  await cek('dengan STATUS_TOKEN: tanpa token → 401', async () => {
    const r = await terkunci.ambil('/api/status');
    assert.equal(r.status, 401, `status ${r.status}`);
    assert.match(r.isi, /perlu token/);
  });

  await cek('dengan STATUS_TOKEN: token salah → 401, kode tidak bisa diminta', async () => {
    const r = await terkunci.ambil('/api/request-code', { method: 'POST', headers: { 'x-status-token': 'salah' } });
    assert.equal(r.status, 401);
    assert.equal(terkunci.dapatPermintaanKode(), 0, 'kode tetap diminta walau token salah');
  });

  await cek('dengan STATUS_TOKEN: token benar → 200', async () => {
    const r = await terkunci.ambil('/api/status', { headers: { 'x-status-token': 'rahasia-uji' } });
    assert.equal(r.status, 200);
    const r2 = await terkunci.ambil('/api/request-code', { method: 'POST', headers: { 'x-status-token': 'rahasia-uji' } });
    assert.equal(r2.status, 200);
    assert.equal(terkunci.dapatPermintaanKode(), 1);
  });

  await cek('token lewat ?token= juga diterima (untuk buka di browser)', async () => {
    const r = await terkunci.ambil('/api/status?token=rahasia-uji');
    assert.equal(r.status, 200);
  });

  /* Halaman utama tetap dirender tanpa token supaya kotak isian token muncul */
  await cek('halaman utama tetap tampil saat terkunci (ada kotak token)', async () => {
    const r = await terkunci.ambil('/');
    assert.equal(r.status, 200);
    assert.match(r.isi, /STATUS_TOKEN/);
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
