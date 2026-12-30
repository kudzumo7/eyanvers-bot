'use strict';
/* ============================================================================
 * CEK DEPLOY — periksa berkas deploy sebelum push ke Heroku/Railway
 *
 *   node tools/cek-deploy.js        # atau: npm run cek:deploy
 *
 * Yang diperiksa (semuanya bisa diuji tanpa internet):
 *  - Procfile ada, formatnya `proses: perintah`, dan prosesnya bukan "web"
 *    (bot ini worker; tanpa ini Heroku menunggu port yang tidak pernah dibuka)
 *  - perintah di Procfile benar-benar ada (scripts npm atau berkas .js)
 *  - Aptfile berisi paket font (tanpa font, semua stiker teks rusak)
 *  - app.json valid JSON, punya buildpack nodejs + apt, formation worker
 *  - package.json: engines.node >= 20, ada script start
 *  - .slugignore tidak membuang folder yang dibutuhkan saat jalan (assets, lib, commands)
 *  - nixpacks.toml (Railway) tidak menghapus paket font
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
const cek = (nama, syarat, detail = '') => {
  if (syarat) { lulus += 1; console.log(`✅ ${nama}`); }
  else { gagal += 1; console.log(`❌ ${nama}${detail ? ` — ${detail}` : ''}`); }
};
const baca = (f) => { try { return fs.readFileSync(path.join(AKAR, f), 'utf8'); } catch (_) { return ''; } };
const ada = (f) => fs.existsSync(path.join(AKAR, f));

console.log('='.repeat(60));
console.log(' CEK BERKAS DEPLOY');
console.log('='.repeat(60));

/* ------------------------------- Procfile ------------------------------- */
const procfile = baca('Procfile').trim();
cek('Procfile ada', procfile.length > 0);
const barisProc = procfile.split('\n').map((b) => b.trim()).filter(Boolean);
const proses = barisProc.map((b) => b.split(':')[0].trim());
const perintah = barisProc.map((b) => b.split(':').slice(1).join(':').trim());
cek('format Procfile `nama: perintah`', barisProc.every((b) => /^[a-z0-9_-]+:\s*\S+/.test(b)), procfile);
cek('proses berupa worker (bukan web)', proses.includes('worker') && !proses.includes('web'), proses.join(', '));
const cmd = perintah.join(' ');
cek('perintah memanggil entry point yang ada',
  /node index\.js|npm run/.test(cmd) && (cmd.includes('index.js') ? ada('index.js') : true), cmd);

/* -------------------------------- Aptfile -------------------------------- */
const apt = baca('Aptfile').split('\n').map((b) => b.trim()).filter((b) => b && !b.startsWith('#'));
cek('Aptfile ada', apt.length > 0);
cek('Aptfile memasang imagemagick', apt.includes('imagemagick'), apt.join(', '));
cek('Aptfile memasang fontconfig + font',
  apt.includes('fontconfig') && apt.some((p) => p.startsWith('fonts-')), apt.join(', '));
cek('Aptfile memasang font emoji', apt.includes('fonts-noto-color-emoji'), apt.join(', '));

/* -------------------------------- app.json ------------------------------- */
let app = null;
try { app = JSON.parse(baca('app.json')); } catch (_) { app = null; }
cek('app.json valid JSON', !!app);
if (app) {
  const bp = (app.buildpacks || []).map((b) => b.url || b);
  cek('app.json memakai buildpack nodejs', bp.some((u) => /heroku\/nodejs/.test(u)), bp.join(', '));
  cek('app.json memakai buildpack apt', bp.some((u) => /buildpack-apt/.test(u)), bp.join(', '));
  cek('urutan buildpack: nodejs sebelum apt',
    bp.findIndex((u) => /heroku\/nodejs/.test(u)) < bp.findIndex((u) => /buildpack-apt/.test(u)), bp.join(' → '));
  cek('formation worker ada dan web tidak dipaksa',
    !!app.formation && !!app.formation.worker && !app.formation.web, JSON.stringify(app.formation));
  const env = app.env || {};
  cek('env wajib di app.json masuk akal',
    ['OWNER_NUMBER', 'PAIRING_NUMBER'].every((k) => env[k] && env[k].required === true),
    Object.keys(env).join(', '));
}

/* ------------------------------ package.json ----------------------------- */
const pkg = JSON.parse(baca('package.json'));
cek('script start ada', typeof pkg.scripts?.start === 'string', pkg.scripts?.start);
cek('engines.node >= 20', />=?\s*2[0-9]/.test(String(pkg.engines?.node || '')), String(pkg.engines?.node));
cek('main menunjuk berkas yang ada', !!pkg.main && ada(pkg.main), String(pkg.main));

/* ------------------------------ .slugignore ------------------------------ */
const slug = baca('.slugignore').split('\n').map((b) => b.trim()).filter((b) => b && !b.startsWith('#'));
const terlarang = slug.filter((p) => ['assets', 'lib', 'commands', 'data', 'web', 'database'].includes(p.replace(/\/$/, '')));
cek('.slugignore tidak membuang folder yang dipakai saat jalan', terlarang.length === 0, terlarang.join(', '));

/* ---------------------------- nixpacks (Railway) ------------------------- */
if (ada('nixpacks.toml')) {
  const nix = baca('nixpacks.toml');
  cek('nixpacks masih memasang font', /fontconfig/.test(nix) && /dejavu_fonts/.test(nix));
  cek('nixpacks start command masuk akal', /cmd\s*=/.test(nix));
}

/* ------------------------------ railway ---------------------------------- */
let railway = null;
try { railway = JSON.parse(baca('railway.json')); } catch (_) { railway = null; }
cek('railway.json ada & JSON valid', !!railway);
cek('railway.json memakai NIXPACKS', railway?.build?.builder === 'NIXPACKS', JSON.stringify(railway?.build));
cek('railway start command memakai script yang ada',
  !!railway?.deploy?.startCommand && (() => {
    const m = /npm run ([a-z0-9:_-]+)/.exec(railway.deploy.startCommand);
    const pkg = JSON.parse(baca('package.json'));
    return m && !!pkg.scripts[m[1]];
  })(), railway?.deploy?.startCommand);
cek('railway healthcheck /health', railway?.deploy?.healthcheckPath === '/health');
cek('railway hanya 1 replika (hindari konflik sesi WA)',
  !railway?.deploy?.numReplicas || railway.deploy.numReplicas === 1, String(railway?.deploy?.numReplicas));
cek('nixpacks.toml tidak menghapus paket font',
  /dejavu_fonts/.test(baca('nixpacks.toml')) && /fontconfig/.test(baca('nixpacks.toml')));
cek('web/server.js memakai PORT dari PaaS (Railway)',
  /process\.env\.PORT/.test(baca('web/server.js')));
cek('web/server.js punya rute /health',
  /u\.pathname === '\/health'/.test(baca('web/server.js')));
cek('panduan RAILWAY.md memuat volume /data + STATUS_TOKEN + 1 replika',
  /\/data/.test(baca('RAILWAY.md')) && /STATUS_TOKEN/.test(baca('RAILWAY.md')) && /Satu replika|1 replika/i.test(baca('RAILWAY.md')));

/* -------------------------- sesi persisten ------------------------------- */
cek('paket mongodb terpasang', (() => { try { require.resolve('mongodb'); return true; } catch (_) { return false; } })());
cek('config.js membaca MONGODB_URI', /MONGODB_URI/.test(baca('config.js')));
cek('index.js memakai penyimpanan sesi (lib/sesi)',
  /require\('\.\/lib\/sesi'\)/.test(baca('index.js')) && !/useMultiFileAuthState/.test(baca('index.js')));
cek('app.json punya MONGODB_URI (opsional)',
  !!app && !!app.env && !!app.env.MONGODB_URI && app.env.MONGODB_URI.required === false);
cek('panduan sesi persisten ada', baca('SESI-PERSISTEN.md').length > 800);
cek('panduan sesi menyebut risiko kredensial', /setara kendali penuh/i.test(baca('SESI-PERSISTEN.md')));

/* ----------------------------- dokumentasi ------------------------------- */
const dok = baca('HEROKU.md');
cek('panduan Heroku ada', dok.length > 500);
cek('panduan jujur soal sesi hilang di Heroku', /sesi.*hilang|hilang.*sesi/i.test(dok) || /tidak bertahan/i.test(dok));
cek('panduan menyebut alternatif volume (Railway /data)', /\/data/.test(dok));

/* ------------------- halaman pairing di titik masuk hosting -------------- */
const srv = baca('web/server.js');
cek('web/server.js memasang panel pairing /pair', /buatPanelPairing/.test(srv));
cek('API pairing dijaga token (bukan terbuka)', /tokenSah\(req, u\)/.test(srv));
cek('parseEnv tahan .env tidak ada (hosting pakai env var)', /catch \(_\) \{[\s\S]{0,120}process\.env/.test(srv));
cek('panduan hosting menyebut PAIR_TOKEN', /PAIR_TOKEN/.test(baca('RAILWAY.md')));

console.log('\n=================================================');
console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
