'use strict';
/* ============================================================================
 * UJI HERMES (MODE CLI) — membuktikan provider Hermes benar-benar hidup
 * tanpa perlu API server, dan tetap aman kalau Hermes tidak ada.
 *
 *   npm run uji:hermes-cli
 *
 * Yang diuji (semua lewat kode sungguhan, bukan baca dokumen):
 *   1. tanpa biner & tanpa HERMES_URL  → mode '' , chat() = null, tidak spawn
 *   2. HERMES_CLI=0                    → CLI diabaikan walau biner ada
 *   3. biner ada                        → mode 'cli', chat() memanggil runner
 *   4. prompt yang dikirim memuat system + riwayat percakapan
 *   5. keluaran ber-ANSI dibersihkan, spasi tepi dipangkas
 *   6. runner gagal / timeout          → null + alasan tercatat, tidak melempar
 *   7. kunci HTTP (HERMES_URL) menang atas CLI → mode 'http'
 *   8. kolektif menandai 'hermes' siap saat mode CLI aktif
 *   9. status() melaporkan mode & model CLI
 * ========================================================================== */
const assert = require('assert');
const path = require('path');

let lulus = 0, gagal = 0;
const uji = async (nama, fn) => {
  try { await fn(); lulus += 1; console.log(`✅ ${nama}`); }
  catch (e) { gagal += 1; console.log(`❌ ${nama}\n   ${e.message}`); }
};

const AKAR = path.resolve(__dirname, '..');
const ENV_ASLI = { ...process.env };

function muatUlang(env) {
  for (const k of Object.keys(process.env)) if (!(k in ENV_ASLI)) delete process.env[k];
  Object.assign(process.env, ENV_ASLI, env);
  for (const k of Object.keys(require.cache)) if (k.includes('/lib/hermes') || k.includes('/lib/kolektif')) delete require.cache[k];
  return {
    hermes: require(path.join(AKAR, 'lib', 'hermes')),
    kolektif: require(path.join(AKAR, 'lib', 'kolektif')),
  };
}

(async () => {
  console.log('='.repeat(64));
  console.log(' UJI HERMES — MODE CLI (bukti provider aktif tanpa gateway)');
  console.log('='.repeat(64));

  await uji('1. tanpa biner & tanpa URL → tidak aktif, chat() null tanpa spawn', async () => {
    const { hermes } = muatUlang({ PATH: '/tidak/ada', HERMES_URL: '' });
    assert.strictEqual(hermes.mode(), '', 'mode harus kosong');
    assert.strictEqual(hermes.aktif(), false);
    hermes._uji(() => { throw new Error('runner tidak boleh dipanggil'); });
    assert.strictEqual(await hermes.chat([{ role: 'user', content: 'hai' }]), null);
  });

  await uji('2. HERMES_CLI=0 mematikan mode CLI', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '0', HERMES_URL: '' });
    assert.strictEqual(hermes.mode(), '', 'CLI harus diabaikan');
  });

  await uji('3. biner ada → mode "cli" & chat() memakai runner', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '' , HERMES_URL: '' });
    assert.strictEqual(hermes.mode(), 'cli');
    assert.strictEqual(hermes.aktif(), true);
    let dipanggil = 0;
    hermes._uji(async (args) => { dipanggil += 1; assert.ok(args[0] === '-z'); return { stdout: 'halo dari hermes\n' }; });
    assert.strictEqual(await hermes.chat([{ role: 'user', content: 'hai' }]), 'halo dari hermes');
    assert.strictEqual(dipanggil, 1);
  });

  await uji('4. prompt memuat system + riwayat, model diteruskan lewat -m', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '', HERMES_CLI_MODEL: 'uji/model:free' });
    let prompt = '', argsTerlihat = [];
    hermes._uji(async (args) => { argsTerlihat = args; prompt = args[1]; return { stdout: 'ok' }; });
    await hermes.chat([
      { role: 'system', content: 'KAMU-AGEN' },
      { role: 'user', content: 'PERTANYAAN-1' },
      { role: 'assistant', content: 'JAWABAN-1' },
    ]);
    assert.ok(prompt.includes('KAMU-AGEN'), 'system harus ikut');
    assert.ok(prompt.includes('PERTANYAAN-1') && prompt.includes('JAWABAN-1'), 'riwayat harus ikut');
    assert.ok(argsTerlihat.includes('uji/model:free'), 'model harus diteruskan');
  });

  await uji('5. ANSI dibersihkan & tepi dipangkas', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '' });
    hermes._uji(async () => ({ stdout: '\u001b[32m  jawaban bersih  \u001b[0m\n' }));
    assert.strictEqual(await hermes.chat([{ role: 'user', content: 'x' }]), 'jawaban bersih');
  });

  await uji('6. runner gagal → null + alasan tercatat, tidak melempar', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '' });
    hermes.hidupkan();
    hermes._uji(async () => { throw new Error('timeout 90000ms'); });
    const hasil = await hermes.chat([{ role: 'user', content: 'x' }]);
    assert.strictEqual(hasil, null);
    const st = hermes.status();
    assert.ok(String(st.alasan).includes('CLI'), 'alasan harus menyebut CLI: ' + st.alasan);
    assert.strictEqual(st.jumlahGagal, 1);
  });

  await uji('7. HERMES_URL + kunci menang atas CLI (mode http)', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: 'http://127.0.0.1:9/v1', HERMES_API_KEY: 'kunci-uji', HERMES_AKTIF: '1' });
    assert.strictEqual(hermes.mode(), 'http');
  });

  await uji('8. kolektif: "hermes" siap saat CLI aktif', async () => {
    const { kolektif } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '' });
    const ai = require(path.join(AKAR, 'lib', 'ai'));
    const siap = kolektif.daftarTersedia(ai.penyedia);
    assert.ok(siap.includes('hermes'), 'hermes harus siap: ' + siap.join(','));
  });

  await uji('9. status() melaporkan mode & model CLI', async () => {
    const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '', HERMES_CLI_MODEL: 'm/cli:free' });
    const st = hermes.status();
    assert.strictEqual(st.mode, 'cli');
    assert.strictEqual(st.modelCli, 'm/cli:free');
    assert.ok(String(st.biner).endsWith('hermes'), 'biner harus dilaporkan: ' + st.biner);
  });

  /* 10. uji sambung NYATA bila biner + kunci tersedia (dilewati kalau tidak) */
  const bisaNyata = (() => {
    try {
      const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '' });
      return hermes.mode() === 'cli' && !!process.env.HERMES_CLI_NYATA;
    } catch (_) { return false; }
  })();
  if (bisaNyata) {
    await uji('10. NYATA: satu prompt dijawab Hermes', async () => {
      const { hermes } = muatUlang({ PATH: '/tmp/hv/bin', HERMES_CLI: '', HERMES_URL: '' });
      const t0 = Date.now();
      const jawab = await hermes.chat([{ role: 'user', content: 'Balas satu kata: siap' }], 32);
      assert.ok(jawab && jawab.length, 'harus ada jawaban');
      console.log(`   → "${String(jawab).slice(0, 50)}" · ${Date.now() - t0} ms`);
    });
  } else {
    console.log('⏭  10. NYATA dilewati (set HERMES_CLI_NYATA=1 untuk menguji kuota sungguhan)');
  }

  Object.keys(process.env).forEach((k) => { if (!(k in ENV_ASLI)) delete process.env[k]; });
  console.log('\n' + '='.repeat(64));
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('='.repeat(64));
  process.exit(gagal ? 1 : 0);
})();
