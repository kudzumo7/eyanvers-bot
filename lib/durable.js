'use strict';
/* ============================================================================
 * lib/durable.js — di mana data yang HARUS tahan restart disimpan.
 *
 * Masalah nyata: memori, fakta, jadwal, dan status bot dulu ditulis ke
 * `database/` di dalam kontainer. Di Railway/Render folder itu ikut terhapus
 * setiap deploy atau restart, jadi bot "lupa ingatan" terus padahal berkasnya
 * ada — isinya cuma hilang bersama kontainer lama.
 *
 * Urutan pemilihan folder:
 *   1. DATA_DIR (kalau diisi sendiri)
 *   2. /data  — volume yang biasa dipasang di Railway
 *   3. ./database — lokal (aman untuk di laptop)
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

function folderData() {
  const sendiri = String(process.env.DATA_DIR || '').trim();
  if (sendiri) return sendiri;
  try {
    if (fs.existsSync('/data')) return '/data';
  } catch (_) { /* tanpa izin baca: pakai lokal */ }
  return path.join(__dirname, '..', 'database');
}

function berkasData(nama) {
  return path.join(folderData(), String(nama || 'berkas.json'));
}

/** true kalau penyimpanannya tahan restart (volume/DATA_DIR), bukan folder kontainer. */
function tahanRestart() {
  const f = folderData();
  return f === '/data' || !!String(process.env.DATA_DIR || '').trim();
}

module.exports = { folderData, berkasData, tahanRestart };
