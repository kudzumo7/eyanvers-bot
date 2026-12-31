'use strict';
/* ============================================================================
 * tools/uji-baca-gambar.js — bukti pembaca gambar lokal (tanpa kunci API).
 *
 * Latar: kunci pembaca gambar di hosting ditolak, dan sebelum ini bot menjawab
 * "aku belum bisa melihat gambar" untuk semua foto. Modul
 * lib/agen/baca-gambar.js menambal celah itu dengan pengolahan piksel sendiri:
 * dimensi, warna dominan, terang/gelap, dan kode QR. Uji ini memakai GAMBAR
 * SUNGGUHAN yang dibuat di sini (bukan mock):
 *   1. QR berisi alamat dibuat dengan pustaka `qrcode`, lalu harus terbaca balik
 *      persis sama oleh pembaca — bukti pengenal QR benar-benar bekerja;
 *   2. kotak biru 300×200 harus terbaca lanskap dengan warna dominan biru;
 *   3. kotak hampir hitam harus disebut "gelap";
 *   4. data yang bukan gambar tidak boleh bikin proses mati — cukup ditandai;
 *   5. ringkasan untuk pengguna maksimal beberapa baris (aturan anti-slop).
 * ========================================================================== */
const assert = require('assert');

let lulus = 0, gagal = 0, lewat = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) {
    if (e && e.lewat) { lewat += 1; console.log('⏭️  ' + nama + ' — DILEWATI (' + e.message + ')'); return; }
    gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 200));
  }
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI PEMBACA GAMBAR LOKAL (tanpa kunci API)');
  console.log('='.repeat(70));

  let sharp = null, QR = null;
  try { sharp = require('sharp'); } catch (_) {}
  try { QR = require('qrcode'); } catch (_) {}
  if (!sharp || !QR) {
    console.log('⏭️  DILEWATI — sharp/qrcode tidak terpasang di mesin ini');
    console.log('\nLULUS 0 · GAGAL 0 · DILEWATI 1');
    /* sengaja tetap memakai kata DILEWATI di sini: memang tidak diuji */
    process.exit(0);
  }

  const baca = require('../lib/agen/baca-gambar');

  /* ------------------------------------------------------------------ 1 --- */
  await uji('QR sungguhan terbaca balik sama persis', async () => {
    const isi = 'https://wa.me/628123456789?text=halo-uji';
    const png = await QR.toBuffer(isi, { width: 420, margin: 2 });
    const hasil = await baca.bacaLokal(png);
    assert.strictEqual(hasil.ada, true, 'gambar harus dikenali');
    assert.ok(hasil.qr.length >= 1, 'harus ada kode QR terdeteksi, dapat: ' + JSON.stringify(hasil.qr));
    assert.strictEqual(hasil.qr[0], isi, 'isi QR harus sama persis');
    assert.ok(hasil.lebar > 0 && hasil.tinggi > 0, 'ukuran harus terbaca');
  });

  /* ------------------------------------------------------------------ 2 --- */
  await uji('kotak biru 300×200 → lanskap, dominan biru', async () => {
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: { r: 40, g: 80, b: 210 } } })
      .png().toBuffer();
    const hasil = await baca.bacaLokal(png);
    assert.strictEqual(hasil.lebar, 300);
    assert.strictEqual(hasil.tinggi, 200);
    assert.strictEqual(hasil.bentuk, 'lanskap');
    assert.ok(/biru/.test(hasil.warna[0].nama), 'warna dominan harus biru, dapat: ' + hasil.warna[0].nama);
    assert.ok(hasil.warna[0].persen >= 90, 'hampir seluruh gambar biru, dapat: ' + hasil.warna[0].persen + '%');
  });

  /* ------------------------------------------------------------------ 3 --- */
  await uji('gambar hampir hitam → disebut gelap', async () => {
    const png = await sharp({ create: { width: 120, height: 120, channels: 3, background: { r: 10, g: 10, b: 14 } } })
      .png().toBuffer();
    const hasil = await baca.bacaLokal(png);
    assert.strictEqual(hasil.terang, 'gelap', 'terang seharusnya "gelap", dapat: ' + hasil.terang);
  });

  /* ------------------------------------------------------------------ 4 --- */
  await uji('bukan gambar → ditandai, proses tidak mati', async () => {
    const hasil = await baca.bacaLokal(Buffer.from('ini teks biasa, bukan gambar sama sekali'));
    assert.strictEqual(hasil.ada, false);
    assert.ok(hasil.catatan.length >= 1, 'harus ada catatan kenapa gagal');
    const kosong = await baca.bacaLokal(null);
    assert.strictEqual(kosong.ada, false);
  });

  /* ------------------------------------------------------------------ 5 --- */
  await uji('ringkasan untuk pengguna pendek & jujur', async () => {
    const png = await QR.toBuffer('CONTOH-QR-123', { width: 300, margin: 1 });
    const hasil = await baca.bacaLokal(png);
    const teks = baca.ringkasLokal(hasil);
    const baris = teks.split('\n').filter(Boolean);
    assert.ok(baris.length >= 1 && baris.length <= 4, 'ringkasan 1–4 baris, dapat: ' + baris.length);
    assert.ok(/Ukuran:/.test(teks), 'harus menyebut ukuran');
    assert.ok(/QR/.test(teks), 'harus menyebut QR yang terbaca');
  });

  /* kata "DILEWATI" hanya dicetak kalau memang ada yang dilewati: gerbang uji
     menandai skrip sebagai "dilewati" begitu kata itu muncul di keluaran */
  console.log('\n' + 'LULUS ' + lulus + ' · GAGAL ' + gagal + (lewat ? ' · DILEWATI ' + lewat : ''));
  process.exit(gagal ? 1 : 0);
})();
