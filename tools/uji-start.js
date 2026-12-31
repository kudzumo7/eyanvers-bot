'use strict';
/* ============================================================================
 * tools/uji-start.js — apakah bot BENAR-BENAR bisa menyala?
 *
 *   node tools/uji-start.js
 *
 * Kenapa uji ini ada: `npm run uji:kode` hanya memeriksa teks, dan uji lain
 * memanggil modul satu per satu. Tidak ada yang menyalakan `index.js` utuh,
 * jadi bug seperti `require('./commands/menu')` (berkasnya sudah dihapus)
 * lolos dari semua uji — bot mati di detik pertama di hosting, dan yang
 * terlihat dari luar cuma "bot diam". Di sini index.js dijalankan sungguhan
 * dengan sesi palsu di folder sementara, lalu diperiksa:
 *
 *   1. tidak ada "Cannot find module" / MODULE_NOT_FOUND di keluaran
 *   2. banner "E Y A N V E R S" tercetak (berarti sudah lewat semua require)
 *   3. proses masih hidup 8 detik kemudian (tidak langsung berhenti)
 *
 * Tidak butuh WhatsApp sungguhan: sesi palsu pasti gagal login, dan itu wajar
 * (bot mencoba menghubungkan ulang). Yang diuji adalah "sampai bisa mencoba",
 * bukan "berhasil login".
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
const cek = (nama, ok, ket = '') => {
  ok ? lulus++ : gagal++;
  console.log(`${ok ? '✅' : '❌'} ${nama}${ket ? ' — ' + ket : ''}`);
};

const sesi = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-start-sesi-'));
/* creds palsu: cukup membuat bot mencoba menyambung, tanpa menyentuh sesi asli */
fs.writeFileSync(path.join(sesi, 'creds.json'), JSON.stringify({
  registered: true, me: { id: '628000000000:1@s.whatsapp.net', name: 'Uji' },
}));

console.log('='.repeat(66));
console.log(' UJI START — bot bisa menyala?');
console.log('='.repeat(66));

const anak = spawn(process.execPath, ['index.js'], {
  cwd: AKAR,
  env: {
    ...process.env,
    SESSION_DIR: sesi,
    SESI_MODE: 'berkas',
    PORT: '0',                 /* panel jangan berebut port saat uji */
    STATUS_PANEL: '0',
    AGEN_SAJA: '1',
  },
});

let keluaran = '';
anak.stdout.on('data', (d) => { keluaran += d.toString(); });
anak.stderr.on('data', (d) => { keluaran += d.toString(); });

let sudahKeluar = null;
anak.once('exit', (kode) => { sudahKeluar = kode == null ? 1 : kode; });

setTimeout(() => {
  const bersih = keluaran.replace(/\x1b\[[0-9;]*m/g, '');
  cek('tidak ada modul hilang', !/Cannot find module|MODULE_NOT_FOUND/.test(bersih),
    (/Cannot find module[^\n]*/.exec(bersih) || [''])[0]);
  cek('banner bot tercetak (semua require lewat)', /E Y A N V E R S/.test(bersih));
  cek('proses masih hidup setelah 8 dtk', sudahKeluar === null,
    sudahKeluar === null ? '' : 'berhenti dengan kode ' + sudahKeluar);

  try { anak.kill('SIGKILL'); } catch (_) {}
  fs.rmSync(sesi, { recursive: true, force: true });
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
}, 8000);
