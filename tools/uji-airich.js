'use strict';
/* ============================================================================
 * tools/uji-airich.js — kartu AIRich untuk balasan panjang & menu.
 *
 * Yang diuji di sini adalah bagian yang TIDAK butuh WhatsApp sungguhan:
 *   1. isi kartu benar (tabel rata, teks & kaki ikut),
 *   2. alamat tujuan yang diberikan pemanggil benar-benar dipakai,
 *   3. kutipan (quoted) diteruskan,
 *   4. pengiriman terjadi TEPAT SEKALI — dulu kartu mengirim sendiri lalu
 *      pemanggil mengirim teks lagi, jadi pengguna menerima dua pesan,
 *   5. kalau jalur kartu tidak tersedia (library tanpa dukungan / relayMessage
 *      tidak ada), isinya tetap sampai lewat teks biasa — bukan hilang.
 *
 * Tingkat yang benar-benar dipakai di produksi ('native' | 'kartu' | 'teks')
 * dicatat index.js ke /health.kartu, jadi bisa dibuktikan dari luar.
 * ========================================================================== */
const assert = require('assert');
const { AIRich, kirimKartu, ratakanTabel } = require('../lib/airich');

let lulus = 0; let gagal = 0;
async function cek(nama, fn) {
  try { await fn(); lulus += 1; console.log('✅ ' + nama); }
  catch (e) { gagal += 1; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).slice(0, 160)); }
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI KARTU AIRich (balasan panjang)');
  console.log('='.repeat(70));

  await cek('1. ratakanTabel menghasilkan tabel monospace yang rapi', async () => {
    const t = ratakanTabel([['Alat', 'Status'], ['cari_web', 'siap']]);
    assert.match(t, /^```/, 'tabel tidak dibungkus blok kode');
    assert.match(t, /Alat\s+│\s+Status/, 'baris judul kolom tidak rapi');
    assert.match(t, /─┼─/, 'garis pemisah kolom tidak ada');
    assert.match(t, /cari_web\s+│\s+siap/);
  });

  await cek('2. kartu membawa teks, tabel, dan kaki', async () => {
    const kartu = new AIRich('JUDUL');
    kartu.text('isi panjang').table([['A', 'B'], ['1', '2']]).footer('kaki');
    const teks = kartu.keTeks();
    assert.match(teks, /isi panjang/);
    assert.match(teks, /A\s+│\s+B/, 'tabel tidak masuk ke isi kartu');
    assert.match(teks, /kaki/);
  });

  await cek('3. kirimKartu memakai alamat pemanggil & mengirim tepat sekali', async () => {
    const dipanggil = [];
    const sock = {
      sendMessage: async (jid, isi, opsi) => { dipanggil.push({ jid, isi, opsi }); return { key: { id: 'K1' } }; },
      relayMessage: async () => { throw new Error('relay tidak dipakai di uji'); },
    };
    const hasil = await kirimKartu(sock, '628999@s.whatsapp.net', {
      judul: 'Uji', teks: ['baris pertama', 'baris kedua'], kaki: 'kaki uji',
      kirim: { quoted: { key: { id: 'Q1' } } },
    });
    assert.ok(hasil && hasil.tingkat, 'tidak ada laporan tingkat');
    assert.equal(dipanggil.length, 1, 'pengiriman tidak tepat satu kali: ' + dipanggil.length);
    assert.equal(dipanggil[0].jid, '628999@s.whatsapp.net', 'alamat bukan milik pemanggil');
    const teks = JSON.stringify(dipanggil[0].isi);
    assert.match(teks, /baris pertama/, 'isi kartu hilang');
    assert.match(teks, /kaki uji/, 'kaki kartu hilang');
    assert.ok(dipanggil[0].opsi && dipanggil[0].opsi.quoted, 'kutipan tidak diteruskan');
  });

  await cek('4. tanpa kutipan tetap terkirim (tidak melempar)', async () => {
    const dipanggil = [];
    const sock = {
      sendMessage: async (jid, isi, opsi) => { dipanggil.push({ jid, opsi }); return { key: { id: 'K2' } }; },
      relayMessage: async () => { throw new Error('relay tidak dipakai di uji'); },
    };
    await kirimKartu(sock, '628888@s.whatsapp.net', { teks: ['isi'] });
    assert.equal(dipanggil.length, 1);
    assert.equal(dipanggil[0].jid, '628888@s.whatsapp.net');
  });

  await cek('5. kartu kosong tidak mengirim apa pun yang kosong', async () => {
    const dipanggil = [];
    const sock = { sendMessage: async (jid, isi) => { dipanggil.push(isi); return { key: {} }; } };
    const hasil = await kirimKartu(sock, '628777@s.whatsapp.net', { judul: 'Kosong' });
    const isi = dipanggil.length ? JSON.stringify(dipanggil[0]) : '';
    assert.ok(!/"text":""/.test(isi), 'ada teks kosong yang terkirim');
    assert.ok(hasil && hasil.tingkat, 'tidak ada laporan tingkat');
  });

  console.log('\n' + '='.repeat(70));
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal);
  console.log('='.repeat(70));
  process.exit(gagal ? 1 : 0);
})();
