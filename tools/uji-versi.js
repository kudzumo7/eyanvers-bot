'use strict';
/* ============================================================================
 * tools/uji-versi.js — /versi harus bisa diperiksa dari luar TANPA token,
 * tetapi tidak boleh membocorkan apa pun yang sensitif.
 *
 * Latar: `/health` di panel hanya `{ok:true}` (yang lengkap ada di
 * web/server.js), sehingga "commit sudah naik atau belum" tidak bisa
 * dibuktikan dari luar. Akibatnya dua hal pernah lolos tanpa ketahuan:
 * deploy tertinggal, dan folder `web/aset-vtuber/*.png` tidak ikut ter-deploy
 * karena `*.png` ada di .gitignore.
 *
 * Uji ini menyalakan panel pada port sementara lalu memeriksa:
 *   1. /versi menjawab 200 dan berbentuk JSON,
 *   2. memuat `versi`, `vtuberAset`, `bacaLokal`,
 *   3. TIDAK memuat nomor bot / kode pairing (data sensitif),
 *   4. rute panel lain tidak berubah: /health tetap {ok:true}.
 * ========================================================================== */
const assert = require('assert');
const http = require('http');

let lulus = 0, gagal = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) { gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 200)); }
}

function ambil(port, jalur, header) {
  return new Promise((selesai, gagal) => {
    const req = http.get({ host: '127.0.0.1', port, path: jalur, headers: header || {} }, (res) => {
      let isi = '';
      res.on('data', (c) => (isi += c));
      res.on('end', () => selesai({ kode: res.statusCode, isi }));
    });
    req.on('error', gagal);
    req.setTimeout(8000, () => { req.destroy(new Error('waktu habis')); });
  });
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI /versi — bukti deploy tanpa token, tanpa bocor data');
  console.log('='.repeat(70));

  const PORT = 8137;
  const NOMOR = '628111222333';
  /* Keadaan PRODUKSI ditirukan apa adanya: ada handler panel agent yang menelan
     hampir semua jalur (mengembalikan HTML), dan panel dikunci token. Percobaan
     pertama memasang /versi SETELAH handler panel — hasilnya di hosting /versi
     menjawab HTML halaman panel, bukan JSON. Karena itu di sini panel dibuat
     serakah (selalu true) dan token dipasang. */
  const page = require('../lib/statuspage').start({
    port: PORT,
    state: () => ({ connected: false, code: 'ABCD-1234', number: NOMOR, busy: false, error: '', magick: true }),
    requestCode: async () => {},
    token: 'token-uji-123',
    /* panel menelan semua jalur KECUALI /health — sama seperti panel-agent di
       produksi (kalau /health pun ditelan, healthcheck Railway ikut rusak) */
    panel: async (req, res, u) => {
      if (u.pathname === '/health') return false;
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html>panel</html>');
      return true;
    },
  });
  await new Promise((r) => setTimeout(r, 400));

  let v = null;
  await uji('1. /versi menjawab 200 dan JSON', async () => {
    v = await ambil(PORT, '/versi');
    assert.strictEqual(v.kode, 200, 'kode ' + v.kode);
    JSON.parse(v.isi); /* harus JSON sah */
  });

  await uji('2. /versi memuat versi + aset + pembaca gambar lokal', async () => {
    const d = JSON.parse(v.isi);
    assert.ok('versi' in d, 'harus ada kunci versi (boleh kosong di mesin lokal)');
    assert.ok('vtuberAset' in d, 'harus ada vtuberAset');
    assert.ok('bacaLokal' in d, 'harus ada bacaLokal');
  });

  await uji('3. /versi TIDAK memuat nomor bot / kode pairing', async () => {
    assert.ok(!v.isi.includes(NOMOR), 'nomor bot bocor di /versi');
    assert.ok(!v.isi.includes('ABCD-1234'), 'kode pairing bocor di /versi');
    assert.ok(!/token/i.test(v.isi), 'kata token tidak perlu ada di /versi');
  });

  await uji('4. /versi tetap JSON walau panel serakah & panel dikunci token', async () => {
    /* inti uji ini: urutan rute. /versi harus dilayani sebelum handler panel. */
    assert.ok(v.isi.trim().startsWith('{'), '/versi menjawab bukan JSON: ' + v.isi.slice(0, 60));
  });

  await uji('5. rute panel lain tetap terkunci token', async () => {
    const tanpa = await ambil(PORT, '/health');
    assert.strictEqual(tanpa.kode, 401, 'tanpa token harus 401, dapat ' + tanpa.kode);
    const pakai = await ambil(PORT, '/health', { 'x-status-token': 'token-uji-123' });
    assert.strictEqual(pakai.kode, 200);
    assert.deepStrictEqual(JSON.parse(pakai.isi), { ok: true });
  });

  try { page && page.server && page.server.close && page.server.close(); } catch (_) {}
  console.log('\nLULUS ' + lulus + ' · GAGAL ' + gagal);
  process.exit(gagal ? 1 : 0);
})();
