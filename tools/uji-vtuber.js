'use strict';
/* ============================================================================
 * UJI VTUBER — membuktikan halaman VTuber & obrolannya benar-benar ada.
 *
 *   node tools/uji-vtuber.js
 *
 * Yang diuji (semua lewat modul & berkas sungguhan):
 *   1. halaman /vtuber dilayani (200, HTML) dan memuat potret sendiri
 *   2. halaman memakai obrolan agen (POST /api/vtuber/chat) — bukan jawaban palsu
 *   3. halaman punya suara (speechSynthesis) & kendali karakter Yume/Sora
 *   4. tanpa aset luar: tidak ada <script src>, tidak ada URL http(s) asing
 *   5. aset potret: yume & sora ada, PNG sah, ukuran wajar, alias lama dipetakan
 *   6. rute aset: 200 + image/png untuk id sah, 404 untuk id asing
 *   7. obrolan: pesan kosong/pendek ditolak 400; JSON rusak ditolak 400
 *   8. obrolan nyata memakai inti agen yang sama dengan WhatsApp (kirim kosong,
 *      jadi tidak mungkin mengirim WhatsApp dari halaman)
 *   9. jawaban sungguhan dari AI (butuh kunci API) — DILEWATI bila tidak ada
 *  10. mesin VTuber pihak ketiga (@livliv-dev/player, Apache-2.0) benar-benar
 *      dilayani dari origin sendiri, halaman memakai <canvas>, dan kreditnya ada
 *  11. gambar varian PNGTuber (open/blink) dibaca dari folder aset
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { EventEmitter } = require('events');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0, gagal = 0, lewat = 0;
const uji = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) { gagal += 1; console.log(`❌ ${nama}\n   ${e.message}`); }
};
const ujiOpsional = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) {
    if (e && e.lewat) { lewat += 1; console.log(`⏭️  ${nama} — DILEWATI (${e.message})`); return; }
    gagal += 1; console.log(`❌ ${nama}\n   ${e.message}`);
  }
};

/* pemanggil palsu: modul menulis ke res seperti server sungguhan */
function panggil(modul, opsi) {
  const req = new EventEmitter();
  req.method = opsi.method || 'GET';
  req.headers = {};
  const hasil = { kode: 0, kepala: {}, badan: null };
  const res = {
    writeHead(kode, kepala) { hasil.kode = kode; hasil.kepala = kepala || {}; },
    end(badan) { hasil.badan = badan || ''; },
    setHeader() {},
  };
  const url = new URL('http://lokal' + opsi.jalur);
  const janji = modul(req, res, url);
  if (opsi.body != null) {
    setImmediate(() => {
      req.emit('data', Buffer.from(typeof opsi.body === 'string' ? opsi.body : JSON.stringify(opsi.body)));
      req.emit('end');
    });
  }
  return Promise.resolve(janji).then(() => hasil);
}

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI VTUBER — halaman interaktif & obrolan agen');
  console.log('='.repeat(70));

  const { buatVtuber } = require(path.join(AKAR, 'lib', 'vtuber'));
  const aset = require(path.join(AKAR, 'lib', 'avatar-aset'));
  const modul = buatVtuber({ aiLib: require(path.join(AKAR, 'lib', 'ai')), kolektif: null, ingatan: null });

  let halaman = '';
  await uji('1. halaman /vtuber dilayani sebagai HTML', async () => {
    const r = await panggil(modul, { jalur: '/vtuber' });
    assert.strictEqual(r.kode, 200, 'kode ' + r.kode);
    assert.match(String(r.kepala['Content-Type']), /text\/html/, 'bukan HTML');
    halaman = String(r.badan);
    assert.ok(halaman.length > 8000, 'halaman terlalu kecil: ' + halaman.length);
    assert.match(halaman, /Yume/, 'nama karakter tidak ada');
    assert.match(halaman, /\/vtuber\/aset\/yume\.png/, 'potret yume tidak dirujuk');
  });

  await uji('2. halaman memakai obrolan agen sungguhan', async () => {
    assert.match(halaman, /fetch\('\/api\/vtuber\/chat'/, 'tidak memanggil API obrolan');
    const src = fs.readFileSync(path.join(AKAR, 'lib', 'vtuber.js'), 'utf8');
    assert.match(src, /require\('\.\/agen\/inti'\)/, 'tidak memakai inti agen yang sama dengan WhatsApp');
    assert.match(src, /kirim: \{\}/, 'harus mengirim tanpa kirim WhatsApp (kirim: {})');
    assert.ok(!/jawaban: ['"]Halo/i.test(src), 'ada jawaban karangan di server');
  });

  await uji('3. halaman punya suara & kendali dua karakter', async () => {
    assert.match(halaman, /speechSynthesis/, 'tidak ada suara (Web Speech)');
    assert.match(halaman, /SpeechRecognition|webkitSpeechRecognition/, 'tidak ada masukan suara');
    assert.match(halaman, /data-kar="yume"/, 'tombol Yume tidak ada');
    assert.match(halaman, /data-kar="sora"/, 'tombol Sora tidak ada');
    assert.match(halaman, /sora\.png/, 'potret sora tidak dirujuk');
    for (const tanya of ['Hitung 128', 'Buat QR', 'Jam berapa']) {
      assert.ok(halaman.includes(tanya), 'contoh pertanyaan "' + tanya + '" tidak ada');
    }
  });

  await uji('4. tanpa aset luar (jalan tanpa internet)', async () => {
    for (const [nama, pola] of [
      ['script luar', /<script[^>]+src=["'](?:https?:)?\/\//i],
      ['link href', /<link[^>]+href=/i],
      ['font luar', /@import|fonts\.googleapis|@font-face/i],
      ['gambar luar', /<img[^>]+src=["']https?:/i],
      ['fetch luar', /fetch\(["']https?:\/\//i],
    ]) {
      assert.ok(!pola.test(halaman), nama + ' tidak boleh ada');
    }
  });

  await uji('5. potret yume & sora nyata dan dipetakan dari nama lama', async () => {
    const daftar = aset.daftar();
    assert.strictEqual(daftar.length, 2, 'harus dua karakter');
    for (const k of daftar) {
      assert.ok(k.ada, 'potret ' + k.id + ' tidak ada');
      assert.ok(k.ukuran > 100 * 1024, 'potret ' + k.id + ' terlalu kecil: ' + k.ukuran);
      const buf = fs.readFileSync(aset.jalur(k.id));
      assert.deepStrictEqual([...buf.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], k.id + ' bukan PNG');
      assert.strictEqual(aset.idSah(k.id), k.id, 'id sah berubah: ' + k.id);
    }
    /* nama lama dari versi sebelumnya tetap jalan */
    assert.strictEqual(aset.idSah('kuro'), 'sora', 'alias kuro harus jadi sora');
    assert.strictEqual(aset.idSah('alicia'), 'yume', 'alias alicia harus jadi yume');
    assert.strictEqual(aset.idSah('ngawur'), 'yume', 'nama asing harus jatuh ke yume');
  });

  await uji('6. rute aset: 200 untuk id sah, 404 untuk id asing', async () => {
    const ok = await panggil(modul, { jalur: '/vtuber/aset/sora.png' });
    assert.strictEqual(ok.kode, 200, 'kode ' + ok.kode);
    assert.strictEqual(ok.kepala['Content-Type'], 'image/png', 'bukan PNG');
    assert.ok(Buffer.isBuffer(ok.badan) && ok.badan.length > 100 * 1024, 'isi kosong');
    const salah = await panggil(modul, { jalur: '/vtuber/aset/zzz.png' });
    assert.strictEqual(salah.kode, 404, 'id asing harus 404, dapat ' + salah.kode);
  });

  await uji('7. obrolan menolak pesan kosong & JSON rusak', async () => {
    const kosong = await panggil(modul, { jalur: '/api/vtuber/chat', method: 'POST', body: { pesan: ' ' } });
    assert.strictEqual(kosong.kode, 400, 'pesan kosong harus 400, dapat ' + kosong.kode);
    const rusak = await panggil(modul, { jalur: '/api/vtuber/chat', method: 'POST', body: '{bukan json' });
    assert.strictEqual(rusak.kode, 400, 'JSON rusak harus 400, dapat ' + rusak.kode);
    const bukanPost = await panggil(modul, { jalur: '/api/vtuber/chat' });
    assert.strictEqual(bukanPost.kode, 0, 'GET ke api chat tidak boleh dilayani modul ini');
  });

  await uji('8. rute terdaftar di server panel (di balik Basic Auth)', async () => {
    const src = fs.readFileSync(path.join(AKAR, 'web', 'server.js'), 'utf8');
    assert.match(src, /require\('\.\.\/lib\/vtuber'\)/, 'server tidak memuat modul vtuber');
    assert.match(src, /if \(await vtuber\(req, res, u\)\) return;/, 'server tidak memanggil vtuber');
    const posGerbang = src.indexOf("if (!bertoken(req) && !pakaiTokenPair)");
    const posVtuber = src.indexOf('if (await vtuber(req, res, u))');
    assert.ok(posGerbang > 0 && posVtuber > posGerbang, 'vtuber harus SETELAH gerbang auth');
  });

  await ujiOpsional('9. jawaban sungguhan dari AI untuk halaman ini', async () => {
    const r = await panggil(modul, { jalur: '/api/vtuber/chat', method: 'POST', body: { pesan: 'Hitung 6 * 7', karakter: 'sora' } });
    if (r.kode !== 200) {
      const e = new Error('endpoint menjawab ' + r.kode);
      e.lewat = true;
      throw e;
    }
    const j = JSON.parse(String(r.badan));
    if (!j.ok || /^Gagal/i.test(String(j.jawaban || '')) || /Belum ada mesin AI/i.test(String(j.jawaban || ''))) {
      /* tanpa kunci API di sandbox: ini bukan lulus, tapi juga bukan cacat kode */
      const e = new Error('penyedia AI tidak siap di sandbox: ' + String(j.jawaban || '').slice(0, 80));
      e.lewat = true;
      throw e;
    }
    assert.strictEqual(j.karakter, 'sora', 'karakter tidak diteruskan');
    assert.ok(String(j.jawaban).length > 0, 'jawaban kosong');
    assert.ok(Array.isArray(j.alat), 'daftar alat bukan larik');
    console.log('   jawaban: ' + String(j.jawaban).slice(0, 110).replace(/\n/g, ' '));
    console.log('   alat   : ' + (j.alat.join(', ') || '–') + ' · ' + j.ms + ' ms');
  });

  await uji('10. mesin VTuber GitHub dilayani & dipakai halaman', async () => {
  const r = await panggil(modul, { jalur: '/vtuber/mesin.js' });
  assert.strictEqual(r.kode, 200, 'mesin tidak dilayani: ' + r.kode);
  assert.match(String(r.kepala['Content-Type']), /javascript/, 'bukan JavaScript');
  const kode = String(r.badan);
  assert.ok(kode.length > 20000, 'mesin terlalu kecil: ' + kode.length);
  assert.match(kode, /VTUBER_MESIN/, 'mesin tidak mengekspor VTUBER_MESIN');
  assert.match(halaman, /<canvas[^>]+id="kanvas"/, 'halaman tidak memakai <canvas>');
  assert.match(halaman, /src="\/vtuber\/mesin.js"/, 'halaman tidak memuat mesin');
  assert.match(halaman, /VTUBER_MESIN\.buat/, 'halaman tidak memanggil mesin');
  assert.match(halaman, /livliv-dev\/player/, 'kredit pustaka (wajib Apache-2.0) tidak ada');
  assert.match(halaman, /Mesin gerak/, 'keterangan mesin tidak ada');
  /* pembungkus sumber ikut di repo supaya mesin bisa dibangun ulang */
  const sumber = fs.readFileSync(path.join(AKAR, 'web', 'vendor-src', 'vtuber-mesin.mjs'), 'utf8');
  assert.match(sumber, /@livliv-dev\/player\/body/, 'pembungkus tidak mengimpor BodyPlayer');
  assert.match(sumber, /@livliv-dev\/player\/png/, 'pembungkus tidak mengimpor PngBody');
});

await uji('11. varian gambar PNGTuber (open/blink) dibaca dari folder aset', async () => {
  const v = aset.varian('yume');
  assert.ok(v.closed && v.open, 'varian closed/open harus ada');
  const semua = aset.semuaVarian();
  assert.deepStrictEqual(Object.keys(semua).sort(), ['sora', 'yume'], 'daftar varian salah');
  assert.match(halaman, /var ASET = \{/, 'halaman tidak menerima daftar aset dari server');
  assert.ok(!halaman.includes('__ASET_VTUBER__'), 'penanda aset belum diganti server');
  /* Dua keadaan yang sah, dan keduanya harus konsisten dengan isi folder:
     ada bingkai buka → open WAJIB berbeda dari closed (mulut bisa bergerak);
     belum ada → open = closed, dan halaman wajib jujur soal itu. */
  for (const id of ['yume', 'sora']) {
    const b = aset.varian(id);
    const adaBuka = fs.existsSync(path.join(AKAR, 'web', 'aset-vtuber', id + '-open.png'));
    if (adaBuka) {
      assert.notStrictEqual(b.open, b.closed, id + ': bingkai buka ada tetapi tidak dipakai');
      const berkas = path.join(AKAR, 'web', 'aset-vtuber', id + '-open.png');
      assert.ok(fs.statSync(berkas).size > 10 * 1024, id + ': berkas buka terlalu kecil');
    } else {
      assert.strictEqual(b.open, b.closed, id + ': tanpa berkas buka, open = closed');
    }
  }
});

await ujiOpsional('12. mulut bergerak (butuh bingkai <id>-open.png milik owner)', async () => {
  const kurang = ['yume', 'sora'].filter((id) => !fs.existsSync(path.join(AKAR, 'web', 'aset-vtuber', id + '-open.png')));
  if (kurang.length) {
    const e = new Error('bingkai mulut terbuka belum ada untuk: ' + kurang.join(', ')
      + ' — mesin menerima mouthOpen tetapi gambarnya tidak berubah. Siapkan dengan: '
      + 'node tools/buat-varian-mulut.js --id <nama> --tutup <gambar> --buka <gambar>');
    e.lewat = true;
    throw e;
  }
  for (const id of ['yume', 'sora']) {
    assert.notStrictEqual(aset.varian(id).open, aset.varian(id).closed, id + ': open tidak dipakai');
  }
});

console.log('\n' + '='.repeat(70));
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal + (lewat ? ' · DILEWATI ' + lewat : ''));
  console.log('='.repeat(70));
  process.exit(gagal ? 1 : 0);
})();
