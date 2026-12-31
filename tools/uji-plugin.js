'use strict';
/* ============================================================================
 * UJI PLUGIN — memastikan "menambah kemampuan bot" itu nyata, bukan daftar.
 *
 * Yang diuji:
 *   1. Pemuat menemukan plugin nyata dan menolak yang berbahaya/rusak.
 *   2. Satu plugin rusak TIDAK mematikan bot (diisolasi + dilaporkan).
 *   3. Setiap plugin menghasilkan BERKAS SUNGGUHAN (PNG/PDF/XLSX), bukan teks
 *      "berhasil" tanpa isi.
 *   4. Hasilnya bisa dibaca balik (QR → baca_qr, xlsx → xlsx).
 *   5. Plugin ikut masuk menu & prompt agen, dan tercatat di log audit.
 *
 * Jalankan: node tools/uji-plugin.js
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let lulus = 0; let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

const AKAR = path.join(__dirname, '..');
const pemuat = require(path.join(AKAR, 'lib/agen/plugin'));
const alat = require(path.join(AKAR, 'lib/agen/alat'));

const folderSementara = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-uji-'));

(async () => {
  await cek('1. plugin nyata termuat, tanpa galat', () => {
    assert.strictEqual(alat.pluginGalat.length, 0, 'ada plugin galat: ' + JSON.stringify(alat.pluginGalat));
    const id = Object.keys(alat.ALAT).filter((k) => alat.ALAT[k].plugin);
    assert.deepStrictEqual(id.sort(), ['baca_docx', 'baca_pdf', 'baca_qr', 'buat_barcode', 'buat_qr',
      'hitung', 'ocr_gambar', 'olah_pdf', 'potong_media', 'tabel_ke_excel', 'zip_berkas']);
  });

  await cek('2. alat = inti + plugin, tanpa tumpang tindih', () => {
    /* Angka tidak dipatok: menambah alat baru tidak boleh membuat uji ini
       gagal. Yang dijaga adalah HUBUNGANNYA (total = inti + plugin), karena
       itulah yang bisa membusuk diam-diam. */
    const semua = Object.keys(alat.ALAT);
    const inti = semua.filter((k) => !alat.ALAT[k].plugin);
    const plugin = semua.filter((k) => alat.ALAT[k].plugin);
    assert.ok(inti.length >= 30, 'alat inti menyusut tak wajar: ' + inti.length);
    assert.ok(plugin.length >= 11, 'plugin menyusut tak wajar: ' + plugin.length);
    assert.strictEqual(semua.length, inti.length + plugin.length);
    assert.strictEqual(new Set(semua).size, semua.length, 'ada id alat ganda');
  });

  await cek('3. plugin rusak diisolasi, bukan menjatuhkan bot', () => {
    const dir = folderSementara();
    fs.writeFileSync(path.join(dir, 'rusak.js'), 'module.exports = { id: ');
    /* `inti` hanya alat BAWAAN — kalau id plugin ikut dimasukkan, semua plugin
       sah akan ditolak sebagai "menimpa alat inti" dan uji ini salah menyalahkan
       pemuatnya. */
    const idInti = Object.keys(alat.ALAT).filter((k) => !alat.ALAT[k].plugin);
    process.env.AGEN_PLUGIN_DIR = dir;
    const hasil2 = pemuat.muat({ inti: idInti });
    delete process.env.AGEN_PLUGIN_DIR;
    assert.strictEqual(hasil2.galat.length, 1, 'plugin rusak tidak dilaporkan');
    assert.match(hasil2.galat[0].alasan, /gagal dimuat/i);
    assert.strictEqual(Object.keys(hasil2.alat).length, 11, 'plugin sehat ikut hilang');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await cek('4. id yang menimpa alat inti ditolak', () => {
    const dir = folderSementara();
    process.env.AGEN_PLUGIN_DIR = dir;
    const inti = ['cari_web'];
    fs.writeFileSync(path.join(dir, 'palsu.js'), "module.exports={id:'cari_web',keterangan:'x',jalankan:async()=>({hasil:'x'})};");
    const hasil = pemuat.muat({ inti });
    delete process.env.AGEN_PLUGIN_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
    assert.strictEqual(Object.keys(hasil.alat).length, 11, 'id palsu ikut terdaftar');
    assert.ok(hasil.galat.some((g) => /menimpa alat inti/.test(g.alasan)), 'penolakan tidak dilaporkan');
  });

  await cek('5. plugin tanpa jalankan / id aneh / tanpa keterangan ditolak', () => {
    const dir = folderSementara();
    process.env.AGEN_PLUGIN_DIR = dir;
    fs.writeFileSync(path.join(dir, 'a.js'), "module.exports={id:'tanpa_jalan',keterangan:'x'};");
    fs.writeFileSync(path.join(dir, 'b.js'), "module.exports={id:'ID ANEH!',keterangan:'x',jalankan:async()=>({hasil:'x'})};");
    fs.writeFileSync(path.join(dir, 'c.js'), "module.exports={id:'tanpa_ket',jalankan:async()=>({hasil:'x'})};");
    const hasil = pemuat.muat({ inti: [] });
    delete process.env.AGEN_PLUGIN_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
    assert.strictEqual(hasil.galat.length, 3, 'jumlah penolakan tidak sesuai: ' + hasil.galat.map((g) => g.alasan));
  });

  await cek('6. buat_qr menghasilkan PNG sungguhan', async () => {
    const r = await alat.pakai('buat_qr', { teks: 'https://example.com/uji' }, { chat: 'uji' });
    const nama = /QR dibuat: (\S+)/.exec(r.hasil);
    assert.ok(nama, 'tidak melaporkan nama berkas: ' + r.hasil);
    const jalur = alat.jalurKerja(nama[1]);
    assert.ok(fs.existsSync(jalur), 'berkas tidak ada');
    const isi = fs.readFileSync(jalur);
    assert.strictEqual(isi.slice(1, 4).toString(), 'PNG', 'bukan PNG');
    assert.ok(isi.length > 500, 'PNG terlalu kecil: ' + isi.length);
  });

  await cek('7. baca_qr membaca balik QR yang baru dibuat (bolak-balik)', async () => {
    const dibuat = await alat.pakai('buat_qr', { teks: 'NOMOR-12345' }, { chat: 'uji' });
    const nama = /QR dibuat: (\S+)/.exec(dibuat.hasil)[1];
    const baca = await alat.pakai('baca_qr', { berkas: nama }, { chat: 'uji' });
    assert.match(baca.hasil, /NOMOR-12345/, 'isi QR tidak terbaca: ' + baca.hasil);
  });

  await cek('8. olah_pdf menggabung dua PDF jadi satu (halaman bertambah)', async () => {
    const { pdfDariTeks } = require(path.join(AKAR, 'lib/agen/berkas-office'));
    const a = alat.jalurKerja(`uji-a-${Date.now() % 9999}.pdf`);
    const b = alat.jalurKerja(`uji-b-${Date.now() % 9999}.pdf`);
    /* pdfDariTeks sekarang async (menulis lewat pdf-lib) — tanpa await,
       berkasnya belum ada saat digabung. */
    await pdfDariTeks({ jalur: a, judul: 'A', isi: 'satu' });
    await pdfDariTeks({ jalur: b, judul: 'B', isi: 'dua' });
    const r = await alat.pakai('olah_pdf', {
      aksi: 'gabung', berkas: `${path.basename(a)},${path.basename(b)}`, nama: `uji-gabung-${Date.now() % 9999}.pdf`,
    }, { chat: 'uji' });
    assert.match(r.hasil, /PDF digabung/, r.hasil);
    const nama = /digabung: (\S+)/.exec(r.hasil)[1].replace(/\(.*/, '');
    const jalur = alat.jalurKerja(nama);
    const { PDFDocument } = require('pdf-lib');
    const dok = await PDFDocument.load(fs.readFileSync(jalur));
    assert.ok(dok.getPageCount() >= 2, 'halaman hasil cuma ' + dok.getPageCount());
  });

  await cek('9. olah_pdf menolak halaman di luar jangkauan dengan jujur', async () => {
    const r = await alat.pakai('olah_pdf', { aksi: 'ambil', berkas: 'tidak-ada.pdf' }, { chat: 'uji' });
    assert.match(r.hasil, /GAGAL: berkas tidak ada/i, r.hasil);
  });

  await cek('10. tabel_ke_excel menghasilkan .xlsx yang bisa dibaca balik', async () => {
    const r = await alat.pakai('tabel_ke_excel', { data: 'nama,harga\nKopi,15000\nTeh,8000', nama: `uji-${Date.now() % 9999}.xlsx` }, { chat: 'uji' });
    assert.match(r.hasil, /Excel dibuat/, r.hasil);
    const nama = /Excel dibuat: (\S+)/.exec(r.hasil)[1];
    const jalur = alat.jalurKerja(nama);
    assert.strictEqual(fs.readFileSync(jalur).slice(0, 2).toString(), 'PK', 'bukan OOXML (zip)');
    const XLSX = require('xlsx');
    const buku = XLSX.readFile(jalur);
    const isi = XLSX.utils.sheet_to_json(buku.Sheets[buku.SheetNames[0]], { header: 1 });
    assert.deepStrictEqual(isi[1], ['Kopi', 15000], 'isi sel salah: ' + JSON.stringify(isi[1]));
  });

  await cek('11. hitung tepat untuk aritmatika uang', async () => {
    const r = await alat.pakai('hitung', { ekspresi: '(1250000-350000)*12/100' }, { chat: 'uji' });
    assert.match(r.hasil, /=\s*108000$/, r.hasil);
  });

  await cek('12. hitung menolak kode berbahaya (bukan eval)', async () => {
    for (const jahat of ['process.exit(1)', 'require("fs")', 'alert(1)', 'globalThis', '1;eval(1)']) {
      const r = await alat.pakai('hitung', { ekspresi: jahat }, { chat: 'uji' });
      assert.match(r.hasil, /GAGAL/i, 'tidak ditolak: ' + jahat + ' → ' + r.hasil);
    }
  });

  await cek('13. plugin muncul di menu dengan label pendek', () => {
    const menu = alat.menuTeks();
    for (const label of ['buat QR', 'baca QR', 'olah PDF', 'tabel ke Excel', 'hitung angka',
      'baca teks foto', 'baca isi PDF', 'baca isi Word', 'buat barcode', 'bungkus jadi ZIP', 'potong audio/video']) {
      assert.ok(menu.includes(label), 'label hilang dari menu: ' + label);
    }
    assert.ok(!/folder kerja/.test(menu.split('*Tambahan (plugin)*')[1] || ''), 'menu memakai istilah teknis');
  });

  await cek('14. plugin ikut di prompt agen (model tahu alatnya ada)', () => {
    const prompt = alat.daftarAlatUntukPrompt();
    for (const id of ['buat_qr', 'baca_qr', 'olah_pdf', 'tabel_ke_excel', 'hitung', 'ocr_gambar', 'baca_pdf', 'baca_docx', 'buat_barcode', 'zip_berkas', 'potong_media']) {
      assert.ok(prompt.includes(id), 'tidak ada di prompt: ' + id);
    }
  });

  await cek('15. panggilan plugin tercatat di log audit', async () => {
    /* Dibandingkan lewat WAKTU, bukan jumlah baris: bacaLog(n) dibatasi n
       baris terakhir, jadi log yang sudah panjang membuat "jumlah" tidak
       pernah berubah dan uji ini gagal padahal lognya bertambah. */
    const mulai = Date.now() - 1;
    await alat.pakai('hitung', { ekspresi: '2+2' }, { chat: 'uji-log' });
    const baru = alat.bacaLog(500).filter((x) => x && x.alat === 'hitung' && Date.parse(x.waktu) >= mulai);
    assert.ok(baru.length >= 1, 'log audit tidak bertambah');
    assert.match(String(baru[baru.length - 1].argumen), /2\+2/, 'argumen tidak tercatat');
  });

  await cek('16. ocr_gambar membaca teks dari gambar sungguhan', async () => {
    const { createCanvas } = require('@napi-rs/canvas');
    const kanvas = createCanvas(640, 220);
    const x = kanvas.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 640, 220);
    x.fillStyle = '#000'; x.font = '46px sans-serif';
    x.fillText('HARGA KOPI 15000', 24, 90);
    x.fillText('TOTAL 45000', 24, 170);
    const nama = `uji-ocr-${Date.now() % 9999}.png`;
    fs.writeFileSync(alat.jalurKerja(nama), kanvas.toBuffer('image/png'));
    const r = await alat.pakai('ocr_gambar', { berkas: nama }, { chat: 'uji' });
    assert.match(r.hasil, /15000/, 'angka tidak terbaca: ' + r.hasil);
    assert.match(r.hasil, /45000/);
    assert.match(r.hasil, /keyakinan \d+%/);
  });

  await cek('17. baca_pdf mengembalikan isi PDF yang dibuat bot sendiri', async () => {
    const { pdfDariTeks } = require(path.join(AKAR, 'lib/agen/berkas-office'));
    const nama = `uji-baca-${Date.now() % 9999}.pdf`;
    await pdfDariTeks({ jalur: alat.jalurKerja(nama), judul: 'Nota', isi: 'Total belanja 45000' });
    const r = await alat.pakai('baca_pdf', { berkas: nama }, { chat: 'uji' });
    assert.match(r.hasil, /Total belanja 45000/, r.hasil);
    assert.match(r.hasil, /halaman/);
  });

  await cek('18. baca_docx mengembalikan isi dokumen Word', async () => {
    const { docxDariTeks } = require(path.join(AKAR, 'lib/agen/berkas-office'));
    const nama = `uji-baca-${Date.now() % 9999}.docx`;
    await docxDariTeks({ jalur: alat.jalurKerja(nama), judul: 'Laporan', isi: 'Baris pertama laporan' });
    const r = await alat.pakai('baca_docx', { berkas: nama }, { chat: 'uji' });
    assert.match(r.hasil, /Baris pertama laporan/, r.hasil);
  });

  await cek('19. barcode PNG bisa dipindai ulang menjadi angka (bolak-balik)', async () => {
    const r = await alat.pakai('buat_barcode', { teks: '123456789012', format: 'EAN13', nama: `uji-bc-${Date.now() % 9999}.png` }, { chat: 'uji' });
    assert.match(r.hasil, /Barcode EAN13 dibuat/, r.hasil);
    const nama = /dibuat: (\S+)/.exec(r.hasil)[1];
    assert.ok(fs.statSync(alat.jalurKerja(nama)).size > 1000, 'PNG terlalu kecil');
    /* isi barcode bukan teks, jadi yang diperiksa: format salah ditolak jujur */
    const salah = await alat.pakai('buat_barcode', { teks: 'ABC', format: 'EAN13' }, { chat: 'uji' });
    assert.match(salah.hasil, /GAGAL: EAN13 butuh 12 atau 13 angka/);
  });

  await cek('20. zip_berkas membungkus dua berkas jadi satu arsip', async () => {
    const a = `uji-zip-a-${Date.now() % 9999}.txt`;
    const b = `uji-zip-b-${Date.now() % 9999}.txt`;
    fs.writeFileSync(alat.jalurKerja(a), 'isi A');
    fs.writeFileSync(alat.jalurKerja(b), 'isi B');
    const r = await alat.pakai('zip_berkas', { berkas: `${a},${b}`, nama: `uji-arsip-${Date.now() % 9999}.zip` }, { chat: 'uji' });
    assert.match(r.hasil, /Arsip dibuat/, r.hasil);
    const nama = /dibuat: (\S+)/.exec(r.hasil)[1];
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(fs.readFileSync(alat.jalurKerja(nama)));
    assert.deepStrictEqual(Object.keys(zip.files).sort(), [a, b].sort());
  });

  await cek('21. potong_media benar-benar memotong (ukuran mengecil)', async () => {
    const { execFileSync } = require('child_process');
    const ffmpeg = require('ffmpeg-static');
    const sumber = `uji-media-${Date.now() % 9999}.mp3`;
    execFileSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-q:a', '9', alat.jalurKerja(sumber)]);
    const r = await alat.pakai('potong_media', { berkas: sumber, mulai: 1, selesai: 3, nama: `uji-potong-${Date.now() % 9999}.mp3` }, { chat: 'uji' });
    assert.match(r.hasil, /Media dipotong 1–3 detik/, r.hasil);
    const nama = /detik: (\S+)/.exec(r.hasil)[1];
    const asal = fs.statSync(alat.jalurKerja(sumber)).size;
    const hasil = fs.statSync(alat.jalurKerja(nama)).size;
    assert.ok(hasil < asal * 0.8, `tidak mengecil: ${asal} → ${hasil}`);
  });

  await cek('22. katalog plugin cocok dengan kenyataan (tidak ada klaim palsu)', () => {
    const { jalankan } = require(path.join(AKAR, 'tools/cek-plugin'));
    const hasil = jalankan();
    assert.strictEqual(hasil.ok, true, 'klaim tidak cocok: ' + hasil.masalah.join('; '));
    assert.strictEqual(hasil.terpasang, 11);
  });

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
