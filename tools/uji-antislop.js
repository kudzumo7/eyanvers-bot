'use strict';
/* ============================================================================
 * UJI ANTI-SLOP & UNSLOP
 *
 * Yang diperiksa — semuanya dengan teks sungguhan, bukan klaim:
 *   1. Enam jenis sampah bahasa benar-benar terdeteksi.
 *   2. Pembersihan membuang sampahnya TANPA mengubah isi kalimat.
 *   3. Tidak salah tuduh: teks wajar harus utuh (ini yang paling penting —
 *      pembersih yang terlalu rakus merusak jawaban yang sudah benar).
 *   4. Prefiks perintah (.stiker, .menu) tidak boleh ikut dirusak.
 *   5. Kunci API yang tercetak tidak sengaja → disamarkan, bukan dibuang.
 *   6. Jawaban rusak ([object Object], undefined, NaN) → DIBLOKIR.
 *   7. Teks kepanjangan → dipotong dengan penanda yang jujur.
 *   8. Agen: jawaban slop dari model keluar dalam bentuk bersih.
 *   9. Agen: jawaban rusak tidak dikirim sama sekali.
 *  10. Alat `unslop` terdaftar, jalan, dan muncul di menu.
 *  11. Aturan anti-slop benar-benar masuk ke prompt agen.
 *
 * Jalankan: node tools/uji-antislop.js
 * ========================================================================== */
const assert = require('assert');
const anti = require('../lib/agen/anti-slop');

let lulus = 0; let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus++; console.log('✅ ' + nama); }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};

(async () => {
  await cek('1. pembuka & penutup kosong terdeteksi', () => {
    const t = 'Tentu! Berikut adalah cara membuat stiker. Kirim gambar. Semoga membantu! Jangan ragu bertanya.';
    const m = anti.deteksi(t);
    for (const pola of ['pembuka-kosong', 'pembuka-berikut', 'penutup-kosong']) {
      assert.ok(m.includes(pola), pola + ' tidak terdeteksi (dapat: ' + m.join(',') + ')');
    }
  });

  await cek('2. mengaku AI, klise, basa-basi, emoji & seru berlebih terdeteksi', () => {
    const t = 'Sebagai AI, saya akan membantu. Di era digital yang berkembang, perlu diingat bahwa ini penting!!! 😀😀😀 — ya — memang — benar.';
    const m = anti.deteksi(t);
    for (const pola of ['mengaku-ai', 'klise-era', 'basa-basi', 'emoji-berlebih', 'seru-berulang', 'em-dash-berlebih']) {
      assert.ok(m.includes(pola), pola + ' tidak terdeteksi (dapat: ' + m.join(',') + ')');
    }
  });

  await cek('3. pembersihan membuang sampah, isi kalimat tetap', () => {
    const asli = 'Tentu! Berikut adalah cara membuat stiker. Kirim gambar lalu balas dengan .stiker. Semoga membantu!';
    const r = anti.bersihkan(asli);
    assert.ok(!/tentu!/i.test(r), 'pembuka masih ada: ' + r);
    assert.ok(!/semoga membantu/i.test(r), 'penutup masih ada: ' + r);
    assert.ok(/kirim gambar lalu balas dengan \.stiker/i.test(r), 'isi hilang: ' + r);
    assert.ok(r.length < asli.length, 'tidak menyusut');
  });

  await cek('4. TIDAK salah tuduh pada teks wajar', () => {
    const wajar = [
      'Stiker dibuat dari gambar. Kirim fotonya, balas .stiker.',
      'Harga naik 10% mulai Senin karena biaya kirim.',
      'Aku belum bisa membuka foto itu — kuncinya belum dipasang.',
      'Jadwal sholat Maghrib 18.02 WIB, Isya 19.14 WIB.',
      'Filenya 2,4 MB, sudah kukirim ulang.',
    ];
    for (const t of wajar) {
      const r = anti.periksa(t);
      assert.strictEqual(r.teks, t, 'teks wajar malah diubah: ' + JSON.stringify(r.teks));
      assert.strictEqual(r.masalah.length, 0, 'teks wajar dituduh: ' + r.masalah.join(','));
    }
  });

  await cek('5. prefiks perintah tidak dirusak', () => {
    const t = 'Coba balas .stiker atau .menu ya.';
    assert.strictEqual(anti.bersihkan(t), t);
  });

  await cek('6. kunci API yang bocor disamarkan, tidak dibuang', () => {
    const t = 'Kuncinya AQ.Ab8CONTOHUJISECARA000000000000000000000000000000000000 simpan baik-baik.';
    const r = anti.periksa(t);
    assert.ok(!r.teks.includes('Ab8RN6ItU9XzDIGRfbeOaDJaJh'), 'kunci masih utuh: ' + r.teks);
    assert.ok(/disamarkan/.test(r.teks), 'tidak ada penanda disamarkan');
    assert.ok(r.masalah.some((m) => m.startsWith('bocor-kunci')), 'kebocoran tidak dicatat');
  });

  await cek('7. jawaban rusak diblokir', () => {
    for (const t of ['Hasil: [object Object]', 'nilainya undefined', 'rasio NaN']) {
      const r = anti.periksa(t);
      assert.strictEqual(r.ok, false, 'tidak diblokir: ' + t);
    }
  });

  await cek('8. teks kepanjangan dipotong dengan penanda', () => {
    const panjang = 'kalimat panjang sekali. '.repeat(400);
    const r = anti.periksa(panjang, { maksPanjang: 500 });
    assert.ok(r.teks.length <= 560, 'masih kepanjangan: ' + r.teks.length);
    assert.match(r.teks, /dipotong/);
    assert.ok(r.masalah.includes('kepanjangan'));
  });

  await cek('9. agen mengirim jawaban yang sudah bersih', async () => {
    const inti = require('../lib/agen/inti');
    const terkirim = [];
    const hasil = await inti.tangani({
      pesan: 'halo', chat: 'uji-slop', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) },
      tanya: async () => 'Tentu! Berikut adalah jawabannya: bot aktif dan siap. Semoga membantu!',
      tinjau: false, ingatan: null,
    });
    assert.strictEqual(terkirim.length, 1);
    assert.ok(!/tentu!/i.test(terkirim[0]), 'masih ada pembuka slop: ' + terkirim[0]);
    assert.ok(/bot aktif dan siap/.test(terkirim[0]), 'isi hilang: ' + terkirim[0]);
    assert.ok(Array.isArray(hasil.slop) && hasil.slop.length, 'pelanggaran tidak dicatat di hasil');
  });

  await cek('10. jawaban rusak diganti pesan jujur, bukan didiamkan', async () => {
    /* Dulu uji ini menuntut "tidak ada yang dikirim". Tuntutan itu SALAH:
       diam membuat pengguna mengira bot mati padahal bot sedang menolak
       sampah. Yang wajib: sampahnya tidak lolos, DAN pengguna tetap dibalas. */
    const inti = require('../lib/agen/inti');
    const terkirim = [];
    await inti.tangani({
      pesan: 'halo', chat: 'uji-rusak', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) },
      tanya: async () => 'hasilnya [object Object]',
      tinjau: false, ingatan: null,
    });
    assert.strictEqual(terkirim.length, 1, 'pengguna tidak dibalas sama sekali');
    assert.ok(!terkirim[0].includes('[object Object]'), 'sampah tetap terkirim: ' + terkirim[0]);
    assert.match(terkirim[0], /rusak/i);
  });

  await cek('11. alat unslop terdaftar, jalan, dan ada di menu', async () => {
    const alat = require('../lib/agen/alat');
    assert.ok(alat.ALAT.unslop, 'alat unslop tidak ada');
    assert.ok(alat.ALAT.unslop.parameter.teks, 'tanpa parameter teks');
    assert.match(alat.menuTeks().toLowerCase(), /rapikan teks/);
    const r = await alat.ALAT.unslop.jalankan({ teks: 'Tentu! Kopi enak. Semoga membantu!!!' });
    assert.ok(!/tentu!/i.test(r.hasil), 'tidak membersihkan: ' + r.hasil);
    assert.match(r.hasil, /Kopi enak/);
  });

  await cek('12. aturan anti-slop masuk ke prompt agen', () => {
    const inti = require('../lib/agen/inti');
    const prompt = inti.susunPrompt({ pengirim: 'uji' });
    assert.match(prompt, /Tanpa "Tentu!"/);
    assert.match(prompt, /Semoga membantu/);
    assert.ok(anti.ATURAN_PROMPT.length > 100, 'aturan terlalu pendek');
  });

  await cek('13. label UI dipangkas jadi 1–4 kata', () => {
    assert.strictEqual(anti.label('sedang memuat data pengguna sekarang'), 'Sedang memuat data pengguna');
    assert.strictEqual(anti.label('siaga'), 'Siaga');
    assert.strictEqual(anti.label(''), '');
  });

  await cek('14. statistik tercatat (bukan klaim)', () => {
    anti.nolkan();
    anti.periksa('Tentu! halo!');
    const s = anti.angka();
    assert.ok(s.diperiksa >= 1, 'tidak menghitung pemeriksaan');
    assert.ok(s.dibersihkan >= 1, 'tidak menghitung pembersihan');
  });

  console.log('\n=================================================');
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
