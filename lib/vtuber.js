'use strict';
/* ============================================================================
 * lib/vtuber.js — halaman VTuber interaktif + obrolan agen di panel.
 *
 * Kenapa dipisah dari web/server.js: server itu sudah 800+ baris; menambah
 * tiga rute obrolan di tengahnya membuat alur sulit dibaca. Modul ini dipanggil
 * server SETELAH gerbang Basic Auth, jadi permintaan yang sampai ke sini sudah
 * terautentikasi — tidak ada token tambahan yang perlu dikirim peramban.
 *
 * Rute:
 *   GET  /vtuber                → halaman web/vtuber.html
 *   GET  /vtuber/aset/<id>.png  → potret karakter (yume | sora)
 *   POST /api/vtuber/chat       → { pesan, karakter } → jawaban agen + alat
 *
 * Obrolan memakai inti agen yang SAMA dengan WhatsApp (lib/agen/inti.js),
 * termasuk 41 alat plugin. Kami sengaja tidak membuat "AI" kedua: kalau
 * penyedia AI sedang mati, halaman ini juga menjawab jujur bahwa gagal,
 * bukan berpura-pura pintar.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const ASET = { yume: 'yume.png', sora: 'sora.png' };
const BATAS_BODY = 64 * 1024;          /* pertanyaan teks, bukan unggahan berkas */
const BATAS_WAKTU = 100000;            /* sama dengan panel: 100 detik */

function buatVtuber({ aiLib, kolektif, ingatan } = {}) {
  const jalurHtml = path.join(__dirname, '..', 'web', 'vtuber.html');
  const folderAset = path.join(__dirname, '..', 'web', 'aset-vtuber');
  let simpanHtml = null;

  function halaman() {
    if (!simpanHtml) simpanHtml = fs.readFileSync(jalurHtml, 'utf8');
    return simpanHtml;
  }

  function json(res, isi, kode) {
    const badan = JSON.stringify(isi);
    res.writeHead(kode || 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(badan),
      'Cache-Control': 'no-store',
    });
    res.end(badan);
  }

  function bacaBody(req) {
    return new Promise((selesai, gagal) => {
      let isi = '';
      let lebih = false;
      req.on('data', (b) => {
        if (lebih) return;
        isi += b;
        if (isi.length > BATAS_BODY) {
          lebih = true;
          gagal(new Error('permintaan terlalu besar'));
        }
      });
      req.on('end', () => {
        if (lebih) return;
        try { selesai(JSON.parse(isi || '{}')); } catch (_) { gagal(new Error('JSON tidak sah')); }
      });
      req.on('error', gagal);
    });
  }

  return async function tangani(req, res, url) {
    /* ---------------------------------------------------------- halaman --- */
    if ((req.method === 'GET' || req.method === 'HEAD') &&
        (url.pathname === '/vtuber' || url.pathname === '/vtuber/')) {
      const badan = halaman();
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(badan),
        'Cache-Control': 'no-store',
      });
      return req.method === 'HEAD' ? (res.end(), true) : (res.end(badan), true);
    }

    /* ------------------------------------------------------------- aset --- */
    if (req.method === 'GET' || req.method === 'HEAD') {
      const cocok = /^\/vtuber\/aset\/([a-z0-9_-]+)\.png$/.exec(url.pathname);
      if (cocok) {
        const id = cocok[1];
        const berkas = ASET[id] ? path.join(folderAset, ASET[id]) : null;
        if (!berkas || !fs.existsSync(berkas)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('aset tidak ada: ' + id);
          return true;
        }
        const data = fs.readFileSync(berkas);
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': data.length,
          'Cache-Control': 'public, max-age=86400',
        });
        return req.method === 'HEAD' ? (res.end(), true) : (res.end(data), true);
      }
    }

    /* ----------------------------------------------------------- obrolan --- */
    if (url.pathname === '/api/vtuber/chat' && req.method === 'POST') {
      let isi;
      try {
        isi = await bacaBody(req);
      } catch (e) {
        json(res, { ok: false, alasan: String(e.message || e) }, 400);
        return true;
      }
      const pesan = String(isi.pesan || '').trim().slice(0, 2000);
      if (pesan.length < 2) {
        json(res, { ok: false, alasan: 'pesan terlalu pendek' }, 400);
        return true;
      }
      const karakter = String(isi.karakter || 'yume').toLowerCase() === 'sora' ? 'sora' : 'yume';
      const mulai = Date.now();

      const alatLib = require('./agen/alat');
      const inti = require('./agen/inti');
      const { buatMemoriPanjang } = require('./agen/memori-panjang');
      const { buatJadwal } = require('./agen/jadwal');

      /* kirim: {} — obrolan panel TIDAK boleh mengirim WhatsApp atas nama bot */
      const kerja = inti.tangani({
        pesan,
        chat: 'vtuber-' + karakter,
        pengirim: 'vtuber',
        aiLib,
        kolektif,
        ingatan: ingatan || null,
        ingatanPanjang: buatMemoriPanjang(),
        jadwal: buatJadwal(),
        kirim: {},
        maksLangkah: Number(process.env.AGEN_MAKS_LANGKAH || 5),
      }).catch((e) => ({ jawaban: 'Gagal: ' + String((e && e.message) || e), langkah: 0, alatDipakai: [] }));

      const batas = new Promise((r) => setTimeout(
        () => r({ jawaban: 'Lewat batas waktu 100 detik — hentikan lalu coba lagi.', langkah: 0, alatDipakai: [] }),
        BATAS_WAKTU
      ));

      const hasil = await Promise.race([kerja, batas]);
      const jejak = alatLib.bacaLog(500).filter((x) => {
        const t = Date.parse(x && x.waktu);
        return Number.isFinite(t) ? t >= mulai : false;
      });

      json(res, {
        ok: true,
        karakter,
        jawaban: String(hasil.jawaban || '').slice(0, 8000),
        langkah: hasil.langkah || 0,
        alat: Array.isArray(hasil.alatDipakai) ? hasil.alatDipakai : [],
        jejak,
        ms: Date.now() - mulai,
      });
      return true;
    }

    return false;
  };
}

module.exports = { buatVtuber, ASET };
