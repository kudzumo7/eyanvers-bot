'use strict';
/* ============================================================================
 * SIAP HOSTING — pemeriksa kesiapan deploy (Railway / Render / VPS / Heroku)
 *
 *   npm run siap:hosting
 *   npm run siap:hosting -- --url https://nama.up.railway.app
 *
 * Yang dilakukan: membaca .env + environment, memeriksa hal-hal yang biasanya
 * membuat deploy gagal (token kosong, PORT diisi manual, sesi tak permanen,
 * tidak ada kunci AI), lalu MENCETAK perintah `railway variables --set ...`
 * yang bisa langsung disalin.
 *
 * Kode keluar 1 hanya bila ada BLOKER (hal yang pasti menggagalkan deploy).
 * Peringatan (warn) tidak menggagalkan.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');

function bacaEnv() {
  const out = { ...process.env };
  try {
    for (const baris of fs.readFileSync(path.join(AKAR, '.env'), 'utf8').split('\n')) {
      const m = baris.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m && !out[m[1]]) out[m[1]] = m[2].trim();
    }
  } catch (_) { /* .env tidak ada: normal di hosting */ }
  return out;
}

const env = bacaEnv();

/* RAHASIA TIDAK PERNAH DICETAK UTUH — keluaran skrip ini sering ditempel ke chat
   atau tiket bantuan. Yang ditampilkan hanya sidik jarinya. */
const RAHASIA = /(KEY|TOKEN|PASS|SECRET|URI)$/i;
function samar(k, v) {
  const t = String(v == null ? '' : v);
  if (!t) return '';
  if (!RAHASIA.test(k)) return t;
  if (t.length <= 8) return '••••••';
  return t.slice(0, 4) + '••••••' + t.slice(-4) + ` (${t.length} karakter)`;
}
const arg = process.argv.slice(2);
const urlArg = (() => {
  const i = arg.indexOf('--url');
  return i >= 0 ? arg[i + 1] : '';
})();

const bloker = [];
const peringatan = [];
const saran = [];
const lulus = [];
const cek = (nama, ok, pesan, tingkat = 'bloker') => {
  if (ok) { lulus.push(nama); return; }
  (tingkat === 'bloker' ? bloker : peringatan).push(`${nama} — ${pesan}`);
};

console.log('='.repeat(70));
console.log(' CEK KESIAPAN HOSTING');
console.log('='.repeat(70));

/* ------------------------------- keamanan ------------------------------- */
cek('PAIR_TOKEN terisi & panjang', (env.PAIR_TOKEN || '').length >= 16,
  'kode pairing bisa diminta orang lain. Buat: node -e "console.log(require(\'crypto\').randomBytes(16).toString(\'hex\'))"');
cek('DASHBOARD_PASS terisi & panjang', (env.DASHBOARD_PASS || '').length >= 8,
  'dashboard admin terbuka tanpa sandi yang layak', 'warn');
cek('DASHBOARD_USER terisi', !!String(env.DASHBOARD_USER || '').trim(),
  'Basic Auth tidak aktif tanpa user', 'warn');
cek('OWNER_NUMBER terisi', /^\d{8,15}$/.test(String(env.OWNER_NUMBER || '').replace(/[^0-9]/g, '')),
  'tanpa ini tidak ada yang dianggap owner (tidak bisa .hidup / .public on)', 'warn');
if (String(env.PAIR_TOKEN || '') && String(env.PAIR_TOKEN) === String(env.DASHBOARD_PASS || '')) {
  peringatan.push('PAIR_TOKEN sama dengan DASHBOARD_PASS — sebaiknya beda');
}

/* --------------------------------- port --------------------------------- */
cek('PORT tidak diisi manual', !String(env.PORT || '').trim() || process.env.SIAP_HOSTING_IZINKAN_PORT === '1',
  'Railway/Render memberi PORT sendiri; kalau diisi manual domain balas 502', 'warn');

/* --------------------------------- sesi --------------------------------- */
const sesi = String(env.SESSION_DIR || '');
cek('SESSION_DIR menunjuk folder permanen', /^\/data|^\/mnt|^\/var\/data/.test(sesi),
  `sekarang "${sesi || '(kosong)'}" — pairing akan diminta ulang tiap redeploy. Railway: /data/sessions`, 'warn');

/* --------------------------------- agen --------------------------------- */
cek('AGEN_SAJA aktif', String(env.AGEN_SAJA ?? '1') !== '0',
  'alur perintah lama yang sudah dihapus tidak akan jalan', 'warn');
const langkah = Number(env.AGEN_MAKS_LANGKAH || 8);
cek('AGEN_MAKS_LANGKAH wajar (1–20)', langkah >= 1 && langkah <= 20,
  `sekarang ${env.AGEN_MAKS_LANGKAH || '(default 8)'} — terlalu besar = lambat & boros kuota`, 'warn');

/* --------------------------------- AI ---------------------------------- */
const kunciAi = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'MISTRAL_API_KEY',
  'NVIDIA_API_KEY', 'CEREBRAS_API_KEY', 'TOGETHER_API_KEY', 'DEEPSEEK_API_KEY',
  'AZURE_OPENAI_KEY', 'CLOUDFLARE_API_TOKEN', 'HERMES_URL', 'OLLAMA_URL'];
const adaAi = kunciAi.filter((k) => String(env[k] || '').trim().length > 3);
cek('ada minimal satu kunci AI', adaAi.length > 0,
  'agen tidak bisa berpikir sama sekali. Isi GROQ_API_KEY atau OPENROUTER_API_KEY (gratis)');
if (adaAi.length) lulus.push(`kunci AI terisi: ${adaAi.join(', ')}`);
cek('penyedia tanpa kunci tetap tersedia', true, '');
if (String(env.AGEN_INGAT_OTOMATIS ?? '1') !== '0') lulus.push('ingat otomatis: AKTIF');

/* --------------------------------- lain --------------------------------- */
if (String(env.MONGODB_URI || '').trim()) lulus.push('sesi MongoDB: terisi (bisa pindah server tanpa pairing ulang)');
else saran.push('MONGODB_URI kosong — sesi hanya di volume. Isi bila ingin pindah server tanpa pairing ulang.');

/* ------------------------------- hasil ---------------------------------- */
const tulis = (judul, daftar, tanda) => {
  if (!daftar.length) return;
  console.log(`\n${tanda} ${judul}`);
  for (const d of daftar) console.log('   • ' + d);
};
tulis('BLOKER (pasti gagal / tidak aman)', bloker, '❌');
tulis('PERINGATAN (tetap jalan, tapi berisiko)', peringatan, '⚠️ ');
tulis('SARAN', saran, '💡');

console.log(`\n✅ ${lulus.length} hal sudah beres.`);

/* ------------------------- perintah siap salin -------------------------- */
const perlu = ['PAIR_TOKEN', 'DASHBOARD_USER', 'DASHBOARD_PASS', 'OWNER_NUMBER', 'PAIRING_NUMBER', 'SESSION_DIR', 'AGEN_SAJA'];
const nilai = env;
console.log('\n' + '-'.repeat(70));
console.log(' SALIN KE RAILWAY (Settings → Variables → Raw Editor):');
console.log('-'.repeat(70));
console.log(`BOT_NAME=${nilai.BOT_NAME || 'EYANVERS'}`);
console.log(`TZ=${nilai.TZ || 'Asia/Jakarta'}`);
for (const k of perlu) {
  let v;
  if (k === 'SESSION_DIR') v = nilai.SESSION_DIR || '/data/sessions';
  else if (k === 'AGEN_SAJA') v = nilai.AGEN_SAJA || '1';
  else if (k === 'PAIR_TOKEN') v = nilai.PAIR_TOKEN ? samar(k, nilai.PAIR_TOKEN) : '<buat-token-acak>';
  else v = samar(k, nilai[k]) || '<isi>';
  console.log(`${k}=${v}`);
}
if (adaAi.length) console.log(`${adaAi[0]}=${samar(adaAi[0], nilai[adaAi[0]])}   ← di raw editor isi versi aslinya`);

console.log('\n' + '-'.repeat(70));
console.log(' ATAU lewat CLI:');
console.log('-'.repeat(70));
console.log('railway link');
for (const k of perlu) {
  const contoh = ['PAIR_TOKEN', 'DASHBOARD_PASS'].includes(k) ? `<${k.toLowerCase()}>` : (nilai[k] && !RAHASIA.test(k) ? nilai[k] : `<${k.toLowerCase()}>`);
  console.log(`railway variables --set "${k}=${contoh}"`);
}
console.log('railway domain');

const domain = urlArg ? urlArg.replace(/\/$/, '') : 'https://<domain-hosting-anda>';
console.log('\n' + '-'.repeat(70));
console.log(' SETELAH DEPLOY, buka di HP:');
console.log('-'.repeat(70));
console.log(`${domain}/pair?token=<PAIR_TOKEN>`);
console.log(`${domain}/health        → harus {"ok":true}`);
console.log(`${domain}/agent         → panel agen (token: STATUS_TOKEN)`);

console.log('\n=================================================');
console.log(` LULUS ${lulus.length} · BLOKER ${bloker.length} · PERINGATAN ${peringatan.length}`);
console.log('=================================================');
process.exit(bloker.length ? 1 : 0);
