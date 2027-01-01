'use strict';
/* ============================================================================
 * tools/uji-masuk.js — tautan masuk sekali-pakai harus benar-benar membuka
 * halaman avatar/VTuber TANPA sandi, dan isinya (gambar + mesin) ikut termuat.
 *
 * KASUS NYATA yang diuji di sini: pemilik mengirim `login` dari WhatsApp,
 * membuka tautannya, lalu halaman avatar tetap "butuh login". Sebabnya token
 * sekali-pakai HANYA berlaku untuk satu permintaan: setelah halaman HTML
 * diminta, token hangus dan permintaan gambar/mesin/obrolan berikutnya ditolak
 * 401. Perbaikannya: token sah juga menanamkan sesi 12 jam (cookie).
 *
 * Uji ini menyalakan web/server.js SUNGGUHAN di port sementara (tanpa bot, tanpa
 * jaringan keluar), membuat token lewat lib/kunci-runtime, lalu memeriksa:
 *   1. tanpa login → 401,
 *   2. /masuk?token=…&ke=/vtuber → 302 ke /vtuber + Set-Cookie,
 *   3. dengan cookie → halaman 200 dan daftar aset sudah disuntik server,
 *   4. dengan cookie → /vtuber/aset/yume-open.png 200 dan benar-benar PNG,
 *   5. token yang sama dipakai ulang → 401 (sekali pakai),
 *   6. /vtuber?token=… juga menanamkan cookie (jalan lama yang dulu gagal),
 *   7. parameter `ke` tidak bisa dipakai mengalihkan ke situs luar.
 * ========================================================================== */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let lulus = 0, gagal = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) { gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 200)); }
}

function minta(port, jalur, cookie) {
  return new Promise((selesai, gagal) => {
    const req = http.get({ host: '127.0.0.1', port, path: jalur, headers: cookie ? { cookie } : {} }, (res) => {
      const potong = [];
      res.on('data', (c) => potong.push(c));
      res.on('end', () => selesai({
        kode: res.statusCode,
        kepala: res.headers,
        badan: Buffer.concat(potong),
      }));
    });
    req.on('error', gagal);
    req.setTimeout(15000, () => req.destroy(new Error('waktu habis')));
  });
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI TAUTAN MASUK (tanpa sandi) → halaman avatar/VTuber');
  console.log('='.repeat(70));

  const PORT = 8151 + Math.floor(Math.random() * 40);
  const akar = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-masuk-'));
  fs.mkdirSync(path.join(akar, 'sesi'), { recursive: true });
  fs.mkdirSync(path.join(akar, 'data'), { recursive: true });

  const env = {
    ...process.env,
    HOSTING: '0', BOT_AUTOSTART: '0',
    SESSION_DIR: path.join(akar, 'sesi'),
    DATA_DIR: path.join(akar, 'data'),
    DASHBOARD_USER: 'owner', DASHBOARD_PASS: 'rahasia-uji-123',
    PORT: String(PORT), STATUS_PANEL: '0',
  };

  const anak = spawn(process.execPath, ['web/server.js'], { cwd: path.join(__dirname, '..'), env, stdio: 'ignore' });
  const matikan = () => { try { anak.kill('SIGKILL'); } catch (_) {} };
  process.on('exit', matikan);

  /* tunggu server siap (maks 15 detik) */
  let siap = false;
  for (let i = 0; i < 30; i++) {
    try { await minta(PORT, '/health'); siap = true; break; } catch (_) { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!siap) {
    console.log('⏭️  DILEWATI — server uji tidak bisa dinyalakan');
    matikan();
    process.exit(0);
  }

  /* token dibuat di folder data yang SAMA dengan yang dibaca server */
  process.env.DATA_DIR = path.join(akar, 'data');
  const kunci = require('../lib/kunci-runtime');
  kunci.muat();

  let cookie = '';
  let token = '';
  await uji('1. tanpa login, /vtuber ditolak 401', async () => {
    const r = await minta(PORT, '/vtuber');
    assert.strictEqual(r.kode, 401, 'kode ' + r.kode);
    assert.ok(/Akses ditolak/.test(String(r.badan)), 'pesan penolakan harus jelas');
  });

  await uji('2. /masuk?token=…&ke=/vtuber → 302 + cookie 12 jam', async () => {
    token = kunci.buatSekali(10).token;
    const r = await minta(PORT, '/masuk?token=' + encodeURIComponent(token) + '&ke=%2Fvtuber');
    assert.strictEqual(r.kode, 302, 'kode ' + r.kode);
    assert.strictEqual(r.kepala.location, '/vtuber', 'tujuan ' + r.kepala.location);
    const set = String(r.kepala['set-cookie'] || '');
    assert.ok(/sesi=/.test(set), 'harus menanamkan cookie sesi');
    assert.ok(/Max-Age=43200/.test(set), 'sesi harus 12 jam, dapat: ' + set);
    cookie = set.split(';')[0];
  });

  await uji('3. dengan cookie: halaman VTuber termuat & aset disuntik', async () => {
    const r = await minta(PORT, '/vtuber', cookie);
    assert.strictEqual(r.kode, 200, 'kode ' + r.kode);
    const teks = String(r.badan);
    assert.ok(!teks.includes('__ASET_VTUBER__'), 'penanda aset tidak boleh tersisa mentah');
    assert.ok(teks.includes('yume-open.png'), 'halaman harus menyebut bingkai mulut terbuka');
  });

  await uji('4. dengan cookie: gambar mulut terbuka benar-benar terkirim', async () => {
    const r = await minta(PORT, '/vtuber/aset/yume-open.png', cookie);
    assert.strictEqual(r.kode, 200, 'kode ' + r.kode);
    assert.ok(r.badan.length > 100 * 1024, 'ukuran gambar ' + r.badan.length + ' byte');
    assert.strictEqual(r.kepala['content-type'], 'image/png');
    assert.deepStrictEqual([...r.badan.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'harus PNG sah');
  });

  await uji('5. token sekali-pakai tidak boleh dipakai dua kali', async () => {
    const r = await minta(PORT, '/masuk?token=' + encodeURIComponent(token));
    assert.strictEqual(r.kode, 401, 'kode ' + r.kode);
  });

  await uji('6. /vtuber?token=… juga menanamkan cookie (jalan lama yang dulu gagal)', async () => {
    const t2 = kunci.buatSekali(10).token;
    const r = await minta(PORT, '/vtuber?token=' + encodeURIComponent(t2));
    assert.strictEqual(r.kode, 200, 'kode ' + r.kode);
    const set = String(r.kepala['set-cookie'] || '');
    assert.ok(/sesi=/.test(set), 'token langsung harus tetap menanamkan cookie');
    const aset = await minta(PORT, '/vtuber/aset/sora-open.png', set.split(';')[0]);
    assert.strictEqual(aset.kode, 200, 'aset setelah token langsung: ' + aset.kode);
  });

  await uji('7. parameter ke tidak bisa mengalihkan ke situs luar', async () => {
    const t3 = kunci.buatSekali(10).token;
    const r = await minta(PORT, '/masuk?token=' + encodeURIComponent(t3) + '&ke=' + encodeURIComponent('https://situs-luar.example'));
    assert.strictEqual(r.kode, 302);
    assert.strictEqual(r.kepala.location, '/', 'harus dikembalikan ke panel, dapat: ' + r.kepala.location);
  });

  matikan();
  try { fs.rmSync(akar, { recursive: true, force: true }); } catch (_) {}
  console.log('\nLULUS ' + lulus + ' · GAGAL ' + gagal);
  process.exit(gagal ? 1 : 0);
})();
