'use strict';
/* ============================================================================
 * lib/hitung-balas.js — pencatat percobaan balasan (m.reply).
 *
 * Kenapa perlu: /health punya `dibalas` dan `kirim`, tetapi keduanya hanya
 * dihitung pada jalur `kirimKaya()` (pembungkus agen). Banyak balasan keluar
 * lewat `m.reply()` yang memanggil `sock.sendMessage` langsung, sehingga
 * kegagalannya TIDAK terlihat di mana pun — laporan tampak "belum membalas"
 * padahal balasan dicoba dan gagal, atau sebaliknya.
 *
 * Modul ini sengaja kecil dan tanpa dependensi supaya bisa dipakai bersama
 * oleh lib/serialize.js (tempat m.reply dibuat) dan index.js (yang menulis
 * status untuk /health) tanpa saling require sehingga tidak ada lingkaran.
 * ========================================================================== */

const keadaan = {
  coba: 0,
  ok: 0,
  gagal: 0,
  keLid: 0,        /* berapa kali alamat balasan masih berupa @lid */
  galat: [],       /* maksimal 5 kegagalan terakhir, untuk dibaca /health */
  terakhir: null,
};

function catatCoba(alamat) {
  keadaan.coba += 1;
  if (String(alamat || '').endsWith('@lid')) keadaan.keLid += 1;
  keadaan.terakhir = { jam: new Date().toISOString(), alamat: String(alamat || ''), hasil: 'coba' };
}

function catatOk(alamat) {
  keadaan.ok += 1;
  keadaan.terakhir = { jam: new Date().toISOString(), alamat: String(alamat || ''), hasil: 'ok' };
}

function catatGagal(alamat, e) {
  keadaan.gagal += 1;
  const pesan = String((e && e.message) || e || 'tanpa pesan').slice(0, 180);
  keadaan.galat = [{ jam: new Date().toISOString(), alamat: String(alamat || ''), pesan }, ...keadaan.galat].slice(0, 5);
  keadaan.terakhir = { jam: new Date().toISOString(), alamat: String(alamat || ''), hasil: 'gagal', pesan };
}

function ringkas() {
  return {
    coba: keadaan.coba,
    ok: keadaan.ok,
    gagal: keadaan.gagal,
    masihKeLid: keadaan.keLid,
    terakhir: keadaan.terakhir,
    galat: keadaan.galat,
  };
}

module.exports = { catatCoba, catatOk, catatGagal, ringkas };
