'use strict';
/* ============================================================================
 * tools/hosting.js — SATU perintah untuk hosting: panel + bot.
 *
 *   npm run hosting
 *
 * Dulu `npm run hosting` hanya menyalakan panel (web/server.js) dan TIDAK
 * pernah menyalakan bot (index.js). Di Railway, startCommand memang
 * `npm run hosting`, jadi hasilnya: halaman dashboard terbuka normal,
 * /health membalas "ok", tapi WhatsApp tidak pernah tersambung — semua pesan
 * dibalas DIAM. Persis gejala "bot tidak merespons".
 *
 * Start command Railway TIDAK perlu diubah: berkas ini yang dijalankan
 * `npm run hosting`, dan ia menyalakan keduanya:
 *
 *   panel  → web/server.js  (pairing, dashboard, /agent)  di PORT hosting
 *   bot    → index.js       (WhatsApp)  sebagai proses anak panel
 *
 * Bot tetap tidak dinyalakan kalau sesi WhatsApp belum ada — pairing dulu di
 * dashboard. index.js juga diberi STATUS_PANEL=0 karena panelnya sudah
 * dipegang web/server.js (kalau tidak, keduanya berebut PORT yang sama).
 * ========================================================================== */

/* STATUS_PANEL=0 → index.js tidak menyalakan panel sendiri (port bentrok).
   BOT_AUTOSTART=1 → panel menyalakan bot begitu sesi WhatsApp tersedia.
   Keduanya bisa ditimpa dari environment hosting kalau perlu. */
if (process.env.STATUS_PANEL == null) process.env.STATUS_PANEL = '0';
if (process.env.BOT_AUTOSTART == null) process.env.BOT_AUTOSTART = '1';
process.env.HOSTING = '1';

console.log('[HOSTING] panel + bot dalam satu layanan (PORT=' + (process.env.PORT || 8080) + ')');
require('../web/server.js');
