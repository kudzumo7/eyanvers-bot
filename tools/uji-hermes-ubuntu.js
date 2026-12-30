'use strict';
/* ============================================================================
 * UJI SKRIP PASANG HERMES (Ubuntu) + LABEL PERANGKAT WHATSAPP
 *
 *   node tools/uji-hermes-ubuntu.js            # cepat (±10 dtk, butuh internet)
 *   node tools/uji-hermes-ubuntu.js --penuh    # + pemasangan sungguhan (±1-2 mnt)
 *
 * Bagian A — hermes-pack/pasang-hermes-ubuntu.sh
 *   Skrip ini benar-benar DIJALANKAN, bukan hanya dibaca: versi palsu harus
 *   ditolak (artinya pip & verifikasi bekerja), dan opsi --penuh memasang
 *   Hermes sungguhan di folder sementara.
 *
 * Bagian B — label perangkat di WhatsApp ("Perangkat tertaut")
 *   Membuktikan DEVICE_APP / DEVICE_OS dibaca dengan benar dan platform asing
 *   ditolak (kembali ke Ubuntu) supaya WhatsApp tidak menolak pairing.
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
const SKRIP = path.join(AKAR, 'hermes-pack', 'pasang-hermes-ubuntu.sh');
const PENUH = process.argv.includes('--penuh');

let lulus = 0;
let gagal = 0;
const cek = async (nama, fn) => {
  try {
    await fn();
    lulus += 1;
    console.log(`✅ ${nama}`);
  } catch (e) {
    gagal += 1;
    console.log(`❌ ${nama} — ${e.message}`);
  }
};

const baca = (p) => fs.readFileSync(path.join(AKAR, p), 'utf8');
const muatConfigBaru = (env) => {
  const simpan = {};
  for (const [k, v] of Object.entries(env)) { simpan[k] = process.env[k]; process.env[k] = v; }
  delete require.cache[require.resolve(path.join(AKAR, 'config.js'))];
  const cfg = require(path.join(AKAR, 'config.js'));
  for (const [k, v] of Object.entries(env)) {
    if (simpan[k] == null) delete process.env[k]; else process.env[k] = simpan[k];
  }
  delete require.cache[require.resolve(path.join(AKAR, 'config.js'))];
  return cfg;
};

console.log('='.repeat(70));
console.log(' UJI SKRIP PASANG HERMES (UBUNTU) + LABEL PERANGKAT');
console.log('='.repeat(70));

(async () => {
  await cek('skrip ada, bisa dieksekusi, sintaks bash sah', () => {
    assert.ok(fs.existsSync(SKRIP), 'skrip tidak ada');
    assert.ok(fs.statSync(SKRIP).mode & 0o111, 'skrip tidak executable');
    execFileSync('bash', ['-n', SKRIP], { stdio: 'pipe' });
  });

  await cek('skrip berisi pengaman yang wajib (bukan skrip asal jalan)', () => {
    const s = fs.readFileSync(SKRIP, 'utf8');
    assert.match(s, /set -euo pipefail/, 'tidak berhenti saat error');
    assert.match(s, /hermes-agent==\$VERSI|hermes-agent=="\$VERSI"/, 'versi tidak dipin');
    assert.match(s, /\$BIN" --version|hermes --version/, 'tidak memverifikasi hasil pemasangan');
    assert.match(s, />>> hermes-agent >>>/, 'penanda .bashrc tidak ada (bisa menulis dua kali)');
    assert.match(s, /TANPA_APT/, 'tidak ada jalan untuk lingkungan tanpa apt');
    assert.match(s, /HERMES_HOME/, 'tidak menyiapkan HERMES_HOME');
    assert.match(s, /python3-venv/, 'tidak menangani modul venv yang hilang');
  });

  await cek('versi palsu ditolak dengan pesan jelas (pip & verifikasi bekerja)', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-hermes-'));
    try {
      const r = spawnSync('bash', [SKRIP], {
        cwd: AKAR, encoding: 'utf8', timeout: 180000,
        env: { ...process.env, HOME: home, TANPA_APT: '1', TANPA_RC: '1', HERMES_VERSION: '99.99.99' },
      });
      const keluaran = String(r.stdout || '') + String(r.stderr || '');
      assert.notEqual(r.status, 0, `skrip tetap "berhasil" padahal versi tidak ada.\n${keluaran.slice(-300)}`);
      assert.match(keluaran, /gagal|GAGAL|ERROR/i, 'tidak ada pesan kegagalan');
      /* tidak boleh mengklaim selesai saat gagal */
      assert.ok(!/SELESAI — Hermes terpasang/.test(keluaran), 'mengklaim SELESAI padahal gagal');
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
  });

  await cek('HERMES_DIR dihormati (lokasi pemasangan mengikuti)', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-hermes-'));
    const dir = path.join(home, 'lokasi-khusus');
    try {
      const r = spawnSync('bash', [SKRIP], {
        cwd: AKAR, encoding: 'utf8', timeout: 180000,
        env: { ...process.env, HOME: home, HERMES_DIR: dir, TANPA_APT: '1', TANPA_RC: '1', HERMES_VERSION: '99.99.99' },
      });
      const keluaran = String(r.stdout || '') + String(r.stderr || '');
      assert.ok(keluaran.includes(dir), 'lokasi khusus tidak dipakai/ditampilkan');
      assert.ok(fs.existsSync(dir), 'folder HERMES_DIR tidak dibuat');
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
  });

  if (PENUH) {
    await cek('PENUH: pemasangan sungguhan lalu diulang (idempotent)', () => {
      const home = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-hermes-penuh-'));
      try {
        const env = { ...process.env, HOME: home, TANPA_APT: '1', HERMES_VERSION: process.env.HERMES_VERSION || '0.19.0' };
        const r1 = spawnSync('bash', [SKRIP], { cwd: AKAR, encoding: 'utf8', timeout: 600000, env });
        const o1 = String(r1.stdout || '') + String(r1.stderr || '');
        assert.equal(r1.status, 0, `pemasangan gagal:\n${o1.slice(-400)}`);
        assert.match(o1, /SELESAI — Hermes terpasang/);

        const bin = path.join(home, '.hermes', 'venv', 'bin', 'hermes');
        assert.ok(fs.existsSync(bin), 'perintah hermes tidak ada setelah pemasangan');
        const versi = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 60000 });
        assert.ok(versi.length > 0, 'hermes --version tidak mengeluarkan apa pun');

        const r2 = spawnSync('bash', [SKRIP], { cwd: AKAR, encoding: 'utf8', timeout: 600000, env });
        const o2 = String(r2.stdout || '') + String(r2.stderr || '');
        assert.equal(r2.status, 0, 'pemasangan ulang gagal');
        assert.match(o2, /virtualenv sudah ada/, 'pemasangan ulang membuat venv baru (menghapus yang lama?)');
        const rc = fs.readFileSync(path.join(home, '.bashrc'), 'utf8');
        assert.equal((rc.match(/>>> hermes-agent >>>/g) || []).length, 1, '.bashrc ditulis lebih dari sekali');
      } finally { fs.rmSync(home, { recursive: true, force: true }); }
    });
  } else {
    console.log('⏭️  (pemasangan sungguhan dilewati — jalankan dengan --penuh)');
  }

  /* ------------------------------ label perangkat ------------------------------ */
  await cek('label default sekarang "Hermes (Ubuntu)" (tanpa set env apa pun)', () => {
    const cfg = muatConfigBaru({ DEVICE_APP: '', DEVICE_OS: '', BOT_NAME: 'EYANVERS' });
    assert.equal(cfg.deviceApp, 'Hermes', `default masih ${cfg.deviceApp}`);
    assert.equal(cfg.deviceOs, 'Ubuntu');
  });

  await cek('DEVICE_APP bisa diganti sesuka hati', () => {
    const cfg = muatConfigBaru({ DEVICE_APP: 'EYANVERS', DEVICE_OS: '', BOT_NAME: 'X' });
    assert.equal(cfg.deviceApp, 'EYANVERS');
    assert.equal(cfg.deviceOs, 'Ubuntu');
  });

  await cek('platform asing ditolak (kembali Ubuntu), platform sah diterima', () => {
    assert.equal(muatConfigBaru({ DEVICE_OS: 'Kali Linux' }).deviceOs, 'Ubuntu');
    assert.equal(muatConfigBaru({ DEVICE_OS: 'Windows' }).deviceOs, 'Windows');
    assert.equal(muatConfigBaru({ DEVICE_OS: 'Mac OS' }).deviceOs, 'Mac OS');
  });

  await cek('nama kepanjangan dipotong (WhatsApp membatasi)', () => {
    const cfg = muatConfigBaru({ DEVICE_APP: 'X'.repeat(60) });
    assert.ok(cfg.deviceApp.length <= 24, `panjang ${cfg.deviceApp.length}`);
  });

  await cek('index.js memakai label dari config (bukan "Chrome (Ubuntu)" hard-code)', () => {
    const idx = baca('index.js');
    assert.match(idx, /browser:\s*\[cfg\.deviceOs/, 'label belum memakai config');
    assert.ok(!/Browsers\.ubuntu\('Chrome'\)/.test(idx), 'hard-code lama masih ada');
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
