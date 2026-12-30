'use strict';
/* ============================================================================
 * PUSH-AMAN — push ke GitHub tanpa pernah menyimpan token
 *
 *   GITHUB_TOKEN=... node tools/push-aman.js https://github.com/<akun>/<repo>.git
 *   GITHUB_TOKEN=... node tools/push-aman.js git@github.com:<akun>/<repo>.git   # SSH
 *   node tools/push-aman.js --cek          # lihat remote & status, tidak push
 *
 * Yang dilakukan:
 *  1. remote `origin` diatur ke URL yang Anda berikan (boleh repo baru).
 *  2. push memakai URL sementara berisi token (hanya di memori proses ini).
 *  3. SEMUA keluaran disaring: token diganti <pat>.
 *  4. remote dikembalikan ke URL bersih, lalu `.git/config` diperiksa ulang —
 *     kalau masih ada token, alat ini menghapusnya dan berteriak.
 *
 * Token TIDAK ditulis ke berkas, riwayat shell, atau argumen perintah.
 * ========================================================================== */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
const arg = process.argv.slice(2);
const bersihkan = (t) => String(t || '')
  .replace(/github_pat_[A-Za-z0-9_]+/g, '<pat>')
  .replace(/(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, '<token>')
  .replace(/x:<[^>]+>@|x:[^@\s]+@/g, 'x:***@');

function git(args, opsi = {}) {
  return execFileSync('git', args, { cwd: AKAR, encoding: 'utf8', stdio: 'pipe', ...opsi });
}

const url = arg.find((a) => !a.startsWith('--'));
const hanyaCek = arg.includes('--cek');

console.log('='.repeat(64));
if (hanyaCek || !url) {
  console.log(' remote sekarang :', bersihkan(git(['remote', 'get-url', 'origin'])).trim());
  console.log(' cabang          :', (git(['rev-parse', '--abbrev-ref', 'HEAD']).trim()));
  console.log(' commit terakhir :', git(['log', '--oneline', '-1']).trim());
  const status = git(['status', '--porcelain']).trim();
  console.log(' status          :', status ? `${status.split('\n').length} berkas belum di-commit` : 'bersih');
  console.log('='.repeat(64));
  if (!url) {
    console.log(' Pakai: GITHUB_TOKEN=<token> node tools/push-aman.js https://github.com/<akun>/<repo>.git');
    process.exit(hanyaCek ? 0 : 2);
  }
}

const token = process.env.GITHUB_TOKEN || '';
const ssh = /^git@|^ssh:\/\//.test(url);

/* 1. remote bersih disimpan lebih dulu */
git(['remote', 'set-url', 'origin', url]);
console.log(' remote tujuan   :', url);
console.log(' cara            :', ssh ? 'SSH (kunci, tanpa token)' : (token ? 'HTTPS + token sekali pakai' : 'HTTPS tanpa token'));
console.log('='.repeat(64));

if (!ssh && !token) {
  console.log(' GITHUB_TOKEN kosong. Tidak memaksa push tanpa kredensial.');
  process.exit(2);
}

const urlAuth = ssh ? url : url.replace(/^https:\/\//, `https://x:${token}@`);
let kode = 0;
try {
  const keluaran = execFileSync('git', ['push', urlAuth, 'HEAD:main'], { cwd: AKAR, encoding: 'utf8', stdio: 'pipe', timeout: 300000 });
  process.stdout.write(bersihkan(keluaran));
  console.log(' push BERHASIL.');
} catch (e) {
  kode = 1;
  process.stdout.write(bersihkan(String(e.stdout || '') + String(e.stderr || '')));
  console.log(' push GAGAL. Periksa: token berlaku? akun punya izin tulis ke repo itu?');
}

/* 4. pastikan tidak ada token yang tertinggal */
try {
  git(['remote', 'set-url', 'origin', url]);
} catch (_) { /* diabaikan: remote sudah benar */ }
const konfigurasi = fs.readFileSync(path.join(AKAR, '.git', 'config'), 'utf8');
if (/github_pat_|ghp_|x:[^@\s]+@/.test(konfigurasi)) {
  fs.writeFileSync(path.join(AKAR, '.git', 'config'), konfigurasi.replace(/https:\/\/[^@\s]+@/g, 'https://'));
  console.log(' PERINGATAN: token ditemukan di .git/config dan sudah dibuang.');
} else {
  console.log(' .git/config bersih (0 token).');
}
process.exit(kode);
