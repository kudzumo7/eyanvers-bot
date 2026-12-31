'use strict';
/* ============================================================================
 * tools/uji-serialize.js — pesan WhatsApp dibaca dengan BENAR
 *
 *   node tools/uji-serialize.js
 *
 * Akar masalah "foto/video tidak direspon": WhatsApp membungkus sebagian pesan
 * (sekali-lihat, chat sementara, dokumen bercaption). Dulu jenis pesan diambil
 * dari kunci teratas, jadi foto yang dibungkus terbaca sebagai
 * "viewOnceMessageV2" dan semua pemeriksaan media gagal — bot diam.
 *
 * Uji ini memanggil serialize() sungguhan dengan pesan tiruan (tanpa WhatsApp)
 * dan memeriksa jenis, teks, dan mimetype hasilnya.
 * ========================================================================== */
const assert = require('assert');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const serialize = require(path.join(AKAR, 'lib', 'serialize'));

let lulus = 0;
let gagal = 0;
const cek = async (nama, fn) => {
  try {
    await fn();
    lulus += 1;
    console.log('✅ ' + nama);
  } catch (e) {
    gagal += 1;
    console.log('❌ ' + nama + ' — ' + e.message);
  }
};

/* socket tiruan: serialize hanya memakai updateMediaMessage & pemetaan LID */
const sock = { updateMediaMessage: async () => null };

const pesan = (id, chat, isi, tambahan = {}) => ({
  key: { id, remoteJid: chat, fromMe: false, ...tambahan },
  message: isi,
  pushName: 'Uji',
  messageTimestamp: Math.floor(Date.now() / 1000),
});

const FOTO = { imageMessage: { mimetype: 'image/jpeg', fileLength: '2048', caption: '' } };
const FOTO_CAPTION = { imageMessage: { mimetype: 'image/jpeg', fileLength: '2048', caption: 'ini apa?' } };
const VIDEO = { videoMessage: { mimetype: 'video/mp4', fileLength: '900000', caption: '' } };
const DOKUMEN = { documentMessage: { mimetype: 'application/pdf', fileName: 'nota.pdf', fileLength: '3000', caption: '' } };

(async () => {
  console.log('='.repeat(66));
  console.log(' UJI SERIALIZE — pembungkus pesan & media');
  console.log('='.repeat(66));

  await cek('foto biasa terbaca sebagai imageMessage', async () => {
    const m = await serialize(sock, pesan('a1', '628111@s.whatsapp.net', FOTO));
    assert.strictEqual(m.type, 'imageMessage');
    assert.strictEqual(m.mimetype, 'image/jpeg');
    assert.strictEqual(m.isMedia, true);
  });

  await cek('foto "sekali lihat" dibuka dari viewOnceMessageV2', async () => {
    const m = await serialize(sock, pesan('a2', '628111@s.whatsapp.net', { viewOnceMessageV2: { message: FOTO } }));
    assert.strictEqual(m.type, 'imageMessage', 'jenis masih ' + m.type);
    assert.strictEqual(m.pembungkus, 'viewOnceMessageV2');
  });

  await cek('foto di chat sementara (grup) dibuka dari ephemeralMessage', async () => {
    const m = await serialize(sock, pesan('a3', '123@g.us', { ephemeralMessage: { message: FOTO } }, { participant: '628222@s.whatsapp.net' }));
    assert.strictEqual(m.type, 'imageMessage');
    assert.strictEqual(m.isGroup, true);
  });

  await cek('dokumen bercaption dibuka & captionnya jadi teks', async () => {
    const isi = { documentWithCaptionMessage: { message: { documentMessage: { ...DOKUMEN.documentMessage, caption: 'ringkas ini' } } } };
    const m = await serialize(sock, pesan('a4', '628111@s.whatsapp.net', isi));
    assert.strictEqual(m.type, 'documentMessage');
    assert.match(String(m.text), /ringkas ini/, 'caption tidak terbaca: ' + JSON.stringify(m.text));
    assert.strictEqual(m.mimetype, 'application/pdf');
  });

  await cek('video & foto bercaption sama-sama membawa teks yang benar', async () => {
    const v = await serialize(sock, pesan('a5', '628111@s.whatsapp.net', VIDEO));
    assert.strictEqual(v.type, 'videoMessage');
    const f = await serialize(sock, pesan('a6', '628111@s.whatsapp.net', FOTO_CAPTION));
    assert.match(String(f.text), /ini apa/);
  });

  await cek('pembungkus bersarang (sementara + sekali lihat) tetap terbuka', async () => {
    const isi = { ephemeralMessage: { message: { viewOnceMessageV2: { message: FOTO } } } };
    const m = await serialize(sock, pesan('a7', '123@g.us', isi, { participant: '628222@s.whatsapp.net' }));
    assert.strictEqual(m.type, 'imageMessage', 'jenis masih ' + m.type);
  });

  await cek('m.download() memakai pesan INI, bukan pesan yang dibalas', async () => {
    const sumber = require('fs').readFileSync(path.join(AKAR, 'lib', 'serialize.js'), 'utf8');
    assert.doesNotMatch(sumber, /downloadMediaMessage\(m\.quoted \? target : msg/, 'masih memakai media quoted untuk pesan sendiri');
    assert.match(sumber, /m\.download = async \(\) => downloadMediaMessage\(/);
  });

  await cek('chat pribadi ber-LID: balasan dialamatkan ke nomor asli', async () => {
    /* Gejala nyata: pesan sampai & diproses, balasan "terkirim" tanpa error,
       tetapi tidak pernah muncul di HP pengguna karena dikirim ke @lid. */
    const m = await serialize(sock, pesan('a8', '197878186270740@lid', { conversation: 'tes' },
      { remoteJidAlt: '6283179900300@s.whatsapp.net' }));
    assert.strictEqual(m.chat, '6283179900300@s.whatsapp.net', 'balasan masih ke LID: ' + m.chat);
    assert.strictEqual(m.chatLid, '197878186270740@lid', 'LID asli hilang');
    assert.strictEqual(m.isGroup, false);
  });

  await cek('chat pribadi ber-LID tanpa nomor alternatif: tidak menebak', async () => {
    const m = await serialize(sock, pesan('a9', '197878186270740@lid', { conversation: 'tes' }));
    assert.strictEqual(m.chat, '197878186270740@lid');
  });

  await cek('grup tetap memakai JID grup (tidak tertukar)', async () => {
    const m = await serialize(sock, pesan('a10', '123@g.us', { conversation: 'hai' },
      { participant: '628222@s.whatsapp.net', remoteJidAlt: '999@s.whatsapp.net' }));
    assert.strictEqual(m.chat, '123@g.us');
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
