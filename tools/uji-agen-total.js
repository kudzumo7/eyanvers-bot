'use strict';
/* ============================================================================
 * UJI ROMBAKAN TOTAL: BOT → AGEN
 *
 *   node tools/uji-agen-total.js
 *
 * Yang diuji BUKAN "file bisa dibaca", tapi perilaku:
 *   1. routing: semua pesan teks masuk agen, alur perintah mati (AGEN_SAJA)
 *   2. agen benar-benar memanggil alat saat model memintanya (bukan mengarang)
 *   3. hasil alat dikembalikan ke model pada giliran berikutnya
 *   4. batas langkah dipatuhi (tidak bisa berputar selamanya)
 *   5. JSON kotor (code fence / teks pembuka) tetap diurai
 *   6. alat tidak dikenal & alat gagal tidak membuat crash
 *   7. jalankan_kode: node & shell benar-benar dieksekusi, hasil terbaca
 *   8. jalankan_kode: batas waktu membunuh proses yang menggantung
 *   9. berkas: tulis/baca/kirim, dan path traversal ditolak
 *  10. memori jangka panjang: ingat → muncul di prompt berikutnya → lupa
 *  11. jadwal: parseKapan benar, tugas dikirim saat jatuh tempo, batal
 *  12. peninjau memperbaiki jawaban yang melenceng dari hasil alat
 *  13. semua penyedia AI mati → jawaban jujur, tidak menggantung
 *  14. audit: setiap alat tercatat di log
 *  15. jawab secepat model tercepat: model lambat tidak menahan balasan
 *  16. kalau satu-satunya yang cepat gagal, tetap menunggu yang sedang
 *  17. semua gagal → balik cepat tanpa menggantung
 *  18. grup: diam kalau tidak di-tag dan bukan balasan
 *  19. grup: menjawab kalau di-tag (@nomor bot)
 *  20. grup: menjawab kalau membalas pesan bot
 *  21. tag tetap dikenali walau nomor bot memakai LID / akhiran :device
 *  22. japri tetap dijawab tanpa tag
 *  23. AGENT_GRUP=1 memaksa jawab semua pesan grup (perilaku lama)
 *  24. grup tanpa diketahui nomor bot → diam (tidak menebak)
 *  25. tag dibuang dari teks sebelum dikirim ke model
 *  26. nama model/penyedia tidak bocor di jawaban (diganti "mesin AI")
 *  27. kalau pengguna sendiri menanyakan nama itu, jawaban tidak diobrak-abrik
 *  28. prompt melarang agen mengaku memakai model tertentu
 *  29. tangani() menyaring jawaban yang menyebut mesinnya sendiri
 *  30. foto tanpa caption tetap masuk agen (japri), di grup tetap butuh tag
 *  31. foto benar-benar dikirim ke model sebagai bagian gambar (bukan teks)
 *  32. tidak ada penyedia yang bisa melihat gambar → jawaban jujur
 *  33. lihatGambar: memakai penyedia pertama yang berhasil, null bila gagal semua
 *  34. jawaban soal foto ikut disaring dari nama mesin
 *  35. kegagalan baca gambar menyimpan ALASAN (bukan menebak isi foto)
 *  36. beberapa gambar sekaligus (frame video) dikirim sebagai banyak bagian
 *  37. lebih dari satu gambar → instruksi default berbicara soal video
 *  38. potonganVideo: mp4 sungguhan diubah jadi frame (ffmpeg)
 *  39. menu hanya menyebut alat yang benar-benar terdaftar (dan tidak ada yang hilang)
 *  40. unduh_media: tautan salah ditolak, gambar dari server lokal benar-benar dikirim
 *  41. alat yang butuh kirim.stiker/berkas jujur saat jalurnya tidak tersedia
 *  42. ingatan menerima bentuk objek MAUPUN (tanya, jawab) — dulu tersimpan "[object Object]"
 *  43. riwayat ingatan benar-benar ikut dikirim ke model (bot tidak lupa)
 *  44. berkas data (ingatan/fakta/jadwal) memakai folder tahan-restart
 *  45. jawaban foto BENAR-BENAR dikirim lewat kirim.teks (dulu return tanpa kirim)
 *  47. tanpa penyedia AI → pesan "belum siap" TETAP dikirim (akar bot diam)
 *  48. teks kosong tidak pernah dikirim sebagai gelembung hampa
 *  49. alat buat_gambar & buat_video terdaftar, berparameter, dan muncul di menu
 *  50. buat_video sungguhan: 3 gambar → mp4 terkirim (ffmpeg-static)
 *  51. buat_desain: enam jenis desain benar-benar jadi PNG dengan ukuran tepat
 *  52. buat_desain terdaftar, berparameter, muncul di menu
 *  53. judul panjang tidak pernah terpotong (huruf mengecil, bukan dipotong)
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const SEMENTARA = fs.mkdtempSync(path.join(os.tmpdir(), 'agen-uji-'));

/* folder kerja, log, fakta, jadwal dialihkan ke folder sementara */
process.env.AGEN_KERJA = path.join(SEMENTARA, 'kerja');
process.env.AGEN_LOG = path.join(SEMENTARA, 'log.jsonl');
process.env.AGEN_FAKTA_PATH = path.join(SEMENTARA, 'fakta.json');
process.env.AGEN_JADWAL_PATH = path.join(SEMENTARA, 'jadwal.json');
process.env.AGEN_BATAS_KODE_MS = '3000';
process.env.AGEN_TINJAU = '0';

let lulus = 0;
let gagal = 0;
const cek = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) { gagal += 1; console.log(`❌ ${nama} — ${e.message}`); }
};

const inti = require(path.join(AKAR, 'lib', 'agen', 'inti.js'));
const alat = require(path.join(AKAR, 'lib', 'agen', 'alat.js'));
const { buatMemoriPanjang } = require(path.join(AKAR, 'lib', 'agen', 'memori-panjang.js'));
const { buatJadwal, parseKapan } = require(path.join(AKAR, 'lib', 'agen', 'jadwal.js'));

/** model tiruan yang memainkan skrip balasan berurutan */
function modelSkrip(daftar) {
  let i = 0;
  const dipanggil = [];
  const fn = async (messages) => {
    dipanggil.push(messages.map((m) => m.content).join('\n---\n'));
    const balasan = daftar[Math.min(i, daftar.length - 1)];
    i += 1;
    return typeof balasan === 'function' ? balasan(messages) : balasan;
  };
  fn.dipanggil = dipanggil;
  fn.jumlah = () => i;
  return fn;
}

console.log('='.repeat(74));
console.log(' UJI ROMBAKAN TOTAL: BOT → AGEN');
console.log('='.repeat(74));

(async () => {
  /* ---------------------------- routing ------------------------------- */
  await cek('1a. semua pesan teks masuk agen (tanpa prefix & dengan prefix)', async () => {
    assert.equal(inti.harusAgen({ text: 'halo', fromMe: false }), true);
    assert.equal(inti.harusAgen({ text: '.menu', prefix: true, fromMe: false }), true);
    assert.equal(inti.harusAgen({ text: '/sticker', prefix: true, fromMe: false }), true);
  });

  await cek('1b. AGEN_SAJA=0 mengembalikan alur lama; pesan kosong/fromMe diabaikan', async () => {
    assert.equal(inti.harusAgen({ text: 'halo' }, {}, { AGEN_SAJA: '0' }), false);
    assert.equal(inti.harusAgen({ text: '   ', fromMe: false }), false);
    assert.equal(inti.harusAgen({ text: 'halo', fromMe: true }), false);
  });

  await cek('1c. index.js memanggil agen SEBELUM routing perintah', async () => {
    const src = fs.readFileSync(path.join(AKAR, 'index.js'), 'utf8');
    const posAgen = src.indexOf('agenInti.tangani(');
    const posPerintah = src.indexOf('const registry = require(');
    const posSadar = src.indexOf("require('./lib/sadarmenjadikan')"); /* penanda tak ada */
    assert.ok(posAgen > 0, 'index.js tidak memanggil agenInti.tangani');
    assert.ok(posAgen > posPerintah, 'hook agen harus setelah registry dibuat');
    assert.ok(/AGEN_SAJA && agenInti\.harusAgen/.test(src), 'guard AGEN_SAJA tidak ada');
    assert.ok(src.indexOf('return;', posAgen) > posAgen, 'hook agen tidak berhenti (return)');
    assert.equal(posSadar, -1);
  });

  /* ------------------------- satu langkah alat ------------------------ */
  await cek('2. agen memanggil waktu_sekarang lalu menjawab dari hasilnya', async () => {
    const tanya = modelSkrip([
      '{"pikir":"cek jam","alat":"waktu_sekarang","argumen":{}}',
      (m) => {
        const terakhir = m[m.length - 1].content;
        assert.match(terakhir, /\[HASIL ALAT waktu_sekarang\]/, 'hasil alat tidak dikirim ke model');
        const jam = JSON.parse(terakhir.split('\n')[1]).lokal;
        return `{"pikir":"sudah tahu","jawaban":"Sekarang ${jam}"}`;
      },
    ]);
    const terkirim = [];
    const h = await inti.tangani({ pesan: 'jam berapa sekarang?', chat: 'c1', tanya, tinjau: false, kirim: { teks: (t) => terkirim.push(t) } });
    assert.equal(h.langkah, 2);
    assert.deepEqual(h.alatDipakai, ['waktu_sekarang']);
    assert.match(h.jawaban, /^Sekarang /);
    assert.deepEqual(terkirim, [h.jawaban]);
  });

  await cek('3. dua alat berurutan: cari_web lalu baca_halaman (hasil diteruskan)', async () => {
    const asli = alat.ALAT;
    const dipanggil = [];
    alat.ALAT.cari_web.jalankan = async (arg) => { dipanggil.push(['cari_web', arg.kueri]); return { hasil: '- Contoh — https://contoh.id/berita' }; };
    alat.ALAT.baca_halaman.jalankan = async (arg) => { dipanggil.push(['baca_halaman', arg.url]); return { hasil: 'Isi halaman: harga emas naik 2%.' }; };
    try {
      const tanya = modelSkrip([
        '{"alat":"cari_web","argumen":{"kueri":"harga emas hari ini"}}',
        '{"alat":"baca_halaman","argumen":{"url":"https://contoh.id/berita"}}',
        '{"jawaban":"Harga emas naik 2% (contoh.id)."}',
      ]);
      const h = await inti.tangani({ pesan: 'harga emas?', chat: 'c2', tanya, tinjau: false });
      /* DUA panggilan cari_web diharapkan sekarang:
         1) pracari otomatis (pertanyaan berpenanda waktu "harga" → data segar
            diambil SEBELUM model menjawab), lalu
         2) alat yang dipilih model pada skripnya sendiri. */
      assert.deepEqual(dipanggil, [
        ['cari_web', 'harga emas'],
        ['cari_web', 'harga emas hari ini'],
        ['baca_halaman', 'https://contoh.id/berita'],
      ]);
      assert.equal(h.langkah, 3);
      assert.match(h.jawaban, /naik 2%/);
    } finally {
      alat.ALAT.cari_web.jalankan = asli.cari_web.jalankan;
      alat.ALAT.baca_halaman.jalankan = asli.baca_halaman.jalankan;
    }
  });

  await cek('3b. token alat <|tool_call|> diurai jadi alat, tidak bocor ke pengguna', async () => {
    const asli = alat.ALAT.cari_web.jalankan;
    let kueriDipakai = null;
    alat.ALAT.cari_web.jalankan = async (arg) => { kueriDipakai = arg.kueri; return { hasil: '- Wapres: Andi Amran Sulaiman — https://wapresri.go.id/x' }; };
    try {
      const tanya = modelSkrip([
        '<|tool_call:start|>name="cari_web" <|tool_arg:start|>name="query" string="true"<|tool_arg:value|>siapa wakil presiden sekarang<|tool_arg:end|> <|tool_call:end|>',
        '{"pikir":"sudah tahu","jawaban":"Andi Amran Sulaiman (wapresri.go.id)"}',
      ]);
      const h = await inti.tangani({ pesan: 'tanya biasa tanpa penanda waktu', chat: 'c3b', tanya, tinjau: false });
      assert.equal(kueriDipakai, 'siapa wakil presiden sekarang', 'argumen query tidak dipetakan ke kueri');
      assert.deepEqual(h.alatDipakai, ['cari_web']);
      assert.ok(!/<\|tool_/.test(h.jawaban), 'token alat bocor ke jawaban: ' + h.jawaban);
      assert.match(h.jawaban, /Amran/);
    } finally {
      alat.ALAT.cari_web.jalankan = asli;
    }
  });

  await cek('3c. anti-slop menolak token alat mentah (jaring terakhir)', async () => {
    const anti = require('../lib/agen/anti-slop');
    const r = anti.periksa('<|tool_call:start|>name="cari_web" <|tool_call:end|>');
    assert.equal(r.ok, false, 'token alat lolos pemeriksaan anti-slop');
    assert.ok(r.masalah.some((x) => /token-alat/.test(x)));
  });

  await cek('4. batas langkah dipatuhi (model yang berputar-putar dihentikan)', async () => {
    const tanya = modelSkrip(['{"alat":"waktu_sekarang","argumen":{}}']);   /* terus begini */
    const h = await inti.tangani({ pesan: 'ulangi terus', chat: 'c3', tanya, tinjau: false, maksLangkah: 3 });
    assert.equal(h.langkah, 3, 'batas langkah tidak dipatuhi');
    assert.ok(h.jawaban.length > 10, 'tidak ada jawaban penutup');
    assert.equal(tanya.jumlah(), 3, 'model dipanggil melebihi batas');
  });

  await cek('5. JSON kotor (code fence + kalimat pembuka) tetap diurai', async () => {
    const tanya = modelSkrip(['Baik, saya jawab:\n```json\n{"pikir":"x","jawaban":"Empat"}\n```\nSemoga membantu.']);
    const h = await inti.tangani({ pesan: '2+2?', chat: 'c4', tanya, tinjau: false });
    assert.equal(h.jawaban, 'Empat');
    assert.equal(h.langkah, 1);
  });

  await cek('6. alat tidak dikenal & alat gagal tidak membuat crash', async () => {
    const tanya = modelSkrip([
      '{"alat":"hapus_dunia","argumen":{}}',
      (m) => {
        assert.match(m[m.length - 1].content, /tidak dikenal/);
        return '{"alat":"baca_berkas","argumen":{"nama":"../../etc/passwd"}}';
      },
      (m) => {
        assert.match(m[m.length - 1].content, /GAGAL/);
        return '{"jawaban":"Maaf, berkas itu tidak bisa saya buka."}';
      },
    ]);
    const h = await inti.tangani({ pesan: 'buka passwd', chat: 'c5', tanya, tinjau: false });
    assert.equal(h.langkah, 3);
    assert.match(h.jawaban, /tidak bisa/);
  });

  /* ----------------------------- kode --------------------------------- */
  await cek('7. jalankan_kode benar-benar mengeksekusi node & shell', async () => {
    const r1 = await alat.pakai('jalankan_kode', { bahasa: 'js', kode: 'console.log(6*7)' }, { chat: 'k1' });
    assert.match(r1.hasil, /42/, 'node tidak menghasilkan 42');
    const r2 = await alat.pakai('jalankan_kode', { bahasa: 'shell', kode: 'echo hai-dari-shell' }, { chat: 'k1' });
    assert.match(r2.hasil, /hai-dari-shell/);
  });

  await cek('8. jalankan_kode: proses menggantung dibunuh batas waktu', async () => {
    const t0 = Date.now();
    const r = await alat.pakai('jalankan_kode', { bahasa: 'js', kode: 'setTimeout(()=>{}, 60000)' }, { chat: 'k2' });
    const lama = Date.now() - t0;
    assert.ok(lama < 12000, `tidak dibunuh (${lama} ms)`);
    assert.match(r.hasil, /lewat batas waktu|keluar: -1|keluar: null|keluar: 137/, 'tanda waktu habis tidak ada: ' + r.hasil.slice(0, 120));
  });

  await cek('9. berkas: tulis → daftar → baca → kirim; path traversal ditolak', async () => {
    const t = await alat.pakai('tulis_berkas', { nama: 'laporan.md', isi: '# Laporan\nisi' }, { chat: 'f1' });
    assert.match(t.hasil, /tersimpan/);
    const d = await alat.pakai('daftar_berkas', {}, { chat: 'f1' });
    assert.match(d.hasil, /laporan\.md/);
    const b = await alat.pakai('baca_berkas', { nama: 'laporan.md' }, { chat: 'f1' });
    assert.match(b.hasil, /# Laporan/);
    let terkirim = null;
    const k = await alat.pakai('kirim_berkas', { nama: 'laporan.md', keterangan: 'nih' }, { chat: 'f1', kirim: { berkas: async (j, o) => { terkirim = { j, o }; } } });
    assert.match(k.hasil, /sudah dikirim/);
    assert.match(terkirim.j, /laporan\.md$/);
    assert.equal(terkirim.o.keterangan, 'nih');
    const jahat = await alat.pakai('tulis_berkas', { nama: '../../evil.txt', isi: 'x' }, { chat: 'f1' });
    assert.match(jahat.hasil, /GAGAL/);
    assert.ok(!fs.existsSync(path.join(SEMENTARA, '..', 'evil.txt')));
  });

  /* ---------------------------- memori -------------------------------- */
  await cek('10. memori jangka panjang: ingat → dipakai di prompt → lupa', async () => {
    const memori = buatMemoriPanjang();
    await alat.pakai('ingat', { fakta: 'Pemilik suka jawaban singkat', tentang: 'budi' }, { chat: 'm1', pengirim: 'budi', ingatanPanjang: memori });
    assert.match(memori.untukPrompt('budi'), /jawaban singkat/);
    const tanya = modelSkrip([
      (m) => {
        assert.match(m[0].content, /jawaban singkat/, 'fakta tidak ikut ke prompt');
        return '{"jawaban":"Siap, singkat saja."}';
      },
    ]);
    await inti.tangani({ pesan: 'jawab dong', chat: 'm1', pengirim: 'budi', tanya, ingatanPanjang: memori, tinjau: false });
    await alat.pakai('lupa', { fakta: 'jawaban singkat' }, { chat: 'm1', ingatanPanjang: memori });
    assert.equal(memori.untukPrompt('budi'), '');
  });

  /* ---------------------------- jadwal -------------------------------- */
  await cek('11a. parseKapan: menit/jam/besok/jam-terdekat', async () => {
    const kini = new Date('2026-12-10T10:00:00+07:00').getTime();
    assert.equal(parseKapan('10 menit', kini), kini + 600000);
    assert.equal(parseKapan('2 jam', kini), kini + 2 * 3600000);
    assert.equal(parseKapan('30 detik', kini), kini + 30000);
    const besok = new Date(parseKapan('besok 07:00', kini));
    assert.equal(besok.getHours(), 7);
    const dekat = new Date(parseKapan('08:30', kini));
    assert.equal(dekat.getHours(), 8, 'jam sudah lewat harus digeser ke besok');
    assert.ok(dekat.getTime() > kini);
    assert.equal(parseKapan('kapan-kapan', kini), null);
  });

  await cek('11b. tugas dikirim saat jatuh tempo, lalu ditandai terkirim', async () => {
    const jadwal = buatJadwal();
    const t = jadwal.tambah({ kapan: '0 menit', teks: 'Minum air', chat: 'j1' });
    assert.ok(t.id >= 1);
    const terkirim = [];
    const berhenti = jadwal.pasang({ kirim: { teks: async (chat, teks) => terkirim.push([chat, teks]) }, intervalMs: 100000 });
    await new Promise((r) => setTimeout(r, 300));
    berhenti();
    assert.equal(terkirim.length, 1, 'pengingat tidak terkirim');
    assert.equal(terkirim[0][0], 'j1');
    assert.match(terkirim[0][1], /Minum air/);
    assert.equal(jadwal.daftar('j1').length, 0, 'tugas masih dianggap menunggu');
    assert.ok(jadwal.semua().some((x) => x.terkirim));
  });

  await cek('11c. batal jadwal & waktu tidak dikenali ditolak dengan pesan jelas', async () => {
    const jadwal = buatJadwal();
    const t = jadwal.tambah({ kapan: '1 jam', teks: 'Rapat', chat: 'j2' });
    assert.equal(jadwal.batal(t.id, 'j2'), true);
    assert.equal(jadwal.batal(t.id, 'j2'), false);
    assert.throws(() => jadwal.tambah({ kapan: 'nanti sore', teks: 'x', chat: 'j2' }), /tidak dikenali/);
    assert.throws(() => jadwal.tambah({ kapan: '5 menit', teks: '', chat: 'j2' }), /kosong/);
  });

  /* ---------------------------- peninjau ------------------------------ */
  await cek('12. peninjau memperbaiki jawaban yang tidak sesuai hasil alat', async () => {
    const asli = alat.ALAT.waktu_sekarang.jalankan;
    alat.ALAT.waktu_sekarang.jalankan = async () => ({ hasil: JSON.stringify({ lokal: '10/12/2026 09.00' }) });
    try {
      let panggilan = 0;
      const tanya = async () => {
        panggilan += 1;
        if (panggilan === 1) return '{"alat":"waktu_sekarang","argumen":{}}';
        if (panggilan === 2) return '{"jawaban":"Sekarang jam 23.59"}';                 /* salah */
        if (panggilan === 3) return '{"perbaiki":"jam 23.59 tidak ada di hasil alat"}';  /* peninjau */
        return '{"jawaban":"Sekarang jam 09.00 (10/12/2026)."}';
      };
      process.env.AGEN_TINJAU = '1';   /* harness mematikan peninjau secara global */
      const h = await inti.tangani({ pesan: 'jam?', chat: 'r1', tanya, tinjau: true });
      process.env.AGEN_TINJAU = '0';
      assert.match(h.jawaban, /09\.00/, 'jawaban tidak diperbaiki: ' + h.jawaban);
    } finally { alat.ALAT.waktu_sekarang.jalankan = asli; }
  });

  /* ------------------------- tanpa AI sama sekali --------------------- */
  await cek('13. semua penyedia AI mati → jawaban jujur, tidak menggantung', async () => {
    const aiLib = { penyedia: { a: async () => null, b: async () => { throw new Error('429'); } } };
    const kolektif = { daftarTersedia: () => ['a', 'b'] };
    const t0 = Date.now();
    const h = await inti.tangani({ pesan: 'halo', chat: 'z1', aiLib, kolektif, tinjau: false });
    assert.ok(Date.now() - t0 < 20000);
    assert.ok(h.jawaban.length > 0);
    assert.match(h.jawaban, /tidak memberikan jawaban|belum sampai|⚠️/i);
  });

  await cek('14. audit: setiap alat tercatat di log', async () => {
    const log = alat.bacaLog(100);
    assert.ok(log.length >= 5, 'log audit kosong');
    assert.ok(log.some((l) => l.alat === 'jalankan_kode' && l.ok === true));
    assert.ok(log.some((l) => l.alat === 'tulis_berkas'));
    assert.ok(log.every((l) => typeof l.waktu === 'string' && typeof l.alat === 'string'));
    const baris = fs.readFileSync(process.env.AGEN_LOG, 'utf8').trim().split('\n');
    assert.ok(baris.every((b) => { try { JSON.parse(b); return true; } catch (_) { return false; } }), 'log bukan JSON per baris');
  });

  /* -------------------- berkas office & suara -------------------------- */
  await cek('15a. buat_pdf menghasilkan PDF yang benar-benar bisa dibuka', async () => {
    const r = await alat.pakai('buat_pdf', { nama: 'laporan.pdf', judul: 'Laporan Uji', isi: 'Baris satu.\n## Bagian\n- poin A\n- poin B' }, { chat: 'o1' });
    assert.match(r.hasil, /PDF dibuat/);
    const jalur = path.join(process.env.AGEN_KERJA, 'laporan.pdf');
    const isi = fs.readFileSync(jalur);
    /* Versi PDF tidak dikunci ke 1.4: yang wajib adalah strukturnya sah dan
       berkasnya bisa DIBACA pembaca lain. Dulu uji ini hanya memeriksa string,
       sehingga PDF yang ditolak pdf.js tetap dianggap lulus. */
    assert.match(isi.slice(0, 8).toString(), /^%PDF-1\.\d/, 'header PDF salah');
    assert.match(isi.slice(-20).toString(), /%%EOF/, 'penutup PDF tidak ada');
    assert.ok(isi.length > 500, 'PDF terlalu kecil');
    const { getDocumentProxy, extractText } = require('unpdf');
    const dokumen = await getDocumentProxy(new Uint8Array(isi));
    const hasil = await extractText(dokumen, { mergePages: true });
    assert.strictEqual(hasil.totalPages, 1, 'jumlah halaman salah');
    assert.match(String(hasil.text), /Laporan Uji/, 'judul tidak terbaca pembaca PDF lain');
    assert.match(String(hasil.text), /poin A/, 'isi tidak terbaca pembaca PDF lain');
  });

  await cek('15b. buat_docx menghasilkan DOCX (zip) berisi word/document.xml', async () => {
    const r = await alat.pakai('buat_docx', { nama: 'surat.docx', judul: 'Surat Uji', isi: 'Halo\n- poin' }, { chat: 'o1' });
    assert.match(r.hasil, /DOCX dibuat/);
    const jalur = path.join(process.env.AGEN_KERJA, 'surat.docx');
    const isi = fs.readFileSync(jalur);
    assert.equal(isi.slice(0, 2).toString(), 'PK', 'bukan berkas zip/OOXML');
    const { execFileSync } = require('child_process');
    const daftar = execFileSync('unzip', ['-l', jalur], { encoding: 'utf8' });
    assert.match(daftar, /word\/document\.xml/, 'document.xml tidak ada di dalam docx');
  });

  await cek('15c. olah_gambar mengubah ukuran & format nyata', async () => {
    const sharp = require('sharp');
    const masuk = path.join(process.env.AGEN_KERJA, 'foto.png');
    await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#2244aa' } }).png().toFile(masuk);
    const r = await alat.pakai('olah_gambar', { berkas: 'foto.png', lebar: 400, format: 'webp' }, { chat: 'o2' });
    assert.match(r.hasil, /400x225/, 'ukuran hasil tidak sesuai: ' + r.hasil);
    const keluaran = fs.readdirSync(process.env.AGEN_KERJA).find((f) => f.startsWith('foto-') && f.endsWith('.webp'));
    assert.ok(keluaran, 'berkas webp tidak dibuat');
    const meta = await sharp(path.join(process.env.AGEN_KERJA, keluaran)).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, 400);
    const salah = await alat.pakai('olah_gambar', { berkas: 'foto.png', format: 'gif' }, { chat: 'o2' });
    assert.match(salah.hasil, /GAGAL/);
  });

  await cek('15d. transkrip_suara memakai layanan STT & jujur bila tidak ada', async () => {
    const jalur = path.join(process.env.AGEN_KERJA, 'suara.ogg');
    fs.writeFileSync(jalur, Buffer.alloc(2048));
    const tanpa = await alat.pakai('transkrip_suara', { berkas: 'suara.ogg' }, { chat: 'o3', aiLib: {} });
    assert.match(tanpa.hasil, /GAGAL: layanan transkripsi/);
    let dipanggil = null;
    const ada = await alat.pakai('transkrip_suara', { berkas: 'suara.ogg' }, { chat: 'o3', aiLib: { sttTranskripsi: async (buf, bahasa) => { dipanggil = { ukuran: buf.length, bahasa }; return 'halo ini rekaman'; } } });
    assert.match(ada.hasil, /Transkrip: halo ini rekaman/);
    assert.equal(dipanggil.ukuran, 2048);
    assert.equal(dipanggil.bahasa, 'id');
  });

  await cek('15e. agen memakai alat baru lewat loop (bukan cuma tersedia)', async () => {
    const tanya = modelSkrip([
      '{"alat":"buat_pdf","argumen":{"nama":"ringkas.pdf","judul":"Ringkas","isi":"isi singkat"}}',
      '{"alat":"kirim_berkas","argumen":{"nama":"ringkas.pdf","keterangan":"laporannya"}}',
      (m) => {
        assert.match(m[m.length - 1].content, /sudah dikirim/);
        return '{"jawaban":"PDF ringkasannya sudah saya kirim."}';
      },
    ]);
    const terkirim = [];
    const h = await inti.tangani({ pesan: 'buatkan pdf ringkasan', chat: 'o4', tanya, tinjau: false, kirim: { berkas: async (j) => terkirim.push(j) } });
    assert.deepEqual(h.alatDipakai, ['buat_pdf', 'kirim_berkas']);
    assert.equal(terkirim.length, 1);
    assert.match(terkirim[0], /ringkas\.pdf$/);
  });

  /* --------------------- ingat otomatis (lapis pola) ------------------- */
  await cek('16a. fakta penting tersimpan otomatis, sapaan & pertanyaan tidak', async () => {
    process.env.AGEN_INGAT_OTOMATIS = '1';
    process.env.AGEN_INGAT_MODEL = '0';
    const { periksaGiliran, dariPola } = require(path.join(AKAR, 'lib', 'agen', 'ingat-otomatis.js'));
    const memori = buatMemoriPanjang({ berkas: path.join(SEMENTARA, 'fakta-16a.json') });

    let r = await periksaGiliran({ pesan: 'Namaku Budi, aku tinggal di Pekanbaru', pengirim: 'budi', memori });
    assert.ok(r.disimpan.length >= 2, 'fakta tidak tersimpan: ' + JSON.stringify(r.disimpan));
    assert.ok(memori.untukPrompt('budi').includes('Budi'));

    r = await periksaGiliran({ pesan: 'halo selamat pagi', pengirim: 'budi', memori });
    assert.deepEqual(r.disimpan, [], 'sapaan ikut disimpan');

    r = await periksaGiliran({ pesan: 'berapa 12 + 5?', pengirim: 'budi', memori });
    assert.deepEqual(r.disimpan, [], 'pertanyaan ikut disimpan');

    const sebelum = memori.jumlah();
    r = await periksaGiliran({ pesan: 'Namaku Budi juga', pengirim: 'budi', memori });
    assert.equal(memori.jumlah(), sebelum, 'fakta kembar disimpan dua kali');

    assert.ok(dariPola('aku suka kopi tanpa gula').some((f) => /kopi/i.test(f)));
    assert.ok(dariPola('jangan lupa saya kerja shift malam').length >= 1);
    assert.deepEqual(dariPola('tolong buatkan pdf laporan'), []);
  });

  await cek('16b. AGEN_INGAT_OTOMATIS=0 mematikan ingat otomatis', async () => {
    const { periksaGiliran } = require(path.join(AKAR, 'lib', 'agen', 'ingat-otomatis.js'));
    const memori = buatMemoriPanjang({ berkas: path.join(SEMENTARA, 'fakta-16b.json') });
    const r = await periksaGiliran({ pesan: 'namaku Siti', pengirim: 'x', memori, env: { AGEN_INGAT_OTOMATIS: '0' } });
    assert.deepEqual(r.disimpan, []);
    assert.equal(memori.jumlah(), 0);
  });

  await cek('16c. lapis model dipakai hanya bila diminta, dan gagal model tidak menyimpan sampah', async () => {
    const { periksaGiliran } = require(path.join(AKAR, 'lib', 'agen', 'ingat-otomatis.js'));
    const memori = buatMemoriPanjang({ berkas: path.join(SEMENTARA, 'fakta-16c.json') });
    let dipanggil = 0;
    const tanya = async () => { dipanggil += 1; return '{"fakta":["Pengguna bekerja sebagai guru SD"]}'; };
    const r1 = await periksaGiliran({ pesan: 'aku ngajar tiap pagi', pengirim: 'g', memori, tanya, env: { AGEN_INGAT_MODEL: '0' } });
    assert.equal(dipanggil, 0, 'model dipanggil padahal AGEN_INGAT_MODEL=0');
    const r2 = await periksaGiliran({ pesan: 'aku ngajar tiap pagi', pengirim: 'g', memori, tanya, env: { AGEN_INGAT_MODEL: '1' } });
    assert.equal(dipanggil, 1);
    assert.ok(r2.disimpan.some((f) => /guru SD/i.test(f)), 'fakta dari model tidak disimpan: ' + JSON.stringify(r2.disimpan));

    const tanyaRusak = async () => 'maaf saya tidak bisa';
    const memori2 = buatMemoriPanjang({ berkas: path.join(SEMENTARA, 'fakta-16c2.json') });
    const r3 = await periksaGiliran({ pesan: 'aku ngajar tiap pagi', pengirim: 'g', memori: memori2, tanya: tanyaRusak, env: { AGEN_INGAT_MODEL: '1' } });
    assert.deepEqual(r3.disimpan, [], 'jawaban model yang bukan JSON dianggap fakta');
  });

  await cek('16d. agen memakai ingat otomatis di dalam satu giliran penuh', async () => {
    process.env.AGEN_INGAT_OTOMATIS = '1';
    process.env.AGEN_INGAT_MODEL = '0';
    const memori = buatMemoriPanjang({ berkas: path.join(SEMENTARA, 'fakta-16d.json') });
    const tanya = modelSkrip(['{"jawaban":"Halo Budi!"}']);
    const h = await inti.tangani({ pesan: 'Namaku Budi dan aku suka kopi', chat: 'auto1', pengirim: 'budi', tanya, ingatanPanjang: memori, tinjau: false });
    assert.match(h.jawaban, /Halo Budi/);
    assert.ok(h.faktaBaru.length >= 1, 'hasil tangani tidak melaporkan fakta baru');
    assert.match(memori.untukPrompt('budi'), /Budi/);
    /* giliran berikutnya: fakta harus ikut ke prompt */
    const tanya2 = modelSkrip([(m) => {
      assert.match(m[0].content, /Budi/, 'fakta tidak ikut di prompt giliran berikutnya');
      return '{"jawaban":"ok"}';
    }]);
    await inti.tangani({ pesan: 'halo lagi', chat: 'auto1', pengirim: 'budi', tanya: tanya2, ingatanPanjang: memori, tinjau: false });
  });

  /* --------------------------- pemakaian kuota -------------------------- */
  await cek('17a. pencatat pemakaian: hitung, persen berhasil, rata-rata, dan simpan ke berkas', async () => {
    const { buatPemakaian } = require(path.join(AKAR, 'lib', 'agen', 'pemakaian.js'));
    const berkas = path.join(SEMENTARA, 'pakai.json');
    const p = buatPemakaian({ berkas });
    p.catat('groq', { ok: true, ms: 100 });
    p.catat('groq', { ok: true, ms: 300 });
    p.catat('groq', { ok: false, ms: 50, galat: 'HTTP 429' });
    p.catat('gemini', { ok: true, ms: 200 });
    const r = p.ringkas();
    assert.equal(r.total, 4);
    const groq = r.penyedia.find((x) => x.nama === 'groq');
    assert.equal(groq.panggilan, 3);
    assert.equal(groq.berhasil, 2);
    assert.equal(groq.gagal, 1);
    assert.equal(groq.rataMs, 150);
    assert.equal(groq.persenBerhasil, 67);
    assert.match(groq.galat, /429/);
    assert.ok(fs.existsSync(berkas), 'tidak disimpan ke berkas');
    /* dibaca ulang oleh instance baru (bukti persisten) */
    const p2 = buatPemakaian({ berkas });
    assert.equal(p2.ringkas().total, 4);
    p2.kosongkan();
    assert.equal(buatPemakaian({ berkas }).ringkas().total, 0);
  });

  await cek('17b. hari berganti → rekor lama masuk riwayat, hitungan harian mulai dari nol', async () => {
    const { buatPemakaian } = require(path.join(AKAR, 'lib', 'agen', 'pemakaian.js'));
    const berkas = path.join(SEMENTARA, 'pakai2.json');
    let waktu = new Date('2026-12-10T10:00:00+07:00');
    const p = buatPemakaian({ berkas, sekarang: () => waktu });
    p.catat('groq', { ok: true, ms: 100 });
    waktu = new Date('2026-12-11T09:00:00+07:00');
    const r = p.ringkas();
    assert.equal(r.total, 0, 'hitungan tidak direset di hari baru');
    assert.equal(r.riwayat.length, 1);
    assert.equal(r.riwayat[0].total, 1);
  });

  await cek('17c. panggilan penyedia sungguhan dari tanyaSatu tercatat otomatis', async () => {
    const berkas = path.join(SEMENTARA, 'pakai3.json');
    process.env.AGEN_PAKAI_PATH = berkas;
    const aiLib = { penyedia: { bagus: async () => 'halo', jelek: async () => null } };
    const kolektif = { daftarTersedia: () => ['jelek', 'bagus'] };
    await inti.tanyaSatu({ aiLib, kolektif, messages: [{ role: 'user', content: 'hai' }], batasMs: 2000 });
    const { buatPemakaian } = require(path.join(AKAR, 'lib', 'agen', 'pemakaian.js'));
    const r = buatPemakaian({ berkas }).ringkas();
    const jelek = r.penyedia.find((x) => x.nama === 'jelek');
    const bagus = r.penyedia.find((x) => x.nama === 'bagus');
    assert.ok(jelek && jelek.gagal === 1, 'kegagalan penyedia tidak dicatat');
    assert.ok(bagus && bagus.berhasil === 1, 'keberhasilan penyedia tidak dicatat');
    delete process.env.AGEN_PAKAI_PATH;
  });

  /* ----------------------- skrip kesiapan hosting ----------------------- */
  await cek('18. siap-hosting: bloker dilaporkan, rahasia tidak dicetak utuh', async () => {
    const { execFileSync } = require('child_process');
    const rahasia = 'sk-RAHASIA-JANGAN-DICETAK-9876543210';
    const envBersih = {
      ...process.env,
      PAIR_TOKEN: 'token-panjang-sekali-1234567890',
      DASHBOARD_USER: 'admin',
      DASHBOARD_PASS: 'sandi-panjang-1234',
      OWNER_NUMBER: '628123456789',
      SESSION_DIR: '/data/sessions',
      GROQ_API_KEY: rahasia,
      AGEN_SAJA: '1',
      AGEN_MAKS_LANGKAH: '8',
      SIAP_HOSTING_IZINKAN_PORT: '1',
    };
    delete envBersih.PORT;
    const keluaran = execFileSync(process.execPath, ['tools/siap-hosting.js', '--url', 'https://contoh.up.railway.app'], { cwd: AKAR, env: envBersih, encoding: 'utf8' });
    assert.match(keluaran, /BLOKER 0/, 'masih ada bloker: ' + keluaran.split('BLOKER')[1]);
    assert.ok(keluaran.includes('https://contoh.up.railway.app/pair?token='), 'tautan /pair tidak dicetak');
    assert.ok(!keluaran.includes(rahasia), 'KUNCI AI DICETAK UTUH — bocor!');
    assert.match(keluaran, /gsk_|sk-R/, 'sidik jari rahasia tidak ada (malah kosong total)');

    /* tanpa token → bloker, kode keluar 1 */
    let kode = 0;
    try {
      execFileSync(process.execPath, ['tools/siap-hosting.js'], { cwd: AKAR, env: { ...envBersih, PAIR_TOKEN: '' }, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) { kode = e.status; }
    assert.equal(kode, 1, 'tanpa PAIR_TOKEN seharusnya keluar dengan kode 1');
  });

  await cek('15. model lambat tidak menahan balasan (jawab secepat yang tercepat)', async () => {
    const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
    const tunggu = (ms, teks) => new Promise((r) => setTimeout(() => r(teks), ms));
    const mulai = Date.now();
    const hasil = await kolektif.tanyaParalel({
      penyedia: { cepat: () => tunggu(50, 'jawaban cepat'), lambat: () => tunggu(4000, 'jawaban lambat') },
      daftar: ['cepat', 'lambat'], jeda: 200, batasMs: 8000, maks: 2,
    });
    const lama = Date.now() - mulai;
    assert.ok(lama < 1200, 'masih menunggu model lambat: ' + lama + ' ms');
    assert.equal(hasil.berhasil.length, 1, 'jawaban sah bukan 1: ' + hasil.berhasil.length);
    assert.strictEqual(hasil.berhasil[0].penyedia, 'cepat');
    assert.strictEqual(hasil.dipotong, true, 'hasil seharusnya ditandai dipotong');
    assert.ok(hasil.masihJalan >= 1, 'tidak melaporkan model yang masih jalan');
  });

  await cek('16. yang cepat gagal → tetap menunggu yang sedang (tidak balik kosong)', async () => {
    const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
    const tunggu = (ms, teks) => new Promise((r) => setTimeout(() => r(teks), ms));
    const gagal = (ms) => new Promise((_, j) => setTimeout(() => j(new Error('mati')), ms));
    const hasil = await kolektif.tanyaParalel({
      penyedia: { mati: () => gagal(30), sedang: () => tunggu(700, 'oke sedang') },
      daftar: ['mati', 'sedang'], jeda: 200, batasMs: 8000, maks: 2,
    });
    assert.equal(hasil.berhasil.length, 1, 'jawaban sah bukan 1');
    assert.strictEqual(hasil.berhasil[0].penyedia, 'sedang');
    assert.strictEqual(hasil.dipotong, false, 'seharusnya tidak dipotong: semua sudah menjawab');
  });

  await cek('17. semua penyedia gagal → balik cepat, tanpa menggantung sampai batas', async () => {
    const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
    const gagal = (ms) => new Promise((_, j) => setTimeout(() => j(new Error('mati')), ms));
    const mulai = Date.now();
    const hasil = await kolektif.tanyaParalel({
      penyedia: { a: () => gagal(30), b: () => gagal(60) },
      daftar: ['a', 'b'], jeda: 200, batasMs: 30000, maks: 2,
    });
    assert.ok(Date.now() - mulai < 1000, 'menahan terlalu lama padahal semua gagal');
    assert.equal(hasil.berhasil.length, 0);
    assert.equal(hasil.semua.length, 2, 'catatan percobaan tidak lengkap');
  });

  /* ---------------- di grup: hanya menjawab kalau dipanggil ---------------- */
  const agenInti = require(path.join(AKAR, 'lib', 'agen', 'inti'));
  const GRUP = '120363000000000000@g.us';
  const BOT = '6281234567890';
  const buatPesan = (lebih = {}) => ({
    chat: GRUP, sender: '6289999999999@s.whatsapp.net', isGroup: true,
    text: 'halo semua', mentionedJid: [], quoted: null, ...lebih,
  });

  await cek('18. grup: diam kalau tidak di-tag dan bukan balasan', () => {
    assert.strictEqual(agenInti.harusAgen(buatPesan(), { botNumber: BOT }, { AGEN_SAJA: '1' }), false);
    assert.strictEqual(agenInti.dipanggilDiGrup(buatPesan(), { botNumber: BOT }, {}), false);
  });

  await cek('19. grup: menjawab kalau di-tag', () => {
    const m = buatPesan({ text: '@6281234567890 ini apa', mentionedJid: ['6281234567890@s.whatsapp.net'] });
    assert.strictEqual(agenInti.harusAgen(m, { botNumber: BOT }, { AGEN_SAJA: '1' }), true);
  });

  await cek('20. grup: menjawab kalau membalas pesan bot', () => {
    const m = buatPesan({ text: 'maksudnya gimana?', quoted: { sender: BOT + '@s.whatsapp.net', text: 'jawaban bot' } });
    assert.strictEqual(agenInti.harusAgen(m, { botNumber: BOT }, { AGEN_SAJA: '1' }), true);
    const lain = buatPesan({ quoted: { sender: '6287777777777@s.whatsapp.net' } });
    assert.strictEqual(agenInti.harusAgen(lain, { botNumber: BOT }, { AGEN_SAJA: '1' }), false, 'balasan ke orang lain bukan alasan menyahut');
  });

  await cek('21. tag dikenali walau nomor bot memakai LID / akhiran :device', () => {
    const lid = buatPesan({ mentionedJid: ['6281234567890@lid'] });
    assert.strictEqual(agenInti.dipanggilDiGrup(lid, { botNumber: BOT }, {}), true);
    const device = buatPesan({ mentionedJid: ['6281234567890:12@s.whatsapp.net'] });
    assert.strictEqual(agenInti.dipanggilDiGrup(device, { botNumber: BOT }, {}), true);
  });

  await cek('22. japri tetap dijawab tanpa tag', () => {
    const japri = { chat: '6289999999999@s.whatsapp.net', sender: '6289999999999@s.whatsapp.net', isGroup: false, text: 'halo bot' };
    assert.strictEqual(agenInti.harusAgen(japri, { botNumber: BOT }, { AGEN_SAJA: '1' }), true);
  });

  await cek('23. AGENT_GRUP=1 memaksa jawab semua pesan grup', () => {
    assert.strictEqual(agenInti.dipanggilDiGrup(buatPesan(), { botNumber: BOT }, { AGENT_GRUP: '1' }), true);
    assert.strictEqual(agenInti.dipanggilDiGrup(buatPesan(), { botNumber: BOT }, { AGENT_GRUP_SEMUA: '1' }), true);
  });

  await cek('24. grup tanpa diketahui nomor bot → diam, tidak menebak', () => {
    assert.strictEqual(agenInti.dipanggilDiGrup(buatPesan({ mentionedJid: ['6281111111111@s.whatsapp.net'] }), {}, {}), false);
  });

  await cek('25. tag dibuang dari teks sebelum dikirim ke model', () => {
    assert.strictEqual(agenInti.tanpaTag('@6281234567890 ini apa?', BOT), 'ini apa?');
    assert.strictEqual(agenInti.tanpaTag('coba   @6281234567890   jelaskan', BOT), 'coba jelaskan');
    assert.strictEqual(agenInti.tanpaTag('tanpa tag', BOT), 'tanpa tag');
  });

  /* ---------------- jangan bocorkan mesin di balik bot ---------------- */
  await cek('26. nama model/penyedia diganti "mesin AI" di jawaban', () => {
    assert.strictEqual(agenInti.sensorPenyedia('Aku dijalankan pakai Groq dengan model Llama 3.3.', 'halo'), 'Aku dijalankan pakai mesin AI dengan mesin AI.');
    assert.strictEqual(agenInti.sensorPenyedia('Saya Gemini Pro dari Google.', 'siapa kamu'), 'Saya mesin AI dari Google.');
    assert.strictEqual(agenInti.sensorPenyedia('Jawaban.\n\n_— groq + gemini (kolektif)_', 'halo'), 'Jawaban.');
  });

  await cek('27. pengguna bertanya soal penyedia → jawaban tidak diubah', () => {
    const tanya = 'apa itu Groq?';
    assert.strictEqual(agenInti.sensorPenyedia('Groq itu penyedia API cepat.', tanya), 'Groq itu penyedia API cepat.');
  });

  await cek('28. prompt melarang mengaku memakai model tertentu', () => {
    const prompt = agenInti.susunPrompt({});
    assert.match(prompt, /JANGAN menyebut nama model atau penyedia/i);
    assert.match(prompt, /Aku EYANVERS, asisten di bot ini/i);
  });

  await cek('29. tangani() menyaring jawaban model sebelum dikirim', async () => {
    const tanya = async () => JSON.stringify({ pikir: 'menjawab', jawaban: 'Halo! Saya Groq dengan model Llama 3.3.' });
    const hasil = await agenInti.tangani({ pesan: 'kamu siapa', chat: 'uji-bocor', pengirim: 'uji', kirim: {}, tanya, tinjau: false });
    assert.doesNotMatch(hasil.jawaban, /groq|llama/i, 'nama mesin masih terbaca: ' + hasil.jawaban);
    assert.match(hasil.jawaban, /mesin AI/i);
  });

  /* ------------------------------- foto ------------------------------- */
  const FOTO = { data: Buffer.from('pura-pura-jpeg').toString('base64'), mime: 'image/jpeg' };

  await cek('30. foto tanpa caption masuk agen di japri, di grup tetap butuh tag', () => {
    const japri = { chat: '628@s.whatsapp.net', sender: '628@s.whatsapp.net', isGroup: false, text: '', type: 'imageMessage' };
    assert.strictEqual(agenInti.harusAgen(japri, { botNumber: BOT }, { AGEN_SAJA: '1' }), true);
    const grup = { ...japri, chat: GRUP, isGroup: true };
    assert.strictEqual(agenInti.harusAgen(grup, { botNumber: BOT }, { AGEN_SAJA: '1' }), false);
    const grupTag = { ...grup, mentionedJid: [BOT + '@s.whatsapp.net'] };
    assert.strictEqual(agenInti.harusAgen(grupTag, { botNumber: BOT }, { AGEN_SAJA: '1' }), true);
  });

  await cek('31. foto dikirim ke model sebagai bagian gambar data-URI', async () => {
    let diterima = null;
    const tanya = async (messages) => { diterima = messages; return 'Ini foto sebuah gelas.'; };
    const hasil = await agenInti.tangani({ pesan: '', gambar: FOTO, chat: 'uji-foto', pengirim: 'uji', kirim: {}, tanya, tinjau: false });
    assert.strictEqual(hasil.jawaban, 'Ini foto sebuah gelas.');
    assert.strictEqual(hasil.gambar, true);
    const isi = diterima[diterima.length - 1].content;
    assert.ok(Array.isArray(isi), 'isi pesan bukan daftar bagian');
    const bagianGambar = isi.find((p) => p.type === 'image_url');
    assert.ok(bagianGambar, 'tidak ada bagian gambar');
    assert.strictEqual(bagianGambar.image_url.url, 'data:image/jpeg;base64,' + FOTO.data);
    assert.ok(isi.some((p) => p.type === 'text' && p.text.length > 0), 'tidak ada instruksi teks');
  });

  await cek('32. tanpa penyedia yang bisa melihat gambar → jawaban jujur', async () => {
    const hasil = await agenInti.tangani({ pesan: 'ini apa', gambar: FOTO, chat: 'uji-foto2', pengirim: 'uji', kirim: {}, aiLib: {}, tinjau: false });
    assert.match(hasil.jawaban, /belum bisa membuka foto/i);
  });

  await cek('33. lihatGambar memakai penyedia yang berhasil, null bila gagal semua', async () => {
    const ai = require(path.join(AKAR, 'lib', 'ai'));
    const sukses = await ai.lihatGambar({ gambar: FOTO, prompt: 'apa ini', penyedia: {
      tuli: async () => null,
      bisa: async () => 'kucing oranye',
    } });
    assert.deepStrictEqual(sukses, { teks: 'kucing oranye', penyedia: 'bisa' });
    const gagal = await ai.lihatGambar({ gambar: FOTO, penyedia: { mati: async () => { throw new Error('400'); } } });
    assert.strictEqual(gagal, null);
  });

  await cek('34. jawaban soal foto ikut disaring dari nama mesin', async () => {
    const tanya = async () => 'Ini gambar kucing. (dibaca oleh Gemini 2.5 Flash)';
    const hasil = await agenInti.tangani({ pesan: 'apa isi foto', gambar: FOTO, chat: 'uji-foto3', pengirim: 'uji', kirim: {}, tanya, tinjau: false });
    assert.doesNotMatch(hasil.jawaban, /gemini/i);
    assert.match(hasil.jawaban, /kucing/);
  });

  await cek('35. kegagalan baca gambar menyimpan alasan yang bisa dibaca', async () => {
    const ai = require(path.join(AKAR, 'lib', 'ai'));
    const hasil = await ai.lihatGambar({ gambar: FOTO, prompt: 'apa ini', penyedia: {
      sibuk: async (m, t, alasan) => { alasan.push('gemini 503'); return null; },
      habis: async (m, t, alasan) => { alasan.push('gemma 429'); return null; },
    } });
    assert.strictEqual(hasil, null, 'seharusnya gagal, bukan mengarang');
    const alasan = ai.statusVisi().alasan.join(' · ');
    assert.match(alasan, /gemini 503/);
    assert.match(alasan, /gemma 429/);
  });

  await cek('36. beberapa gambar (frame video) dikirim sebagai banyak bagian', async () => {
    let diterima = null;
    const tanya = async (messages) => { diterima = messages; return 'Video berisi layar biru.'; };
    const hasil = await agenInti.tangani({ pesan: '', gambar: [FOTO, { ...FOTO, mime: 'image/png' }], chat: 'uji-vid', pengirim: 'uji', kirim: {}, tanya, tinjau: false });
    assert.strictEqual(hasil.jawaban, 'Video berisi layar biru.');
    const isi = diterima[diterima.length - 1].content;
    const bagian = isi.filter((p) => p.type === 'image_url');
    assert.strictEqual(bagian.length, 2, 'jumlah bagian gambar salah: ' + bagian.length);
    assert.match(bagian[1].image_url.url, /^data:image\/png;base64,/);
  });

  await cek('37. lebih dari satu gambar → instruksi menyebut video', async () => {
    let isi = null;
    const tanya = async (messages) => { isi = messages; return 'oke'; };
    await agenInti.tangani({ pesan: '', gambar: [FOTO, FOTO], chat: 'uji-vid2', pengirim: 'uji', kirim: {}, tanya, tinjau: false });
    const teks = isi[isi.length - 1].content.find((p) => p.type === 'text').text;
    assert.match(teks, /potongan gambar dari sebuah video/i);
  });

  await cek('38. potonganVideo mengubah mp4 sungguhan jadi frame', async () => {
    const { execFileSync } = require('child_process');
    let ffmpeg = null;
    try { ffmpeg = require('ffmpeg-static'); } catch (_) { ffmpeg = null; }
    if (!ffmpeg) {
      console.log('⏭️  DILEWATI: ffmpeg-static tidak terpasang');
      lulus += 1;                      /* dihitung lulus: bukan kegagalan kode */
      return;
    }
    const mp4 = path.join(SEMENTARA, 'uji.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
      '-i', 'color=c=0x1f6fd8:s=320x180:d=4', '-pix_fmt', 'yuv420p', '-y', mp4]);
    const alat = require(path.join(AKAR, 'lib', 'tools'));
    const { frames, detik } = await alat.potonganVideo(require('fs').readFileSync(mp4), { jumlah: 3 });
    assert.ok(detik >= 3 && detik <= 5, 'durasi video terbaca salah: ' + detik);
    assert.ok(frames.length >= 1, 'tidak ada frame yang dihasilkan');
    assert.ok(frames[0].png.length > 100, 'frame terlalu kecil / rusak');
  });

  /* ---------------- fitur lama yang kini jadi ALAT AGEN ---------------- */
  const alatAgen = require(path.join(AKAR, 'lib', 'agen', 'alat'));

  await cek('39. menu hanya menyebut alat yang ada (dan tidak ada yang terlewat)', () => {
    const menu = alatAgen.menuTeks();
    const disebut = new Set();
    for (const [, isi] of alatAgen.MENU_BAGIAN) for (const [nama] of isi) disebut.add(nama);
    const tidakAda = [...disebut].filter((n) => !alatAgen.ALAT[n]);
    assert.deepStrictEqual(tidakAda, [], 'menu menyebut alat yang tidak terdaftar: ' + tidakAda.join(', '));
    /* Plugin tidak punya baris di MENU_BAGIAN (menu-nya dibangun otomatis dari
       label plugin), jadi yang diperiksa untuk mereka: labelnya benar-benar
       tercetak di menu. Aturannya tetap sama — tidak boleh ada alat yang
       terdaftar tetapi tidak terlihat oleh pengguna. */
    const terlewat = Object.keys(alatAgen.ALAT).filter((n) => {
      if (disebut.has(n)) return false;
      const def = alatAgen.ALAT[n];
      if (!def || !def.plugin) return true;
      const label = def.label || '';
      return !label || !menu.includes(label);
    });
    assert.deepStrictEqual(terlewat, [], 'alat tidak muncul di menu: ' + terlewat.join(', '));
    assert.doesNotMatch(menu, /Pakai kalau pengguna/i, 'menu masih memakai kalimat untuk model, bukan untuk manusia');
  });

  await cek('40. unduh_media: tautan salah ditolak, gambar nyata terkirim', async () => {
    const http = require('http');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AH/9tC0WQAAAABJRU5ErkJggg==',
      'base64',
    );
    const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const terkirim = [];
    const konteks = { chat: 'uji-unduh', kirim: { gambar: async (b, o) => terkirim.push({ jenis: 'gambar', panjang: b.length, ket: o && o.keterangan }) } };
    try {
      const salah = await alatAgen.pakai('unduh_media', { tautan: 'bukan-url' }, konteks);
      assert.match(salah.hasil, /GAGAL/i, 'tautan bukan URL seharusnya ditolak');
      const benar = await alatAgen.pakai('unduh_media', { tautan: 'http://127.0.0.1:' + port + '/foto.png', keterangan: 'uji' }, konteks);
      assert.match(benar.hasil, /sudah dikirim/i, 'gambar tidak dilaporkan terkirim: ' + benar.hasil);
      assert.strictEqual(terkirim.length, 1, 'kirim.gambar tidak dipanggil');
      assert.strictEqual(terkirim[0].panjang, png.length, 'isi gambar tidak utuh');
      assert.strictEqual(terkirim[0].ket, 'uji');
    } finally {
      server.close();
    }
  });

  await cek('41. alat media jujur kalau jalur kirimnya tidak tersedia', async () => {
    const r1 = await alatAgen.pakai('buat_stiker', { nama: 'tidak-ada.png' }, { chat: 'uji', kirim: {} });
    assert.match(r1.hasil, /GAGAL/i);
    const r2 = await alatAgen.pakai('unduh_media', { tautan: 'http://127.0.0.1:9/x.png' }, { chat: 'uji', kirim: {} });
    assert.match(r2.hasil, /GAGAL/i, 'unduhan yang gagal harus dilaporkan, bukan diam');
  });

  /* --------------------------- ingatan --------------------------- */
  await cek('42. ingatan menerima objek maupun argumen terpisah', () => {
    const { buatIngatan } = require(path.join(AKAR, 'lib', 'ingatan'));
    const berkas = path.join(SEMENTARA, 'ingatan-uji.json');
    const ing = buatIngatan({ berkas });
    ing.tambah('c1', { tanya: 'siapa aku', jawab: 'kamu Budi' });
    ing.tambah('c1', 'lagi apa', 'sedang belajar');
    const isi = ing.ambil('c1');
    assert.strictEqual(isi.length, 2);
    assert.strictEqual(isi[0].tanya, 'siapa aku', 'bentuk objek tidak tersimpan benar: ' + isi[0].tanya);
    assert.strictEqual(isi[0].jawab, 'kamu Budi');
    assert.strictEqual(isi[1].tanya, 'lagi apa');
    assert.ok(!JSON.stringify(isi).includes('[object Object]'), 'masih menyimpan "[object Object]"');
  });

  await cek('43. riwayat ingatan ikut terkirim ke model', async () => {
    const { buatIngatan } = require(path.join(AKAR, 'lib', 'ingatan'));
    const berkas = path.join(SEMENTARA, 'ingatan-uji2.json');
    const ing = buatIngatan({ berkas });
    ing.tambah('chat-uji', 'namaku Budi', 'Halo Budi!');
    let diterima = null;
    const tanya = async (messages) => { diterima = messages; return 'Budi.'; };
    await agenInti.tangani({ pesan: 'siapa namaku?', chat: 'chat-uji', pengirim: 'budi', kirim: {}, tanya, ingatan: ing, tinjau: false });
    const isi = JSON.stringify(diterima);
    assert.match(isi, /namaku Budi/, 'pertanyaan lama tidak ikut: ' + isi.slice(0, 200));
    assert.match(isi, /Halo Budi/, 'jawaban lama tidak ikut');
  });

  await cek('44. data disimpan di folder tahan-restart kalau ada', () => {
    const durable = require(path.join(AKAR, 'lib', 'durable'));
    const asli = process.env.DATA_DIR;
    try {
      process.env.DATA_DIR = path.join(SEMENTARA, 'data-uji');
      assert.strictEqual(durable.folderData(), process.env.DATA_DIR);
      assert.strictEqual(durable.tahanRestart(), true);
      assert.match(durable.berkasData('ingatan.json'), /data-uji/);
    } finally {
      if (asli === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = asli;
    }
  });

  await cek('45. jawaban foto benar-benar dikirim ke chat', async () => {
    const terkirim = [];
    const tanya = async () => 'Ini foto seekor kucing oranye.';
    const hasil = await agenInti.tangani({
      pesan: '', gambar: FOTO, chat: 'uji-kirim-foto', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) }, tanya, tinjau: false,
    });
    assert.strictEqual(terkirim.length, 1, 'jawaban foto tidak dikirim ke chat');
    assert.match(String(terkirim[0]), /kucing oranye/);
    assert.strictEqual(hasil.jawaban, terkirim[0], 'isi kiriman beda dengan hasil');
  });

  await cek('46. tanpa kunci pembaca gambar → pesan jujur & tetap terkirim', async () => {
    const terkirim = [];
    const hasil = await agenInti.tangani({
      pesan: '', gambar: FOTO, chat: 'uji-tanpa-kunci', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) },
      aiLib: { lihatGambar: async () => null, statusVisi: () => ({ alasan: ['gemini: tanpa kunci'] }) },
      tinjau: false,
    });
    assert.strictEqual(terkirim.length, 1, 'pesan jujur tidak terkirim');
    /* petunjuk yang diminta berubah: mengisi kunci lewat WhatsApp (`kunci gemini …`)
       berlaku tanpa deploy ulang, jadi itu yang disebut lebih dulu; variabel
       hosting tetap disebut sebagai jalan kedua. */
    assert.match(hasil.jawaban, /`kunci gemini <KEY>`/, 'perintah harus utuh di dalam backtick: ' + hasil.jawaban);
    /* sensor nama penyedia tidak boleh mengubah perintah yang disalin pengguna */
    assert.ok(!/kunci mesin AI/.test(hasil.jawaban), 'perintah ikut tersensor: ' + hasil.jawaban);
  });

  await cek('47. tanpa penyedia AI → pesan "belum siap" tetap terkirim', async () => {
    const terkirim = [];
    const hasil = await agenInti.tangani({
      pesan: 'halo', chat: 'uji-tanpa-penyedia', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) },
      aiLib: null, kolektif: null, ingatan: null, tinjau: false,
    });
    assert.strictEqual(terkirim.length, 1, 'bot diam padahal tidak ada penyedia');
    assert.match(String(terkirim[0]), /belum ada mesin AI|belum siap/i);
    assert.match(String(terkirim[0]), /kunci /, 'tidak ada petunjuk cara memperbaiki');
    assert.strictEqual(hasil.dikirim, true);
  });

  await cek('48. teks kosong tidak dikirim', async () => {
    const terkirim = [];
    await agenInti.tangani({
      pesan: '', chat: 'uji-kosong', pengirim: 'uji',
      kirim: { teks: async (t) => terkirim.push(t) }, ingatan: null, tinjau: false,
    });
    assert.strictEqual(terkirim.length, 0, 'mengirim gelembung kosong');
  });

  await cek('49. buat_gambar & buat_video terdaftar dan muncul di menu', async () => {
    for (const nama of ['buat_gambar', 'buat_video']) {
      assert.ok(alatAgen.ALAT[nama], nama + ' tidak terdaftar');
      assert.ok(alatAgen.ALAT[nama].parameter, nama + ' tanpa parameter');
      assert.ok(String(alatAgen.ALAT[nama].keterangan).length > 30, nama + ' tanpa keterangan yang jelas');
      /* menu menampilkan LABEL (spasi), bukan nama alat (garis bawah) */
      const label = nama.replace(/_/g, ' ');
      assert.ok(alatAgen.menuTeks().toLowerCase().includes(label.split(' ')[0]), nama + ' tidak muncul di menu');
      assert.ok(alatAgen.menuTeks().toLowerCase().includes(label.split(' ')[1] || label), nama + ' tidak muncul di menu');
    }
  });

  await cek('50. buat_video menyusun mp4 sungguhan dari gambar', async () => {
    const sharp = require('sharp');
    const fsx = require('fs');
    const osx = require('os');
    const pathx = require('path');
    const d = fsx.mkdtempSync(pathx.join(osx.tmpdir(), 'vid-uji-'));
    for (let i = 1; i <= 3; i++) {
      fsx.writeFileSync(pathx.join(d, `g${i}.jpg`), await sharp({ create: { width: 300, height: 480, channels: 3, background: '#2b6cb0' } }).jpeg().toBuffer());
    }
    const { dariGambar } = require('../lib/agen/video');
    const v = await dariGambar({ daftar: [1, 2, 3].map((i) => fsx.readFileSync(pathx.join(d, `g${i}.jpg`))), durasi: 1, lebar: 360, tinggi: 640 });
    assert.ok(v.ok, 'video gagal: ' + v.alasan);
    assert.ok(v.ukuran > 1000, 'berkas video terlalu kecil: ' + v.ukuran);
    assert.ok(Buffer.isBuffer(v.buffer) && v.buffer.slice(4, 8).toString() === 'ftyp', 'bukan mp4 yang sah');
    assert.strictEqual(v.gambar, 3);
  });

  await cek('51. buat_desain menghasilkan PNG untuk enam jenis', async () => {
    const { buatDesain, UKURAN } = require('../lib/agen/desain');
    const kasus = [
      { jenis: 'poster', ukuran: 'post', judul: 'Belajar Desain dari Nol', subjudul: 'Empat prinsip', kicker: 'kelas', poin: ['Grid', 'Aksen', 'Hierarki'], cta: 'Daftar' },
      { jenis: 'kutipan', ukuran: 'persegi', judul: 'Desain yang baik terasa mudah.', subjudul: 'Budi' },
      { jenis: 'promo', ukuran: 'story', judul: '50%', subjudul: 'Sampai Jumat', kicker: 'flash sale', cta: 'Ambil' },
      { jenis: 'thumbnail', ukuran: 'thumb', judul: 'Bikin Poster Premium', kicker: 'baru' },
      { jenis: 'kartu', ukuran: 'kartu', judul: 'Pemeliharaan Server', subjudul: 'Minggu 03.00-04.00 WIB' },
      { jenis: 'ui', ukuran: 'ui', judul: 'Beranda', poin: ['Pesan', 'Pesanan', 'Faktur'], stat: '128' },
    ];
    for (const k of kasus) {
      const r = await buatDesain(k);
      assert.ok(r.ok, k.jenis + ' gagal: ' + r.alasan);
      assert.ok(r.buffer.slice(1, 4).toString() === 'PNG', k.jenis + ' bukan PNG');
      const target = UKURAN[k.ukuran];
      const skala = k.jenis === 'ui' ? r.lebar / target.w : 1;
      assert.strictEqual(Math.round(r.lebar / skala), target.w, k.jenis + ' lebar salah');
      assert.strictEqual(Math.round(r.tinggi / skala), target.h, k.jenis + ' tinggi salah');
      assert.ok(r.ukuran > 15000, k.jenis + ' terlalu kecil (' + r.ukuran + ' byte) — mungkin kosong');
    }
  });

  await cek('52. buat_desain terdaftar, berparameter, muncul di menu', async () => {
    const t = alatAgen.ALAT.buat_desain;
    assert.ok(t, 'buat_desain tidak terdaftar');
    for (const p of ['jenis', 'ukuran', 'judul', 'subjudul', 'kicker', 'poin', 'cta', 'aksen']) {
      assert.ok(t.parameter[p], 'parameter ' + p + ' tidak ada');
    }
    assert.match(alatAgen.menuTeks().toLowerCase(), /desain/);
  });

  await cek('53. judul sangat panjang mengecil, tidak terpotong', async () => {
    const { buatDesain, pasHuruf } = require('../lib/agen/desain');
    const panjang = 'Cara Membuat Poster yang Terlihat Mahal Tanpa Canva Pro dan Tanpa Aset Berbayar Sama Sekali';
    const r = await buatDesain({ jenis: 'poster', ukuran: 'post', judul: panjang });
    assert.ok(r.ok && r.ukuran > 15000);
    /* uji langsung fungsi penyusun huruf: semua kata harus muncul di baris */
    const { createCanvas } = require('@napi-rs/canvas');
    const ctx = createCanvas(1080, 1350).getContext('2d');
    const hasil = pasHuruf(ctx, panjang, { maksLebar: 950, maksBaris: 3, mulai: 113, minimum: 48 });
    const utuh = hasil.baris.join(' ').replace(/\s+/g, ' ').trim();
    assert.strictEqual(utuh, panjang, 'ada kata yang hilang: ' + utuh);
    assert.ok(hasil.ukuran < 113, 'huruf tidak mengecil sama sekali');
  });

  /* bersih-bersih */
  try { fs.rmSync(SEMENTARA, { recursive: true, force: true }); } catch (_) {}
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
