'use strict';
/* ============================================================================
 * PANEL PAIRING — halaman web PUBLIK untuk menautkan WhatsApp
 *
 *   GET /pair?token=XXXX        → halaman (bisa dibuka dari HP)
 *   POST /api/pair             → buat kode   (butuh Basic Auth ATAU token)
 *   GET  /api/pair/status      → status      (butuh Basic Auth ATAU token)
 *   POST /api/reset-session    → hapus sesi  (butuh Basic Auth ATAU token)
 *
 * Kenapa halaman terpisah dari dashboard /:
 *   - dashboard penuh setelan .env (berat di HP), /pair cuma satu tugas;
 *   - boleh dibuka tanpa Basic Auth supaya bisa dari HP, TAPI API-nya tetap
 *     dijaga token (`PAIR_TOKEN`, atau `STATUS_TOKEN`, atau DASHBOARD_PASS).
 *
 * Catatan keamanan: kode pairing = kunci masuk akun WhatsApp. Karena itu kode
 * HANYA dikirim ke pemanggil yang membawa token sah. Tanpa token, status hanya
 * berisi fase & "sudah tertaut atau belum" — tanpa kode, tanpa nomor.
 * ========================================================================== */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Token yang diterima untuk API pairing. */
function tokenPairing(env = process.env) {
  return String(env.PAIR_TOKEN || env.STATUS_TOKEN || env.DASHBOARD_PASS || '').trim();
}

/** true kalau permintaan membawa token pairing yang sah. */
function tokenSah(req, u, env = process.env) {
  const benar = tokenPairing(env);
  if (!benar) return false;
  const dariHeader = String(req.headers['x-pair-token'] || '').trim();
  if (dariHeader && dariHeader === benar) return true;
  const dariQuery = String(new URL(req.url, 'http://x').searchParams.get('token') || '').trim();
  return dariQuery === benar;
}

/* ----------------------------- halaman HTML ----------------------------- */
function htmlPairing({ nomor = '', adaToken = false, nama = 'EYANVERS' } = {}) {
  return `<!DOCTYPE html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0f172a">
<title>Tautkan WhatsApp · ${esc(nama)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
    background:radial-gradient(1200px 600px at 10% -10%,#dbeafe 0%,transparent 55%),
               radial-gradient(900px 500px at 110% 10%,#dcfce7 0%,transparent 50%),#f8fafc;
    color:#0f172a;min-height:100vh;padding:18px;display:flex;justify-content:center;align-items:flex-start}
  .wrap{width:100%;max-width:520px}
  header{display:flex;align-items:center;gap:12px;margin:6px 0 16px}
  .logo{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:24px;
    background:linear-gradient(140deg,#22c55e,#0ea5e9);box-shadow:0 8px 20px rgba(14,165,233,.28)}
  h1{font-size:19px;font-weight:800;letter-spacing:-.3px}
  header p{font-size:12.5px;color:#64748b;margin-top:2px}
  .card{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:18px;
    box-shadow:0 10px 30px rgba(15,23,42,.06);margin-bottom:14px}
  .card h2{font-size:14.5px;font-weight:750;margin-bottom:10px;display:flex;align-items:center;gap:8px}
  .num{width:22px;height:22px;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:12px;
    font-weight:800;display:grid;place-items:center;flex:0 0 auto}
  label{display:block;font-size:12.5px;font-weight:650;color:#334155;margin-bottom:6px}
  .row{display:flex;gap:8px}
  input{flex:1;width:100%;padding:13px 14px;border:1.5px solid #cbd5e1;border-radius:12px;
    font-size:16px;background:#f8fafc;transition:.15s;font-family:inherit}
  input:focus{outline:none;border-color:#0ea5e9;background:#fff;box-shadow:0 0 0 4px rgba(14,165,233,.13)}
  .hint{font-size:11.5px;color:#64748b;margin-top:7px;line-height:1.5}
  button{border:0;border-radius:12px;font-family:inherit;font-weight:700;font-size:14.5px;
    padding:13px 16px;cursor:pointer;transition:.15s;white-space:nowrap}
  button:disabled{opacity:.55;cursor:not-allowed}
  .utama{width:100%;color:#fff;background:linear-gradient(135deg,#16a34a,#0d9488);
    box-shadow:0 8px 18px rgba(13,148,136,.3);margin-top:12px}
  .utama:active{transform:translateY(1px)}
  .kecil{background:#fff;border:1.5px solid #e2e8f0;color:#334155;padding:10px 13px;font-size:13px}
  .kecil:active{background:#f1f5f9}
  .kode{display:none;margin-top:14px;padding:18px;border-radius:16px;text-align:center;
    background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:1.5px dashed #34d399}
  .kode b{display:block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:33px;
    letter-spacing:5px;color:#065f46;margin:6px 0 4px;user-select:all}
  .kode small{font-size:11.5px;color:#475569}
  .salin{margin-top:10px;background:#065f46;color:#fff;font-size:12.5px;padding:9px 14px}
  .status{display:none;margin-top:12px;padding:12px 14px;border-radius:12px;font-size:13.5px;
    line-height:1.55;background:#f1f5f9;border:1px solid #e2e8f0;color:#334155}
  .status.ok{background:#ecfdf5;border-color:#a7f3d0;color:#065f46;font-weight:600}
  .status.err{background:#fef2f2;border-color:#fecaca;color:#991b1b}
  .status.tunggu{background:#fffbeb;border-color:#fde68a;color:#92400e}
  ol{padding-left:18px;font-size:13px;line-height:1.85;color:#334155}
  ol b{color:#0f172a}
  .kaki{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}
  a.tautan{font-size:12.5px;color:#0369a1;text-decoration:none;font-weight:600}
  .catatan{font-size:11.5px;color:#64748b;text-align:center;margin:14px 0 6px;line-height:1.6}
  .peringatan{background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:12.5px;
    border-radius:12px;padding:11px 13px;margin-bottom:12px;line-height:1.55}
</style></head>
<body><div class="wrap">
  <header>
    <div class="logo">🔗</div>
    <div>
      <h1>Tautkan WhatsApp</h1>
      <p>${esc(nama)} · hubungkan nomor bot dalam 3 langkah</p>
    </div>
  </header>

  <div id="wr" class="peringatan" style="display:none">
    Halaman ini belum punya token (<code>PAIR_TOKEN</code>). Tanpa token, kode pairing
    tidak akan bisa dibuat dari sini — buka lewat dashboard yang sudah pakai password,
    atau isi <code>PAIR_TOKEN</code> di hosting.
  </div>

  <div class="card">
    <h2><span class="num">1</span> Nomor WhatsApp bot</h2>
    <label for="nomor">Nomor yang mau dijadikan bot (format 62…, tanpa + atau spasi)</label>
    <div class="row">
      <input id="nomor" inputmode="numeric" autocomplete="off" placeholder="6281234567890" value="${esc(nomor)}">
    </div>
    <div class="hint">Nomor ini yang nanti menampilkan kode di HP: <b>WhatsApp → Setelan → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon</b>.</div>
    <div id="tokenBox" style="display:${adaToken ? 'none' : 'block'};margin-top:12px">
      <label for="token">Token panel (dari <code>PAIR_TOKEN</code> / <code>STATUS_TOKEN</code>)</label>
      <input id="token" type="password" autocomplete="off" placeholder="tempel token di sini">
    </div>
    <button class="utama" id="btnPair" onclick="buatKode()">⚡ Buat Kode Pairing</button>
    <div class="status" id="status"></div>
    <div class="kode" id="kodeBox">
      <small>Kode pairing Anda</small>
      <b id="kode">----</b>
      <small>Berlaku ±2 menit · masukkan di HP sekarang</small>
      <div><button class="salin" onclick="salin()">📋 Salin kode</button></div>
    </div>
  </div>

  <div class="card">
    <h2><span class="num">2</span> Masukkan di HP</h2>
    <ol>
      <li>Buka <b>WhatsApp</b> di HP yang memakai nomor tadi.</li>
      <li>Ketuk <b>⋮ → Perangkat tertaut</b>.</li>
      <li>Pilih <b>Tautkan perangkat</b>, lalu <b>Tautkan dengan nomor telepon</b>.</li>
      <li>Ketik kode di atas — <b>8 karakter, termasuk tanda minus</b>.</li>
    </ol>
  </div>

  <div class="card">
    <h2><span class="num">3</span> Tunggu sampai tertaut</h2>
    <div class="status" id="status2">Halaman ini memantau status setiap 3 detik. Kalau berhasil, tulisan berubah jadi hijau — tidak perlu refresh.</div>
    <div class="kaki">
      <button class="kecil" onclick="cekStatus(true)">🔄 Cek status</button>
      <button class="kecil" onclick="resetSesi()">🗑️ Reset sesi</button>
      <a class="tautan" id="keDash" href="/">Buka dashboard →</a>
    </div>
    <div class="hint">Kode tidak muncul atau gagal terus? Klik <b>Reset sesi</b> lalu buat kode baru. Pastikan server punya internet keluar (port 443) dan jam server benar.</div>
  </div>

  <p class="catatan">Kode pairing = kunci akun WhatsApp. Jangan kirim tangkapan layar ke orang lain.<br>Token disimpan di peramban ini saja, tidak pernah ditulis ke berkas.</p>
</div>
<script>
let token = new URLSearchParams(location.search).get('token') || localStorage.getItem('pair_token') || '';
let pantau = null, sudah = false;
const $ = id => document.getElementById(id);

function simpanToken(t){ token = t || ''; if (token) localStorage.setItem('pair_token', token); }
function tulis(el, html, kelas){ el.className = 'status' + (kelas ? ' ' + kelas : ''); el.style.display = 'block'; el.innerHTML = html; }
function pesan(html, kelas){ tulis($('status'), html, kelas); tulis($('status2'), html, kelas); }

/* kalau URL membawa ?token=, simpan sekali lalu rapikan address bar
   supaya token tidak tertinggal di riwayat/tangkapan layar */
(function(){
  const dariUrl = new URLSearchParams(location.search).get('token');
  if (dariUrl) {
    simpanToken(dariUrl);
    try { history.replaceState(null, '', location.pathname); } catch(e){}
  }
  if (token) { $('tokenBox').style.display = 'none'; } else { $('wr').style.display = 'block'; }
})();

async function buatKode(){
  const nomor = $('nomor').value.replace(/[^0-9]/g, '');
  if (nomor.length < 8) return pesan('⚠️ Nomor belum benar — tulis dengan kode negara, contoh 6281234567890', 'err');
  const tok = ($('token').value || token || '').trim();
  if (!tok) return pesan('⚠️ Isi token panel dulu (lihat PAIR_TOKEN di hosting).', 'err');
  simpanToken(tok);
  $('btnPair').disabled = true;
  $('kodeBox').style.display = 'none';
  pesan('⏳ Membuat kode… jangan tutup halaman ini (5–15 detik).', 'tunggu');
  try {
    const r = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pair-token': tok },
      body: JSON.stringify({ number: nomor })
    });
    const d = await r.json();
    if (r.status === 401) { pesan('🔒 Token ditolak. Periksa PAIR_TOKEN di hosting.', 'err'); }
    else if (d.code) {
      $('kode').textContent = d.code;
      $('kodeBox').style.display = 'block';
      pesan('✅ Kode siap! Buka WhatsApp di HP → Perangkat tertaut → Tautkan dengan nomor telepon.', d.linked ? 'ok' : 'tunggu');
      mulaiPantau();
    } else {
      pesan('⚠️ ' + (d.message || 'Kode tidak muncul. Coba lagi sekali; kalau tetap gagal, klik Reset sesi.'), 'err');
    }
  } catch (e) {
    pesan('⚠️ Gagal menghubungi server: ' + e.message, 'err');
  } finally { $('btnPair').disabled = false; }
}

function salin(){
  const kode = $('kode').textContent;
  navigator.clipboard?.writeText(kode).then(() => pesan('📋 Kode ' + kode + ' disalin.', 'ok'), () => {});
}

async function cekStatus(manual){
  const tok = token || $('token').value || '';
  if (!tok) return;
  try {
    const r = await fetch('/api/pair/status', { headers: { 'x-pair-token': tok } });
    if (r.status === 401) return;
    const st = await r.json();
    if (st.linked || st.phase === 'tertautan') {
      $('kodeBox').style.display = 'none';
      pesan('🎉 <b>BERHASIL DITAUTKAN!</b> Bot aktif. Halaman ini boleh ditutup.', 'ok');
      if (pantau) { clearInterval(pantau); pantau = null; }
      return;
    }
    if (st.code) { $('kode').textContent = st.code; $('kodeBox').style.display = 'block'; }
    if (st.phase === 'gagal' || st.phase === 'proses-berhenti') {
      $('kodeBox').style.display = 'none';
      pesan('⚠️ Proses pairing berhenti. Klik <b>Reset sesi</b> lalu buat kode baru.', 'err');
      if (pantau) { clearInterval(pantau); pantau = null; }
      return;
    }
    if (st.code) pesan('⏳ Menunggu kode dimasukkan di HP… (kode berlaku ±2 menit)', 'tunggu');
    else if (manual) pesan('ℹ️ Belum ada kode aktif. Isi nomor lalu klik <b>Buat Kode Pairing</b>.', '');
  } catch (e) {}
}
function mulaiPantau(){
  if (pantau) clearInterval(pantau);
  pantau = setInterval(() => cekStatus(false), 3000);
}

async function resetSesi(){
  if (!confirm('Hapus sesi login lama? Bot harus ditautkan ulang dari awal.')) return;
  const tok = token || $('token').value || '';
  try {
    const r = await fetch('/api/reset-session', { method: 'POST', headers: { 'x-pair-token': tok } });
    if (r.status === 401) return pesan('🔒 Token ditolak.', 'err');
    if (pantau) { clearInterval(pantau); pantau = null; }
    $('kode').textContent = '----';
    $('kodeBox').style.display = 'none';
    pesan('🗑️ Sesi dihapus. Masukkan nomor lalu klik <b>Buat Kode Pairing</b>.', 'tunggu');
  } catch (e) { pesan('⚠️ Gagal reset: ' + e.message, 'err'); }
}

if (token) cekStatus(false);
</script>
</body></html>`;
}

/* ------------------------------- handler -------------------------------- */
/**
 * buatPanelPairing({ token, nomorAwal, nama })
 *   → (req, res, url) => boolean  (true = sudah ditangani)
 * Hanya menangani GET /pair. API pairing tetap ditangani web/server.js,
 * tetapi memakai tokenSah() di bawah untuk penjagaannya.
 */
function buatPanelPairing({ nomorAwal = () => '', nama = 'EYANVERS', env = process.env } = {}) {
  const token = tokenPairing(env);
  return function tangani(req, res, u) {
    if (req.method !== 'GET') return false;
    if (u.pathname !== '/pair' && u.pathname !== '/pair/' && u.pathname !== '/tautkan') return false;
    let nomor = '';
    try { nomor = String(nomorAwal() || ''); } catch (_) {}
    const isi = htmlPairing({ nomor, adaToken: !!token, nama });
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(isi);
    return true;
  };
}

module.exports = { buatPanelPairing, htmlPairing, tokenSah, tokenPairing };
