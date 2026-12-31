'use strict';
/* ============================================================================
 * tools/cek-jauh.js — mengecek bot yang berjalan di hosting, DARI LUAR.
 *
 *   node tools/cek-jauh.js https://botmu.up.railway.app
 *   node tools/cek-jauh.js https://botmu.up.railway.app --token STATUS_TOKEN
 *   node tools/cek-jauh.js https://botmu.up.railway.app --token X --coba
 *                            (--coba: kirim satu pesan ke agen lewat HTTP,
 *                             membuktikan AI menjawab tanpa lewat WhatsApp)
 *
 * Yang dijawab: apakah prosesnya hidup, apakah WhatsApp sudah tersambung,
 * dan apakah ada model AI yang siap. Tidak mengubah apa pun di server.
 *
 * Endpoint yang dibaca (semuanya disediakan lib/statuspage.js):
 *   GET /health             → proses hidup?
 *   GET /api/status         → connected / nomor / kode pairing / galat
 *   GET /api/agent/status   → modelSiap / penyedia (kalau panel agen aktif)
 *
 * Kalau STATUS_TOKEN dipasang di hosting, semua endpoint butuh token itu
 * (header x-status-token atau ?token=). Tanpa token jawabannya 401.
 * ========================================================================== */
require('dotenv').config();

const arg = process.argv.slice(2);
const nilaiArg = (nama) => { const i = arg.indexOf(nama); return i >= 0 ? arg[i + 1] : null; };
const dasar = (arg.find((a) => /^https?:\/\//.test(a)) || process.env.BOT_URL || '').replace(/\/+$/, '');
const TOKEN = nilaiArg('--token') || process.env.STATUS_TOKEN || '';

if (!dasar) {
  console.error('Pakai: node tools/cek-jauh.js https://botmu.up.railway.app [--token XXX]');
  process.exit(2);
}

const ambil = async (jalur, batasMs = 15000) => {
  const url = dasar + jalur + (TOKEN && !process.env.PAKAI_HEADER ? (jalur.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN) : '');
  const mulai = Date.now();
  try {
    const r = await fetch(url, {
      headers: TOKEN ? { 'x-status-token': TOKEN, accept: 'application/json' } : { accept: 'application/json' },
      signal: AbortSignal.timeout(batasMs),
    });
    const teks = await r.text();
    let data = null;
    try { data = JSON.parse(teks); } catch (_) { data = null; }
    return { status: r.status, data, teks: teks.slice(0, 200), ms: Date.now() - mulai };
  } catch (e) {
    const sebab = (e && e.name === 'TimeoutError') ? 'tidak menjawab dalam ' + (batasMs / 1000) + ' dtk' : String((e && e.message) || e);
    return { status: 0, data: null, teks: '', ms: Date.now() - mulai, galat: sebab };
  }
};

const kirimJson = async (jalur, badan, batasMs = 120000) => {
  const mulai = Date.now();
  try {
    const r = await fetch(dasar + jalur, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(TOKEN ? { 'x-status-token': TOKEN } : {}) },
      body: JSON.stringify(badan),
      signal: AbortSignal.timeout(batasMs),
    });
    const teks = await r.text();
    let data = null;
    try { data = JSON.parse(teks); } catch (_) { data = { mentah: teks.slice(0, 200) }; }
    return { status: r.status, data, ms: Date.now() - mulai };
  } catch (e) {
    const sebab = (e && e.name === 'TimeoutError') ? 'lewat ' + Math.round(batasMs / 1000) + ' dtk' : String((e && e.message) || e);
    return { status: 0, data: null, ms: Date.now() - mulai, galat: sebab };
  }
};

(async () => {
  console.log('='.repeat(66));
  console.log(' CEK JAUH — ' + dasar);
  console.log('='.repeat(66) + '\n');

  const sehat = await ambil('/health');
  if (!sehat.status) {
    console.log('1) PROSES        : TIDAK MENJAWAB (' + sehat.galat + ')');
    console.log('\n   Artinya proses bot tidak hidup atau sedang tidur. Di hosting gratis');
    console.log('   (Railway Free/Render Free) service memang diistirahatkan saat tidak ada');
    console.log('   trafik. Buka dashboard hosting → lihat log terakhir:');
    console.log('     - "Setup Dashboard" / "Terhubung"  → proses pernah hidup, sekarang mati/tidur');
    console.log('     - galat "EADDRINUSE"               → PORT bentrok, pakai PORT dari hosting');
    console.log('     - kosong sama sekali               → perintah start salah (harus: npm start)');
    process.exit(1);
  }
  console.log('1) PROSES        : hidup (' + sehat.ms + ' ms' + (sehat.data && sehat.data.ok === false ? ', tapi /health melaporkan gagal' : '') + ')');

  if (sehat.status === 401) {
    console.log('\n   ⛔ Endpoint butuh STATUS_TOKEN. Ulangi dengan --token <STATUS_TOKEN>');
    console.log('      (ini tanda bagus: panelmu tidak terbuka untuk umum).');
    process.exit(1);
  }

  const status = await ambil('/api/status');
  if (status.status === 401) {
    console.log('2) WHATSAPP      : tidak bisa dibaca — STATUS_TOKEN salah/kosong (401)');
    console.log('\n   Proses hidup, tapi kamu perlu token untuk melihat keadaan WhatsApp.');
  } else if (status.status !== 200 || !status.data) {
    console.log('2) WHATSAPP      : endpoint /api/status tidak ada (status ' + status.status + ')');
    console.log('   Kemungkinan yang jalan bukan index.js (bot), melainkan web/server.js saja.');
    console.log('   Di hosting, perintah start harus: npm start');
  } else {
    const s = status.data;
    console.log('2) WHATSAPP      : ' + (s.connected ? 'TERHUBUNG' : 'BELUM TERHUBUNG') +
      (s.number ? ' · nomor +' + s.number : ''));
    if (!s.connected) {
      console.log('   kode pairing  : ' + (s.code || (s.busy ? '(sedang dibuat)' : '(belum diminta)')));
      if (s.error) console.log('   galat         : ' + s.error);
      console.log('\n   → Buka ' + dasar + '/pair , tekan "Minta kode", lalu di WhatsApp nomor bot:');
      console.log('     Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon.');
    }
    if (s.magick === false) console.log('   catatan       : ImageMagick tidak terpasang (stiker teks mati, bot tetap jalan).');
  }

  const agen = await ambil('/api/agent/status');
  if (agen.status === 200 && agen.data && agen.data.agent) {
    const a = agen.data.agent;
    const peny = Array.isArray(agen.data.penyedia) ? agen.data.penyedia : [];
    const siap = peny.filter((p) => p.kunci || p.siap);
    console.log('3) AI            : ' + (a.modelSiap != null ? a.modelSiap + '/' + a.modelTotal + ' model siap' : 'tidak dilaporkan') +
      (siap.length ? ' · ' + siap.slice(0, 5).map((p) => p.nama).join(', ') : ''));
    if (a.aktif === false) console.log('   ⛔ AGENT_MODE=0 — agen dimatikan, bot kembali ke mode perintah biasa.');
    if (a.modelSiap === 0) console.log('   ⛔ tidak ada model yang siap: kunci API belum masuk ke .env hosting.');
  } else {
    console.log('3) AI            : tidak terbaca (status ' + agen.status + ')');
  }

  /* uji agen lewat HTTP (opsional): membuktikan AI menjawab tanpa WhatsApp */
  let agenMenjawab = null;
  if (arg.includes('--coba')) {
    console.log('4) UJI AGEN (HTTP)  : mengirim "halo" ke /api/agent/coba…');
    const coba = await kirimJson('/api/agent/coba', { pesan: 'halo, ini uji dari cek-jauh' });
    if (coba.status === 200 && coba.data && coba.data.jawaban) {
      agenMenjawab = true;
      console.log('   jawaban          : ' + String(coba.data.jawaban).replace(/\n+/g, ' ').slice(0, 140));
      console.log('   waktu            : ' + (coba.ms / 1000).toFixed(1) + ' dtk · langkah ' + (coba.data.langkah || 0) +
        ' · alat ' + ((coba.data.alat || []).join(', ') || '-'));
    } else if (coba.status === 404) {
      agenMenjawab = false;
      console.log('   ⛔ endpoint /api/agent/coba TIDAK ADA (404).');
      console.log('      Artinya server ini menjalankan kode LAMA (belum ada panel agen).');
      console.log('      Pasang versi terbaru dari repo, lalu redeploy.');
    } else if (coba.status === 401) {
      console.log('   ⛔ 401 — STATUS_TOKEN salah/kosong.');
    } else {
      console.log('   ⛔ tidak menjawab: status ' + coba.status + (coba.galat ? ' · ' + coba.galat : ''));
    }
  }

  /* kesimpulan */
  console.log('\n' + '='.repeat(66));
  const sambung = !!(status.data && status.data.connected);
  const aiSiap = !!(agen.data && agen.data.agent && agen.data.agent.modelSiap > 0);
  if (agenMenjawab === true) {
    console.log(' ✓ AGEN MENJAWAB lewat HTTP — rangkaian AI + alat di servermu sehat.');
    console.log('   Kalau WhatsApp masih diam, sebabnya di koneksi/sesi, bukan di agen:');
    console.log('     • ' + (sambung ? 'tersambung, tapi pesan tidak sampai (cek log: baris "[AGEN] chat=…")' : 'WhatsApp belum tersambung — selesaikan pairing di ' + dasar + '/pair'));
    console.log('     • .mati pernah dikirim (kirim .hidup dari nomor owner)');
    console.log('     • nomor/chat diblokir, atau pesan dikirim di grup (AGENT_GRUP=1)');
  } else if (sambung && aiSiap) {
    console.log(' ✓ Proses hidup, WhatsApp tersambung, AI siap.');
    console.log('   Kalau masih diam untuk nomor tertentu, sebabnya bukan koneksi/AI:');
    console.log('     • .mati pernah dikirim → settings.botMati (kirim .hidup dari nomor owner)');
    console.log('     • nomor/chatan masuk daftar blokir');
    console.log('     • pesan dikirim di GRUP (agen hanya japri kecuali AGENT_GRUP=1)');
  } else if (sambung && !aiSiap) {
    console.log(' ⛔ WhatsApp tersambung, tapi tidak ada model AI yang siap → chat biasa tidak dijawab.');
    console.log('   Isi kunci di .env hosting (GROQ_API_KEY paling murah/cepat), lalu redeploy.');
  } else if (!sambung) {
    console.log(' ⛔ WhatsApp BELUM tersambung → semua pesan diam, apa pun isinya.');
    console.log('   Selesaikan pairing di ' + dasar + '/pair , lalu kirim .ping ke nomor bot.');
  } else {
    console.log(' ⚠️  Keadaan tidak lengkap — lihat baris di atas.');
  }
  console.log('='.repeat(66));
  process.exit(0);
})();
