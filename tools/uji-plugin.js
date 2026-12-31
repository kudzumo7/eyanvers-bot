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
    assert.deepStrictEqual(id.sort(), ['baca_qr', 'buat_qr', 'hitung', 'olah_pdf', 'tabel_ke_excel']);
  });

  await cek('2. jumlah alat bertambah dari 30 (inti) menjadi 35', () => {
    assert.strictEqual(Object.keys(alat.ALAT).length, 35);
    assert.strictEqual(Object.keys(alat.ALAT).filter((k) => !alat.ALAT[k].plugin).length, 30);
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
    assert.strictEqual(Object.keys(hasil2.alat).length, 5, 'plugin sehat ikut hilang');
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
    assert.strictEqual(Object.keys(hasil.alat).length, 5, 'id palsu ikut terdaftar');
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
    pdfDariTeks({ jalur: a, judul: 'A', isi: 'satu' });
    pdfDariTeks({ jalur: b, judul: 'B', isi: 'dua' });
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
    for (const label of ['buat QR', 'baca QR', 'olah PDF', 'tabel ke Excel', 'hitung angka']) {
      assert.ok(menu.includes(label), 'label hilang dari menu: ' + label);
    }
    assert.ok(!/folder kerja/.test(menu.split('*Tambahan (plugin)*')[1] || ''), 'menu memakai istilah teknis');
  });

  await cek('14. plugin ikut di prompt agen (model tahu alatnya ada)', () => {
    const prompt = alat.daftarAlatUntukPrompt();
    for (const id of ['buat_qr', 'baca_qr', 'olah_pdf', 'tabel_ke_excel', 'hitung']) {
      assert.ok(prompt.includes(id), 'tidak ada di prompt: ' + id);
    }
  });

  await cek('15. panggilan plugin tercatat di log audit', async () => {
    const sebelum = alat.bacaLog(50).filter((x) => x.alat === 'hitung').length;
    await alat.pakai('hitung', { ekspresi: '2+2' }, { chat: 'uji-log' });
    const sesudah = alat.bacaLog(50).filter((x) => x.alat === 'hitung').length;
    assert.ok(sesudah > sebelum, 'log audit tidak bertambah');
  });

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
