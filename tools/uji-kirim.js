'use strict';
/* ============================================================================
 * tools/uji-kirim.js — menjaga akar "bot tidak pernah membalas" tetap tertutup.
 *
 * Kasus nyata (2026-12-31): `kirimKaya()` di index.js memakai variabel `m` dan
 * `msg` milik handleMessage. Keduanya tidak ada di lingkup fungsi itu, sehingga
 * setiap kirim melempar `ReferenceError: m is not defined` SEBELUM
 * `sock.sendMessage`. Galatnya ditelan pemanggil, jadi: pesan masuk tercatat,
 * jawaban jadi, balasan tidak pernah keluar, dan tidak ada penghitung bergerak.
 *
 * Uji ini menjalankan fungsi itu di kotak pasir dengan socket palsu:
 *   1. tidak boleh ada variabel luar lingkup (`m`, `msg`) yang dipakai;
 *   2. alamat kosong harus ditolak dengan rapi, bukan melempar;
 *   3. alamat sah harus benar-benar memanggil `sock.sendMessage` ke alamat itu;
 *   4. kegagalan kirim harus tercatat di status (tidak hilang tanpa jejak).
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const AKAR = path.join(__dirname, '..');
let lulus = 0; let gagal = 0;
function ok(nama, ket) { lulus += 1; console.log('✅ ' + nama + (ket ? ' — ' + ket : '')); }
function no(nama, ket) { gagal += 1; console.log('❌ ' + nama + (ket ? ' — ' + ket : '')); }

/** ambil teks satu fungsi (async function X(...) { ... }) dengan pencocokan kurawal */
function ambilFungsi(sumber, nama) {
  const mulai = sumber.indexOf('async function ' + nama + '(');
  if (mulai < 0) return null;
  /* badan fungsi = kurawal SETELAH daftar parameter. `indexOf('{')` polos salah:
     pada `opsi = {}` ia berhenti di kurawal nilai bawaan dan langsung dianggap
     badan fungsi selesai. */
  const tutupParam = sumber.indexOf(') {', mulai);
  let i = tutupParam < 0 ? -1 : sumber.indexOf('{', tutupParam);
  if (i < 0) return null;
  const awal = i;
  let dalam = 0;
  let mode = '';
  for (; i < sumber.length; i += 1) {
    const c = sumber[i];
    const prev = sumber[i - 1];
    if (mode) {
      if (c === mode && prev !== '\\') mode = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { mode = c; continue; }
    if (c === '/' && sumber[i + 1] === '/') { while (i < sumber.length && sumber[i] !== '\n') i += 1; continue; }
    if (c === '/' && sumber[i + 1] === '*') { i = sumber.indexOf('*/', i + 2); if (i < 0) return null; i += 1; continue; }
    if (c === '{') dalam += 1;
    if (c === '}') { dalam -= 1; if (!dalam) return sumber.slice(mulai, i + 1); }
  }
  return null;
}

const index = fs.readFileSync(path.join(AKAR, 'index.js'), 'utf8');
const sumber = ambilFungsi(index, 'kirimKaya');

if (!sumber) {
  no('fungsi kirimKaya ditemukan di index.js');
  process.exit(1);
}
ok('fungsi kirimKaya ditemukan di index.js');

/* 1. tidak boleh memakai `m.` atau `msg` telanjang (tanpa komentar & string) */
const kodeBersih = sumber
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/\/\/[^\n]*/g, ' ');
const bocor = [];
if (/(^|[^.\w])m\./.test(kodeBersih)) bocor.push('m.');
if (/(^|[^.\w])msg\b/.test(kodeBersih)) bocor.push('msg');
if (bocor.length) no('tidak ada variabel luar lingkup', 'masih memakai: ' + bocor.join(', '));
else ok('tidak ada variabel luar lingkup', 'm/msg tidak dipinjam dari handleMessage');

/* 2–4. jalankan di kotak pasir dengan socket palsu */
function jalankan({ sock, airich }) {
  const status = { kirim: { ok: 0, gagal: 0, terakhir: null } };
  const konteks = {
    console: { error() {}, log() {} },
    require: (nama) => {
      if (nama === './lib/airich') {
        if (airich) return airich;
        throw new Error('airich tidak dipakai di uji');
      }
      return {};
    },
    process: { env: {} },
    STATUS_BOT: status,
    sock,
    /* nilai tetap milik index.js yang memang dipakai kirimKaya; kartu AIRich
       dimatikan di sini supaya yang diuji jalur teks (jalur yang dulu rusak). */
    AIRICH_ON: !!airich,
    BATAS_KARTU: Number((airich && airich.__batas) || 600),
    String, Number, Buffer, Boolean,
    setTimeout, clearTimeout,
  };
  vm.createContext(konteks);
  vm.runInContext(sumber + '\n;globalThis.__kirimKaya = kirimKaya;', konteks);
  return { kirimKaya: konteks.__kirimKaya, status };
}

(async () => {
  const dipanggil = [];
  const sock = {
    sendMessage: async (ke, isi) => { dipanggil.push({ ke, isi }); return { key: { id: 'T1' } }; },
  };
  const { kirimKaya, status } = jalankan({ sock });

  /* 2. alamat kosong ditolak rapi */
  const tanpaAlamat = await kirimKaya('halo');
  if (tanpaAlamat && tanpaAlamat.tingkat === 'tanpa-alamat') ok('alamat kosong ditolak rapi');
  else no('alamat kosong ditolak rapi', JSON.stringify(tanpaAlamat));

  /* 3. alamat sah benar-benar dikirim */
  let galat = null;
  try {
    await kirimKaya('halo dunia', { ke: '628111@s.whatsapp.net', kutip: { quoted: { key: { id: 'X' } } } });
  } catch (e) { galat = String((e && e.message) || e); }
  if (galat) no('kirim ke alamat sah tidak melempar', galat);
  else if (dipanggil.length === 1 && dipanggil[0].ke === '628111@s.whatsapp.net') ok('kirim ke alamat sah benar-benar terkirim', 'tujuan ' + dipanggil[0].ke);
  else no('kirim ke alamat sah benar-benar terkirim', JSON.stringify(dipanggil));
  if (status.kirim.ok === 1) ok('penghitung kirim.ok naik');
  else no('penghitung kirim.ok naik', String(status.kirim.ok));

  /* 4. kegagalan tercatat */
  const sockGagal = { sendMessage: async () => { throw new Error('tolak'); } };
  const uji2 = jalankan({ sock: sockGagal });
  let melempar = false;
  try { await uji2.kirimKaya('halo', { ke: '628111@s.whatsapp.net' }); } catch (_) { melempar = true; }
  if (melempar && uji2.status.kirim.gagal === 1 && uji2.status.kirim.terakhir && uji2.status.kirim.terakhir.ok === false) {
    ok('kegagalan kirim tercatat di status');
  } else {
    no('kegagalan kirim tercatat di status', JSON.stringify(uji2.status.kirim));
  }

  /* 5. KARTU AIRich: alamat & kutipan harus diteruskan, dan TIDAK boleh
        dikirim dua kali (dulu kartu mengirim sendiri lalu teks dikirim lagi). */
  const rekam = [];
  const airichPalsu = {
    __batas: 20,
    kirimKartu: async (sock2, ke, opsi) => {
      rekam.push({ ke, judul: opsi.judul, bagian: opsi.bagian, kirim: opsi.kirim });
      return { tingkat: 'kartu' };
    },
  };
  const dipanggil2 = [];
  const sock2 = { sendMessage: async (ke, isi) => { dipanggil2.push({ ke, isi }); return { key: { id: 'T2' } }; } };
  const uji3 = jalankan({ sock: sock2, airich: airichPalsu });
  const panjang = 'x'.repeat(40);
  let galat3 = null;
  try {
    await uji3.kirimKaya(panjang, { ke: '628222@s.whatsapp.net', kutip: { quoted: { key: { id: 'Q' } } } });
  } catch (e) { galat3 = String((e && e.message) || e); }
  if (galat3) no('kartu panjang memakai AIRich', galat3);
  else {
    if (rekam.length === 1 && rekam[0].ke === '628222@s.whatsapp.net') ok('kartu panjang dikirim ke alamat pemanggil', rekam[0].tingkat || rekam[0].ke);
    else no('kartu panjang dikirim ke alamat pemanggil', JSON.stringify(rekam));
    if (rekam[0] && rekam[0].kirim && rekam[0].kirim.quoted) ok('kutipan (quoted) ikut terkirim ke kartu');
    else no('kutipan (quoted) ikut terkirim ke kartu', JSON.stringify(rekam[0] && rekam[0].kirim));
    if (dipanggil2.length === 0) ok('tidak ada kiriman ganda setelah kartu terkirim');
    else no('tidak ada kiriman ganda setelah kartu terkirim', JSON.stringify(dipanggil2));
  }

  /* 6. kartu gagal → WAJIB jatuh ke teks biasa, bukan diam */
  const airichRusak = { __batas: 20, kirimKartu: async () => { throw new Error('kartu rusak'); } };
  const dipanggil3 = [];
  const sock3 = { sendMessage: async (ke, isi) => { dipanggil3.push({ ke, isi }); return { key: { id: 'T3' } }; } };
  const uji4 = jalankan({ sock: sock3, airich: airichRusak });
  try {
    await uji4.kirimKaya('y'.repeat(40), { ke: '628333@s.whatsapp.net' });
    if (dipanggil3.length === 1 && dipanggil3[0].ke === '628333@s.whatsapp.net') ok('kartu gagal jatuh ke teks biasa', 'alamat ' + dipanggil3[0].ke);
    else no('kartu gagal jatuh ke teks biasa', JSON.stringify(dipanggil3));
  } catch (e) {
    no('kartu gagal jatuh ke teks biasa', 'melempar: ' + String(e.message));
  }

  console.log('\n=================================================');
  console.log(' LULUS ' + lulus + ' · GAGAL ' + gagal);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
