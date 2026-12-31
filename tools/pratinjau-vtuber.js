'use strict';
/* ============================================================================
 * PRATINJAU VTUBER — menjalankan halaman /vtuber tanpa panel penuh.
 *
 *   node tools/pratinjau-vtuber.js        (buka http://localhost:8099/vtuber)
 *
 * Kenapa ada: panel asli membungkus semua halaman dengan Basic Auth, sehingga
 * halaman VTuber tidak bisa dicoba cepat saat mengembangkan atau saat pemilik
 * ingin melihat hasilnya tanpa login dashboard. Skrip ini melayani SATU halaman
 * itu saja, tanpa auth, dan hanya untuk pratinjau lokal — jangan dipakai di
 * server publik.
 *
 * Obrolannya tetap agen sungguhan (lib/vtuber.js): kalau kunci API tidak ada,
 * jawabannya memang jujur "belum ada mesin AI", bukan jawaban karangan.
 * ========================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PRATINJAU_PORT || 8099);

const { buatVtuber } = require(path.join(AKAR, 'lib', 'vtuber'));
const { buatIngatan, letakBerkas } = require(path.join(AKAR, 'lib', 'ingatan'));

let ingatan = null;
try {
  ingatan = buatIngatan({ berkas: letakBerkas(require(path.join(AKAR, 'config')).paths.db) });
} catch (_) { ingatan = null; }

let aiLib = null;
try { aiLib = require(path.join(AKAR, 'lib', 'ai')); } catch (_) { aiLib = null; }

const vtuber = buatVtuber({ aiLib, kolektif: null, ingatan });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://lokal');
  try {
    if (await vtuber(req, res, u)) return;
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('gagal: ' + String((e && e.message) || e).slice(0, 200));
  }
  if (u.pathname === '/' || u.pathname === '/vtuber') {
    const isi = fs.readFileSync(path.join(AKAR, 'web', 'vtuber.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(isi);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('tidak ada: ' + u.pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('[PRATINJAU] VTuber siap di http://0.0.0.0:' + PORT + '/vtuber');
  console.log('[PRATINJAU] kunci AI ' + (aiLib && aiLib.penyedia ? 'terpasang' : 'TIDAK ada — jawaban akan jujur soal itu'));
});
