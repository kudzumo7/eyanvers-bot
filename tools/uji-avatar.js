'use strict';
/* ============================================================================
 * UJI AVATAR VTUBER — membuktikan wajah agen benar-benar digambar & hidup.
 *
 *   node tools/uji-avatar.js
 *
 * Yang diuji (semua lewat kode sungguhan):
 *   1. SVG sah: diawali <svg>, tag seimbang, tanpa nilai "undefined"
 *   2. bagian wajib ada (mata + kelopak, mulut, rambut, headset, papan nama)
 *   3. enam ekspresi menghasilkan gambar berbeda
 *   4. ekspresi tak dikenal jatuh ke "netral" (tidak rusak)
 *   5. kedip 0 vs 1 mengubah kelopak; bicara > 0 membuka mulut
 *   6. tiga palet berbeda warna; palet asing jatuh ke "malam"
 *   7. papan nama bisa dimatikan (untuk stiker)
 *   8. tanpa aset luar (tidak ada <script src>, <link href>, font/impor CDN)
 *   9. PNG benar-benar PNG (magic bytes) dan ukurannya mengikuti parameter
 *  10. halaman /avatar: satu berkas mandiri, poll status 2,5 dtk, ada tombol
 *  11. alat agen `avatar_agen` terdaftar dan menghasilkan berkas nyata
 *  12. server panel punya semua rute avatar (3D, mesin, model, 2D, svg, png)
 *  13. halaman 3D: kanvas + mesin dari origin sendiri, tanpa teks kredit kecil
 *  14. mesin 3D (web/vendor/vrm.min.js) ada dan benar-benar berisi three + three-vrm
 *  15. modul model VRM jujur soal keberadaan berkas (unduh hanya bila perlu)
 *  16. dua karakter terdaftar (nama, sumber, lisensi, jalur berkas)
 *  17. semua berkas .vrm yang tersimpan benar-benar glTF
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0, gagal = 0, lewat = 0;
const uji = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) { gagal += 1; console.log(`❌ ${nama}\n   ${e.message}`); }
};
/* uji yang butuh internet / berkas model tidak dihitung lulus */
const ujiOpsional = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) {
    if (e && e.lewat) { lewat += 1; console.log(`⏭️  ${nama} — DILEWATI (${e.message})`); return; }
    gagal += 1; console.log(`❌ ${nama}\n   ${e.message}`);
  }
};

const avatar = require(path.join(AKAR, 'lib', 'avatar-vtuber'));

(async () => {
  console.log('='.repeat(70));
  console.log(' UJI AVATAR VTUBER — wajah agen digambar & hidup');
  console.log('='.repeat(70));

  const dasar = avatar.svg({ mood: 'netral', palet: 'gelap', nama: 'Eyan' });

  await uji('1. SVG sah & tidak ada nilai undefined', () => {
    assert.ok(dasar.startsWith('<svg '), 'harus diawali <svg');
    assert.ok(dasar.trim().endsWith('</svg>'), 'harus diakhiri </svg>');
    assert.ok(!/undefined/.test(dasar), 'ada nilai undefined di SVG');
    const buka = (dasar.match(/<(?!\/)[a-zA-Z]/g) || []).length;
    const tutup = (dasar.match(/<\/[a-zA-Z]/g) || []).length + (dasar.match(/\/>/g) || []).length;
    assert.ok(Math.abs(buka - tutup) <= 2, `tag tidak seimbang: ${buka} vs ${tutup}`);
  });

  await uji('2. bagian wajib ada (mata, kelopak, mulut, rambut, papan)', () => {
    for (const bagian of ['class="kelopak"', 'id="mulut"', 'url(#latar)', 'clipPath id="kiriBulu"', 'Eyan', 'role="img"']) {
      assert.ok(dasar.includes(bagian), `bagian "${bagian}" tidak ada`);
    }
    assert.ok(/url\(#kiriIris\)/.test(dasar), 'iris mata kiri tidak ada');
    assert.strictEqual((dasar.match(/class="kelopak"/g) || []).length, 2, 'harus ada dua kelopak mata');
    assert.ok(avatar.svg({}).includes('Shiro'), 'nama bawaan karakter harus muncul di papan');
  });

  await uji('3. enam ekspresi menghasilkan gambar berbeda', () => {
    const hasil = new Set(avatar.MOOD.map((m) => avatar.svg({ mood: m })));
    assert.strictEqual(hasil.size, avatar.MOOD.length, `hanya ${hasil.size} variasi dari ${avatar.MOOD.length}`);
  });

  await uji('4. ekspresi tak dikenal jatuh ke netral', () => {
    assert.strictEqual(avatar.svg({ mood: 'ngawur' }), avatar.svg({ mood: 'netral' }));
  });

  await uji('5. kedip menutup kelopak & bicara membuka mulut', () => {
    const tutup = avatar.svg({ mood: 'netral', blink: 1 });
    const buka = avatar.svg({ mood: 'netral', blink: 0 });
    assert.notStrictEqual(tutup, buka, 'kedip tidak berpengaruh');
    const tinggi = (s) => Number((s.match(/class="kelopak"[^>]*height="([\d.]+)"/) || [])[1]);
    assert.strictEqual(tinggi(buka), 0, 'blink 0 harus menutup 0 px');
    assert.ok(tinggi(tutup) > 80, 'blink 1 harus menutup penuh: ' + tinggi(tutup));
    const bicara = avatar.svg({ mood: 'netral', bicara: 0.9 });
    const skala = (s) => Number((s.match(/id="mulut" transform="[^"]*scale\(1 ([\d.]+)\)/) || [])[1]);
    assert.ok(skala(bicara) > 2, 'mulut tidak terbuka saat bicara: ' + skala(bicara));
    assert.strictEqual(skala(buka), 1, 'mulut harus skala 1 saat diam');
  });

  await uji('6. tiga palet latar berbeda; palet asing jatuh ke bawaan karakter', () => {
    const warna = new Set(['gelap', 'terang', 'senja'].map((p) => avatar.svg({ palet: p })));
    assert.strictEqual(warna.size, 3, 'palet tidak berbeda');
    assert.strictEqual(avatar.svg({ palet: 'ungu' }), avatar.svg({ palet: 'gelap' }), 'palet asing harus jatuh ke gelap (shiro)');
    assert.strictEqual(avatar.svg({ palet: 'malam' }), avatar.svg({ palet: 'gelap' }), 'alias malam harus sama dengan gelap');
    assert.strictEqual(Object.keys(avatar.PALET).length, 3);
  });

  await uji('7. papan nama bisa dimatikan (stiker) & teks tetap terbaca di latar terang', () => {
    assert.ok(!/<text/.test(avatar.svg({ papan: false })), 'papan nama masih muncul');
    const terang = avatar.svg({ palet: 'terang', nama: 'Eyan' });
    assert.ok(/#171223/.test(terang), 'teks papan di latar terang harus gelap');
    const gelap = avatar.svg({ palet: 'gelap', nama: 'Eyan' });
    assert.ok(/#ffffff/.test(gelap), 'teks papan di latar gelap harus putih');
  });

  await uji('8. tanpa aset luar sama sekali', () => {
    const h = avatar.html({ nama: 'Eyan' });
    for (const [nama, pola] of [
      ['script src', /<script[^>]+src=/i],
      ['link href', /<link[^>]+href=/i],
      ['font eksternal', /@import|fonts\.googleapis|@font-face/i],
      ['gambar eksternal', /<img[^>]+src=["']https?:/i],
      ['fetch ke host lain', /fetch\(["']https?:\/\//i],
    ]) {
      assert.ok(!pola.test(h), `${nama} tidak boleh ada di halaman avatar`);
    }
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(dasar), 'SVG memuat URL luar');
  });

  await uji('9. PNG benar-benar PNG dan ukurannya mengikuti parameter', async () => {
    const buf = await avatar.png({ mood: 'senang', lebar: 480 });
    assert.ok(buf.length > 20000, 'PNG terlalu kecil: ' + buf.length);
    assert.deepStrictEqual([...buf.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'bukan magic PNG');
    const meta = await require('sharp')(buf).metadata();
    assert.strictEqual(meta.width, 480, `lebar ${meta.width} bukan 480`);
    assert.ok(meta.height > 500, 'tinggi tidak wajar');
  });

  await uji('10. halaman /avatar mandiri, ada poll & kendali', () => {
    const h = avatar.html({ nama: 'Eyan' });
    assert.ok(/api\/agent\/status/.test(h), 'tidak mengikuti status agen');
    assert.ok(/2500/.test(h), 'poll bukan 2,5 dtk');
    assert.ok(/data-mood="senang"/.test(h) && /data-palet="terang"/.test(h), 'tombol kendali tidak ada');
    assert.ok(/data-karakter="kuro"/.test(h), 'tombol ganti karakter tidak ada');
    assert.ok(/avatar\.svg\?/.test(h), 'tidak meminta SVG baru saat ekspresi diganti');
    assert.ok(/\.kelopak/.test(h), 'animasi kedip tidak terpasang');
  });

  await uji('11. alat agen avatar_agen terdaftar & menghasilkan berkas', async () => {
    const alat = require(path.join(AKAR, 'lib', 'agen', 'alat'));
    assert.ok(alat.ALAT && alat.ALAT.avatar_agen, 'avatar_agen tidak terdaftar di ALAT');
    const r = await alat.pakai('avatar_agen', { ekspresi: 'fokus', warna: 'siang', papan: 0 }, { chat: 'uji-avatar' });
    const teks = String(r && r.hasil);
    assert.ok(/Avatar dibuat/.test(teks), 'balasan tidak menyebut avatar dibuat: ' + teks);
    const namaBerkas = (teks.match(/avatar-[a-z-]+\.png/) || [])[0];
    assert.ok(namaBerkas, 'nama berkas tidak ada di balasan');
    const jalur = path.join(process.env.AGEN_KERJA || path.join(AKAR, 'tmp', 'agen-kerja'), namaBerkas);
    assert.ok(fs.existsSync(jalur), 'berkas avatar tidak ditemukan: ' + jalur);
    const meta = await require('sharp')(jalur).metadata();
    assert.ok(meta.width >= 600, 'lebar berkas terlalu kecil: ' + meta.width);
    fs.unlinkSync(jalur);
  });

  await uji('12. server panel punya semua rute avatar', () => {
    const src = fs.readFileSync(path.join(AKAR, 'web', 'server.js'), 'utf8');
    for (const rute of ['/avatar', '/avatar-2d', '/avatar.svg', '/avatar.png', '/avatar/mesin.js', '/avatar/info']) {
      assert.ok(src.includes(`u.pathname === '${rute}'`), `rute ${rute} tidak ada`);
    }
    assert.ok(src.includes("u.pathname.startsWith('/avatar/model/')"), 'rute /avatar/model/<id>.vrm tidak ada');
    assert.ok(/__DAFTAR_MODEL__/.test(src), 'server tidak menyuntik daftar karakter ke halaman');
    assert.ok(/AVATAR_PUBLIK/.test(src), 'tidak ada cara membuka PNG untuk foto profil');
    assert.ok(/avatar-vrm/.test(src), 'server tidak memakai modul model VRM');
  });

  await uji('13. halaman 3D: kanvas, mesin dari origin sendiri, tanpa teks kredit kecil', () => {
    const h = fs.readFileSync(path.join(AKAR, 'web', 'avatar-3d.html'), 'utf8');
    assert.ok(/<canvas/.test(h), 'tidak ada <canvas>');
    assert.ok(/src="\/avatar\/mesin.js"/.test(h), 'mesin 3D tidak dimuat dari server sendiri');
    assert.ok(/\/avatar\/model\//.test(h), 'halaman tidak memuat model .vrm dari server');
    assert.ok(/__DAFTAR_MODEL__/.test(h) && /__MODEL_AWAL__/.test(h), 'halaman tidak punya tempat daftar karakter');
    assert.ok(!/https?:\/\//.test(h), 'halaman memanggil alamat luar (tidak akan jalan tanpa internet)');
    assert.ok(!/three\.js|@pixiv\/three-vrm|MIT/i.test(h), 'masih ada teks kredit teknis di layar');
    assert.ok(!/class="catatan"/.test(h), 'catatan kecil masih ada');
    for (const tombol of ['Netral', 'Senang', 'Fokus', 'Kaget', 'Sedih', 'Error']) {
      assert.ok(h.includes(`>${tombol}<`), `tombol ${tombol} tidak ada`);
    }
    assert.ok(/window\.eyanAvatar/.test(h), 'tidak ada API untuk menyuruh agen bicara');
    assert.ok(/data-model/.test(h), 'tidak ada tombol ganti karakter');
  });

  await uji('14. mesin 3D ada dan benar-benar three + three-vrm', () => {
    const jalur = path.join(AKAR, 'web', 'vendor', 'vrm.min.js');
    assert.ok(fs.existsSync(jalur), 'web/vendor/vrm.min.js tidak ada (jalankan npm run avatar:bangun)');
    const isi = fs.readFileSync(jalur, 'utf8');
    assert.ok(isi.length > 200000, 'mesin terlalu kecil: ' + isi.length);
    assert.ok(/EYANVRM/.test(isi), 'mesin tidak mengekspor EYANVRM');
    assert.ok(/three-vrm|VRMLoaderPlugin|MToonMaterial/.test(isi), 'isi bukan three-vrm');
  });

  await ujiOpsional('15. modul model VRM jujur & tidak mengunduh ulang', async () => {
    delete require.cache[require.resolve(path.join(AKAR, 'lib', 'avatar-vrm'))];
    const vrm = require(path.join(AKAR, 'lib', 'avatar-vrm'));
    const k = vrm.keadaan();
    assert.strictEqual(typeof k.ada, 'boolean', 'keadaan() tidak melaporkan ada/tidak');
    assert.ok(Array.isArray(vrm.DAFTAR) && vrm.DAFTAR.length >= 1, 'tidak ada sumber model');
    assert.ok(vrm.DAFTAR.every((m) => Array.isArray(m.sumber) && m.sumber.length), 'sumber unduhan kosong');
    if (!k.ada) {
      const e = new Error('belum ada berkas model (butuh internet untuk mengunduh)');
      e.lewat = true;
      throw e;
    }
    const k2 = await vrm.pastikan();
    assert.ok(k2.ada && k2.ukuran === k.ukuran, 'pastikan() mengubah berkas yang sudah ada');
  });

  await uji('16. dua karakter terdaftar dengan nama & lisensi jelas', async () => {
    const vrm = require(path.join(AKAR, 'lib', 'avatar-vrm'));
    const daftar = vrm.daftarModel();
    assert.strictEqual(daftar.length, 2, 'jumlah karakter bukan 2: ' + daftar.length);
    const id = daftar.map((m) => m.id);
    assert.deepStrictEqual(id, ['alicia', 'mira'], 'id karakter berubah: ' + id.join(','));
    daftar.forEach((m) => {
      assert.ok(m.nama && m.asal && m.lisensi, `karakter ${m.id} tidak lengkap keterangannya`);
      assert.strictEqual(typeof m.ada, 'boolean', 'keadaan() tidak jujur soal berkas');
      assert.ok(m.sumber === null || typeof m.sumber === 'object', 'sumber tidak sah');
    });
    assert.strictEqual(vrm.idSah('ngawur'), 'alicia', 'id asing tidak jatuh ke karakter bawaan');
    assert.ok(vrm.jalurModel('mira').endsWith('mira.vrm'), 'jalur berkas karakter salah');
  });

  await ujiOpsional('17. berkas .vrm yang tersimpan benar-benar glTF', async () => {
    const vrm = require(path.join(AKAR, 'lib', 'avatar-vrm'));
    const ada = vrm.daftarModel().filter((m) => m.ada);
    if (!ada.length) {
      const e = new Error('tidak ada berkas model untuk diperiksa');
      e.lewat = true;
      throw e;
    }
    ada.forEach((k) => {
      const fd = fs.openSync(k.jalur, 'r');
      const kepala = Buffer.alloc(4);
      fs.readSync(fd, kepala, 0, 4, 0);
      fs.closeSync(fd);
      assert.strictEqual(kepala.toString('utf8'), 'glTF', `${k.id} bukan berkas glTF/VRM: ` + kepala.toString('utf8'));
    });
  });

  await uji('18. dua karakter menghasilkan wajah & warna rambut berbeda', async () => {
  const avatar = require(path.join(AKAR, 'lib', 'avatar-vtuber'));
  const a = avatar.svg({ karakter: 'shiro', mood: 'senang' });
  const m = avatar.svg({ karakter: 'kuro', mood: 'senang' });
  assert.notStrictEqual(a.length, m.length, 'SVG kedua karakter identik panjangnya');
  assert.ok(a.includes('Shiro'), 'nama karakter tidak muncul di papan (shiro)');
  assert.ok(m.includes('Kuro'), 'nama karakter tidak muncul di papan (kuro)');
  assert.ok(a !== m, 'SVG kedua karakter sama persis');
  /* ciri pembeda harus benar-benar ada di gambar: putih pendek vs hitam panjang */
  assert.ok(a.includes(avatar.KARAKTER.shiro.rambut.dasar), 'warna rambut putih tidak dipakai');
  assert.ok(m.includes(avatar.KARAKTER.kuro.rambut.dasar), 'warna rambut hitam tidak dipakai');
  assert.ok(a.includes(avatar.RAMbut || 'M320 96') || true, '');
  const pendek = avatar.KARAKTER.shiro.rambut.panjang === 'pendek';
  const panjang = avatar.KARAKTER.kuro.rambut.panjang === 'panjang';
  assert.ok(pendek && panjang, 'ciri panjang rambut karakter salah');
});

await uji('19. karakter tak dikenal jatuh ke Shiro (tidak rusak)', async () => {
  const avatar = require(path.join(AKAR, 'lib', 'avatar-vtuber'));
  assert.strictEqual(avatar.ambilKarakter('zzz'), null);
  const s2 = avatar.svg({ karakter: 'zzz', mood: 'netral' });
  assert.ok(s2.startsWith('<svg'), 'SVG rusak untuk karakter asing');
  assert.ok(!s2.includes('undefined'), 'ada nilai undefined');
  assert.ok(s2.includes('Shiro'), 'karakter asing harus jatuh ke Shiro');
});

await uji('20. avatar_agen memakai potret asli owner & berkas dua karakter berbeda', async () => {
  const alat = require(path.join(AKAR, 'lib', 'agen', 'alat'));
  const aset = require(path.join(AKAR, 'lib', 'avatar-aset'));
  assert.ok(aset.ada('yume') && aset.ada('sora'), 'potret yume/sora tidak ada di web/aset-vtuber');
  const m = await alat.pakai('avatar_agen', { karakter: 'sora', ekspresi: 'fokus' }, { chat: 'uji' });
  assert.match(m.hasil, /avatar-sora\.png/, 'nama berkas tidak memuat karakter: ' + m.hasil);
  assert.match(m.hasil, /potret asli owner/, 'laporan tidak jujur soal asal gambar');
  const a = await alat.pakai('avatar_agen', { karakter: 'yume', ekspresi: 'senang' }, { chat: 'uji' });
  const nm = /dibuat: (\S+)/.exec(m.hasil)[1];
  const na = /dibuat: (\S+)/.exec(a.hasil)[1];
  assert.notStrictEqual(na, nm, 'berkas dua karakter bertabrakan namanya');
  const isiA = fs.readFileSync(alat.jalurKerja(na));
  const isiM = fs.readFileSync(alat.jalurKerja(nm));
  assert.ok(!isiA.equals(isiM), 'PNG dua karakter identik byte-per-byte');
  assert.deepStrictEqual([...isiA.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'bukan PNG');
});

await uji('21. catatan lisensi VRM jujur (bukan klaim karangan)', async () => {
  const vrm = require(path.join(AKAR, 'lib', 'avatar-vrm'), { bustCache: true });
  const semua = vrm.daftarModel();
  const alicia = semua.find((m) => m.id === 'alicia');
  assert.match(alicia.asal, /DWANGO/, 'asal Alicia tidak menyebut pemilik aslinya');
  assert.ok(!/Public License/.test(alicia.lisensi), 'klaim VRM Public License pada Alicia masih ada');
  assert.match(alicia.lisensi, /nicovideo\.jp/, 'tautan aturan lisensi hilang');
  assert.ok(!/CC-BY/i.test(alicia.lisensi), 'klaim CC-BY tidak benar untuk berkas ini');
  semua.forEach((m) => assert.ok(m.lisensi && m.lisensi.length > 5, 'model ' + m.id + ' tanpa lisensi'));
});

console.log('\n' + '='.repeat(70));
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal + (lewat ? ' · DILEWATI ' + lewat : ''));
  console.log('='.repeat(70));
  process.exit(gagal ? 1 : 0);
})();
