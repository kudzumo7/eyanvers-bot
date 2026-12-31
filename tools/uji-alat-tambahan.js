'use strict';
/* ============================================================================
 * tools/uji-alat-tambahan.js — dua kemampuan yang dikembalikan ke agen.
 *
 *   1. teks_ke_suara     → benar-benar menghasilkan MP3 (layanan luar; kalau
 *                          jaringan mati hasilnya DILEWATI, bukan lulus)
 *   2. publikasi_berkas  → berkas folder kerja jadi tautan /media/…
 *                          (butuh PUBLIC_URL; diuji dengan nilai palsu)
 *
 * Keduanya dulu ada di bot lama lalu hilang saat rombakan "bot → agen".
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const AKAR = path.join(__dirname, '..');
let lulus = 0, gagal = 0, lewat = 0;
async function uji(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) {
    if (e && e.lewat) { lewat += 1; console.log('⏭️  ' + nama + ' — DILEWATI (' + e.message + ')'); return; }
    gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 160));
  }
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI ALAT TAMBAHAN (suara & publikasi berkas)');
  console.log('='.repeat(70));

  const alat = require('../lib/agen/alat').ALAT;

  await uji('1. teks_ke_suara & publikasi_berkas terdaftar di daftar alat', async () => {
    assert.ok(alat.teks_ke_suara, 'teks_ke_suara tidak terdaftar');
    assert.ok(alat.publikasi_berkas, 'publikasi_berkas tidak terdaftar');
  });

  await uji('2. teks kosong ditolak dengan kalimat jujur', async () => {
    const r = await alat.teks_ke_suara.jalankan({ teks: ' ' }, {});
    assert.match(r.hasil, /GAGAL/i, 'teks kosong tidak ditolak: ' + r.hasil);
  });

  await uji('3. teks_ke_suara menghasilkan MP3 sungguhan', async () => {
    let buf;
    try {
      buf = await require('../lib/agen/alat-tambahan').buatSuara('Halo, ini uji pesan suara.', 'id-id');
    } catch (e) {
      const err = new Error('layanan suara tidak bisa dihubungi: ' + String(e.message).slice(0, 90));
      err.lewat = true;
      throw err;
    }
    assert.ok(Buffer.isBuffer(buf) && buf.length > 2000, 'hasil suara terlalu kecil: ' + (buf ? buf.length : 0));
    /* MP3 tanpa tag ID3 dimulai dengan frame sync 0xFF 0xEx/0xFx */
    const id3 = buf.slice(0, 3).toString() === 'ID3';
    const sync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    assert.ok(id3 || sync, 'isi bukan MP3: ' + buf.slice(0, 4).toString('hex'));
  });

  await uji('4. publikasi_berkas menolak berkas yang tidak ada', async () => {
    const r = await alat.publikasi_berkas.jalankan({ berkas: 'tidak-ada-sama-sekali.bin' }, {});
    assert.match(r.hasil, /GAGAL/i, 'berkas hilang tidak dilaporkan: ' + r.hasil);
  });

  await uji('5. publikasi_berkas membuat tautan saat PUBLIC_URL ada', async () => {
    const lama = process.env.PUBLIC_URL;
    process.env.PUBLIC_URL = 'https://contoh.test';
    const kerja = path.join(AKAR, 'tmp', 'kerja');
    fs.mkdirSync(kerja, { recursive: true });
    const nama = 'uji-publikasi.txt';
    fs.writeFileSync(path.join(kerja, nama), 'isi uji');
    try {
      const r = await alat.publikasi_berkas.jalankan({ berkas: nama }, {});
      assert.match(r.hasil, /https:\/\/contoh\.test\/media\//, 'tautan tidak terbentuk: ' + r.hasil);
    } finally {
      if (lama === undefined) delete process.env.PUBLIC_URL; else process.env.PUBLIC_URL = lama;
      try { fs.unlinkSync(path.join(kerja, nama)); } catch (_) {}
    }
  });

  console.log('\n' + '='.repeat(70));
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal + (lewat ? ' · DILEWATI ' + lewat : ''));
  console.log('='.repeat(70));
  process.exit(gagal ? 1 : 0);
})();
