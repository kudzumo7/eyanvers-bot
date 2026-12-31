'use strict';
/* ============================================================================
 * REGISTRY KOSONG — perintah/menu sudah DIHAPUS dari bot ini.
 *
 * Sejak rombakan "bot → agen" (lihat AGEN-TOTAL.md) semua pesan ditangani
 * lib/agen/inti.js. Folder commands/ berisi 112 berkas perintah lama sudah
 * dihapus dari repo; isinya masih bisa diambil dari riwayat git:
 *
 *   git log --oneline -- commands/ | head
 *   git show <commit>:commands/menu.js
 *
 * Berkas ini hanya menjaga agar kode lama yang masih `require('../commands')`
 * (panel admin, halaman status, beberapa modul game) tidak crash — yang
 * mereka dapat adalah Map kosong.
 *
 * Menghidupkan alur lama: AGEN_SAJA=0 dan pulihkan folder commands dari git.
 * ========================================================================== */
const registry = new Map();
registry.__kategoriDigabung = 0;
registry.__kategoriBaru = [];
registry.__arsip = true;
module.exports = registry;
