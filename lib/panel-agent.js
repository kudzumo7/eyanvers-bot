'use strict';
/* ============================================================================
 * PANEL AGENT — halaman web untuk mengelola "kerja sama antar-AI"
 *
 * Dipasang di dua tempat supaya selalu bisa dibuka:
 *   • web/server.js   (dashboard, saat `npm run hosting` — Railway/Heroku)
 *   • lib/statuspage.js (panel pairing, saat `node index.js` di VPS/Termux)
 *
 * Halaman: GET /agent
 * API   : GET  /api/agent/status          → model aktif, kunci ada/tidak, hasil terakhir
 *         POST /api/agent/uji             → uji SATU penyedia dengan permintaan sungguhan
 *         GET  /api/agent/memori?chat=…   → isi memori percakapan
 *         POST /api/agent/memori/hapus    → hapus memori satu chat
 *         POST /api/agent/memori/kosongkan→ hapus semua memori
 *
 * Pengamanan: kalau STATUS_TOKEN diisi, semua API wajib menyertakan token
 * (header x-status-token atau ?token=). Halaman tetap terbuka supaya kotak
 * token bisa diisi, tapi tanpa token API menjawab 401.
 * ========================================================================== */

const HTML = `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Panel Agent</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--line:#e3e6ef;--teks:#1b2030;--redup:#5d6580;--hijau:#0f8a4d;--merah:#c02b2b;--biru:#1f5fd0}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--teks);font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:24px 18px 60px}
h1{font-size:22px;margin:0 0 4px}
p.sub{margin:0 0 22px;color:var(--redup);font-size:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:16px}
h2{font-size:16px;margin:0 0 12px;display:flex;align-items:center;gap:8px}
.badge{font-size:12px;padding:3px 9px;border-radius:99px;background:#eef1f8;color:var(--redup);font-weight:600}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line)}
th{color:var(--redup);font-weight:600;font-size:13px}
tr:last-child td{border-bottom:0}
.ok{color:var(--hijau);font-weight:600}.no{color:var(--merah);font-weight:600}.wait{color:var(--redup)}
button{font:inherit;font-weight:600;padding:8px 14px;border-radius:10px;border:1px solid var(--line);background:#fff;color:var(--biru);cursor:pointer}
button:hover{background:#f0f4ff}
button.utama{background:var(--biru);color:#fff;border-color:var(--biru)}
button.utama:hover{filter:brightness(1.08)}
input{font:inherit;padding:9px 11px;border-radius:10px;border:1px solid var(--line);width:100%;max-width:320px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
pre{background:#f3f5fa;border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:13px;max-height:260px}
small{color:var(--redup)}
#token{display:none;margin-bottom:16px}
</style></head><body><div class="wrap">
<h1>Panel Agent</h1>
<p style="margin:6px 0 14px"><a href="/avatar" style="font-weight:700;color:#1f5fd0;text-decoration:none">🎭 Lihat avatar agen (VTuber) →</a></p>
<p class="sub">Model mana yang aktif, hasil terakhir, dan memori percakapan. Halaman ini membaca bot yang sedang berjalan.</p>

<div class="card" id="token">
  <h2>Perlu token <span class="badge">STATUS_TOKEN</span></h2>
  <div class="row"><input id="tok" placeholder="tempel STATUS_TOKEN"><button class="utama" id="tokgo">Buka</button></div>
</div>

<div class="card">
  <h2>Keadaan agent <span class="badge" id="keadaan">memuat…</span></h2>
  <div id="ringkas"><small>memuat…</small></div>
</div>

<div class="card">
  <h2>Coba agen di sini <span class="badge">tanpa WhatsApp</span></h2>
  <p><small>Tulis pertanyaan seperti ke bot. Panel menjalankan agen SUNGGUHAN (memakai kuota AI Anda) dan menampilkan alat apa saja yang dipakai.</small></p>
  <div class="row" style="margin:10px 0">
    <input id="cobapesan" placeholder="mis. jam berapa sekarang? atau cari berita emas hari ini">
    <button class="utama" id="cobago" style="width:auto">Jalankan</button>
  </div>
  <div class="status" id="cobastatus" style="display:none"></div>
  <div id="cobahasil"></div>
</div>

<div class="card">
  <h2>Model yang bekerja sama</h2>
  <table><thead><tr><th>Penyedia</th><th>Kunci</th><th>Hasil terakhir</th><th>Waktu</th><th>Uji</th></tr></thead>
  <tbody id="tabel"><tr><td colspan="5"><small>memuat…</small></td></tr></tbody></table>
  <p><small>Tombol <b>Uji</b> mengirim satu permintaan SUNGGUHAN ke penyedia itu — memakai kuota gratis Anda.</small></p>
</div>

<div class="card">
  <h2>Pemakaian kuota hari ini <span class="badge" id="pakaitotal">…</span></h2>
  <div id="pakai"><small>memuat…</small></div>
  <p><small>Angka dihitung dari panggilan agen yang sebenarnya (bukan perkiraan). Klik <b>Nolkan</b> untuk memulai hitungan baru.</small></p>
  <button id="pakainol" style="margin-top:6px">Nolkan hitungan</button>
</div>

<div class="card">
  <h2>Agen bekerja: alat yang dipakai <span class="badge" id="jmlalat">…</span></h2>
  <div id="daftaralat"><small>memuat…</small></div>
  <h2 style="margin-top:18px">Jejak aksi terakhir <span class="badge">audit</span></h2>
  <table><thead><tr><th>Waktu</th><th>Alat</th><th>Argumen</th><th>Hasil</th><th>Durasi</th></tr></thead>
  <tbody id="tabelog"><tr><td colspan="5"><small>memuat…</small></td></tr></tbody></table>
  <p><small>Setiap pemanggilan alat dicatat ke berkas log — inilah bukti apa yang agen benar-benar lakukan.</small></p>
</div>

<div class="card">
  <h2>Memori jangka panjang <span class="badge" id="jmlfakta">…</span></h2>
  <div id="faktabox"><small>memuat…</small></div>
  <div class="row" style="margin-top:10px">
    <input id="faktacari" placeholder="hapus fakta yang memuat teks ini">
    <button id="faktahapus">Hapus</button>
  </div>
</div>

<div class="card">
  <h2>Tugas terjadwal <span class="badge" id="jmljadwal">…</span></h2>
  <div id="jadwalbox"><small>memuat…</small></div>
</div>

<div class="card">
  <h2>Memori percakapan</h2>
  <div class="row" style="margin-bottom:12px">
    <input id="chat" placeholder="nomor/JID, mis. 6281234@s.whatsapp.net">
    <button id="lihat">Lihat</button>
    <button id="hapus">Hapus chat ini</button>
    <button id="kosong">Kosongkan semua</button>
  </div>
  <pre id="memori">(belum dipilih)</pre>
</div>
</div>
<script>
const $=id=>document.getElementById(id);
let TOKEN=localStorage.getItem('agentToken')||'';
const H=()=>TOKEN?{'x-status-token':TOKEN}:{};
function perluToken(){$('token').style.display='block';}
async function api(jalur,opsi={}){
  const r=await fetch(jalur,{...opsi,headers:{...H(),...(opsi.headers||{})}});
  if(r.status===401){perluToken();throw new Error('perlu token')}
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
const waktu=(t)=>{if(!t)return '-';const s=Math.round((Date.now()-t)/1000);return s<60?s+' dtk lalu':s<3600?Math.round(s/60)+' mnt lalu':Math.round(s/3600)+' jam lalu';};
async function muat(){
  try{
    const s=await api('/api/agent/status');
    $('keadaan').textContent=s.agent.aktif?'AKTIF':'MATI';
    $('ringkas').innerHTML=
      '<div class="row" style="gap:26px">'+
      '<div><small>Mode</small><br><b>'+(s.agent.aktif?'agent (tanpa prefix)':'prefix saja')+'</b></div>'+
      '<div><small>Grup</small><br><b>'+(s.agent.grup?'ikut aktif':'tetap prefix')+'</b></div>'+
      '<div><small>Batas waktu</small><br><b>'+(s.agent.batasMs/1000)+' dtk</b></div>'+
      '<div><small>Model per permintaan</small><br><b>'+Math.min(s.agent.maksModel,s.agent.modelSiap)+' dari '+s.agent.modelSiap+' siap</b><br><small>'+s.agent.modelTotal+' terdaftar · atur AGENT_MAKS_MODEL</small></div>'+
      '<div><small>Memori</small><br><b>'+s.ingatan.giliran+' giliran / '+s.ingatan.chats+' chat</b></div>'+
      '</div>';
    $('tabel').innerHTML=s.penyedia.map(p=>{
      const t=p.terakhir;
      const hasil=t?(t.ok?'<span class="ok">berhasil</span>':'<span class="no">gagal</span>'):'<span class="wait">belum dipakai</span>';
      const ket=t?(t.ok?(t.ms+' ms'):String(t.alasan||'').slice(0,44)):'—';
      return '<tr><td><b>'+p.nama+'</b> '+(p.prioritas?'<span class="badge">utama</span>':'')+
        '<br><small>'+ket+'</small></td>'+
        '<td>'+(p.kunci?('<span class="ok">ada</span>'):'<span class="no">tidak ada</span>')+'</td>'+
        '<td>'+hasil+'</td><td>'+waktu(t&&t.waktu)+'</td>'+
        '<td><button data-uji="'+p.nama+'">Uji</button></td></tr>';
    }).join('');
    document.querySelectorAll('[data-uji]').forEach(b=>b.onclick=async()=>{
      b.disabled=true;b.textContent='menguji…';
      try{const r=await api('/api/agent/uji',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({penyedia:b.dataset.uji})});
        b.textContent=r.ok?'berhasil':'gagal';b.style.color=r.ok?'#0f8a4d':'#c02b2b';
        if(!r.ok)alert('Gagal: '+(r.alasan||'tidak diketahui'));
      }catch(e){b.textContent='error'}
      setTimeout(()=>{b.disabled=false;b.textContent='Uji';b.style.color='';muat();},2500);
    });
  }catch(e){ $('ringkas').innerHTML='<small>'+e.message+'</small>'; }
}
$('lihat').onclick=async()=>{
  const chat=$('chat').value.trim(); if(!chat)return;
  try{const m=await api('/api/agent/memori?chat='+encodeURIComponent(chat));
    muatAgen();
    muatPakai();
    $('memori').textContent=m.giliran.length?m.giliran.map(g=>'👤 '+g.tanya+'\\n🤖 '+g.jawab).join('\\n\\n'):'(kosong)';
  }catch(e){$('memori').textContent=e.message}
};
$('hapus').onclick=async()=>{
  const chat=$('chat').value.trim(); if(!chat)return;
  await api('/api/agent/memori/hapus',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat})});
  $('memori').textContent='(dihapus)';muat();
};
$('kosong').onclick=async()=>{
  if(!confirm('Hapus SEMUA memori percakapan?'))return;
  await api('/api/agent/memori/kosongkan',{method:'POST'});
  $('memori').textContent='(semua dihapus)';muat();
};
$('tokgo').onclick=()=>{TOKEN=$('tok').value.trim();localStorage.setItem('agentToken',TOKEN);$('token').style.display='none';muat();};
muat();setInterval(muat,5000);
</script></body></html>`;

const json = (res, data, kode = 200) => {
  res.writeHead(kode, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
};

const bacaBody = (req) => new Promise((selesai) => {
  let data = '';
  req.on('data', (c) => { data += c; if (data.length > 100000) req.destroy(); });
  req.on('end', () => { try { selesai(JSON.parse(data || '{}')); } catch (_) { selesai({}); } });
  req.on('error', () => selesai({}));
});

/**
 * @param {{cfg:object, aiLib:object, kolektif:object, ingatan:object, token?:string}} deps
 * @returns {(req,res,url:URL)=>Promise<boolean>} true kalau permintaan sudah ditangani
 */
function buatPanelAgent({ cfg, aiLib, kolektif, ingatan, token }) {
  const KUNCI = token != null ? String(token) : (process.env.STATUS_TOKEN || '');

  const status = () => {
    const penyedia = (aiLib && aiLib.penyedia) || {};
    const tercatat = kolektif.statusTerakhir ? kolektif.statusTerakhir() : {};
    const urutan = kolektif.URUTAN || [];
    const siap = kolektif.daftarTersedia ? kolektif.daftarTersedia(penyedia) : Object.keys(penyedia);
    return {
      agent: {
        aktif: !!(cfg.agent && cfg.agent.aktif),
        grup: !!(cfg.agent && cfg.agent.grup),
        batasMs: (cfg.agent && cfg.agent.batasMs) || 25000,
        maksModel: (cfg.agent && cfg.agent.maksModel) || 4,
        modelSiap: siap.length,
        modelTotal: Object.keys(penyedia).length,
      },
      ingatan: ingatan && ingatan.ringkas ? ingatan.ringkas() : { chats: 0, giliran: 0 },
      /* keadaan bot yang sebenarnya (ditulis index.js): dipakai halaman avatar
         untuk menampilkan status hidup, dan untuk memeriksa dari luar. */
      bot: (() => {
        try {
          const durable = require('./durable');
          return JSON.parse(require('fs').readFileSync(durable.berkasData('status-bot.json'), 'utf8'));
        } catch (_) { return null; }
      })(),
      penyedia: Object.keys(penyedia).map((nama) => ({
        nama,
        kunci: siap.includes(nama),
        prioritas: urutan.indexOf(nama) >= 0 && urutan.indexOf(nama) < 4,
        terakhir: tercatat[nama] || null,
      })),
    };
  };

  return async function tangani(req, res, url) {
    const jalur = url.pathname;
    const perluToken = !!KUNCI;
    const boleh = !perluToken || (req.headers['x-status-token'] || url.searchParams.get('token')) === KUNCI;

    if (jalur === '/agent') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(HTML);
      return true;
    }

    if (jalur === '/api/agent/status') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      return json(res, status()), true;
    }

    if (jalur === '/api/agent/uji' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { penyedia: nama } = await bacaBody(req);
      const fn = aiLib && aiLib.penyedia && aiLib.penyedia[nama];
      if (!fn) return json(res, { ok: false, alasan: `penyedia "${nama}" tidak dikenal` }, 400), true;
      const t0 = Date.now();
      try {
        const teks = await fn([{ role: 'user', content: 'Jawab satu kata: siap' }], 32);
        const ms = Date.now() - t0;
        const hasil = { ok: !!(teks && String(teks).trim()), ms, cuplikan: String(teks || '').slice(0, 80) };
        if (kolektif.catat) kolektif.catat(nama, hasil);
        try { require('./agen/pemakaian').buatPemakaian().catat(nama, { ok: hasil.ok, ms, galat: hasil.ok ? '' : 'jawaban kosong' }); } catch (_) {}
        return json(res, hasil), true;
      } catch (e) {
        const alasan = String((e && e.message) || e).slice(0, 200);
        if (kolektif.catat) kolektif.catat(nama, { ok: false, alasan, ms: Date.now() - t0 });
        try { require('./agen/pemakaian').buatPemakaian().catat(nama, { ok: false, ms: Date.now() - t0, galat: alasan }); } catch (_) {}
        return json(res, { ok: false, alasan, ms: Date.now() - t0 }), true;
      }
    }

    if (jalur === '/api/agent/coba' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { pesan } = await bacaBody(req);
      const teks = String(pesan || '').trim();
      if (teks.length < 2) return json(res, { ok: false, alasan: 'pesan kosong' }, 400), true;
      const alatLib = require('./agen/alat');
      const inti = require('./agen/inti');
      const { buatMemoriPanjang } = require('./agen/memori-panjang');
      const { buatJadwal } = require('./agen/jadwal');
      /* Waktu mulai DIPAKAI, bukan jumlah baris log. Dulu jejak dihitung dari
         selisih panjang log — tapi bacaLog(200) dibatasi 200 baris, jadi begitu
         log audit melewati 200 entri selisihnya selalu 0 dan panel menampilkan
         "tidak ada jejak" padahal alatnya benar-benar jalan. */
      const mulaiUji = Date.now();
      const kerja = inti.tangani({
        pesan: teks,
        chat: 'panel-coba',
        pengirim: 'panel',
        aiLib,
        kolektif,
        ingatan: ingatan || null,
        ingatanPanjang: buatMemoriPanjang(),
        jadwal: buatJadwal(),
        kirim: {},                       /* jangan kirim WhatsApp dari panel */
        maksLangkah: Number(process.env.AGEN_MAKS_LANGKAH || 5),
      }).catch((e) => ({ jawaban: 'Gagal: ' + String((e && e.message) || e), langkah: 0, alatDipakai: [] }));
      const batas = new Promise((r) => setTimeout(() => r({ jawaban: 'Lewat batas waktu 100 detik — hentikan dan coba lagi.', langkah: 0, alatDipakai: [] }), 100000));
      const hasil = await Promise.race([kerja, batas]);
      const jejak = alatLib.bacaLog(500).filter((x) => {
        const t = Date.parse(x && x.waktu);
        return Number.isFinite(t) ? t >= mulaiUji : false;
      });
      return json(res, {
        ok: true, jawaban: hasil.jawaban, langkah: hasil.langkah,
        alat: hasil.alatDipakai, jejak,
      }), true;
    }

    if (jalur === '/api/agent/pakai') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { buatPemakaian } = require('./agen/pemakaian');
      return json(res, buatPemakaian().ringkas()), true;
    }

    if (jalur === '/api/agent/pakai/nol' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { buatPemakaian } = require('./agen/pemakaian');
      buatPemakaian().kosongkan();
      return json(res, { ok: true }), true;
    }

    if (jalur === '/api/agent/alat') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const alatLib = require('./agen/alat');
      const alat = Object.entries(alatLib.semuaAlat()).map(([nama, a]) => ({ nama, keterangan: a.keterangan, parameter: Object.keys(a.parameter || {}) }));
      return json(res, { alat, log: alatLib.bacaLog(20) }), true;
    }

    if (jalur === '/api/agent/fakta') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const m = require('./agen/memori-panjang').buatMemoriPanjang();
      return json(res, { jumlah: m.jumlah(), fakta: m.semua().slice(-30) }), true;
    }

    if (jalur === '/api/agent/fakta/hapus' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { teks } = await bacaBody(req);
      const m = require('./agen/memori-panjang').buatMemoriPanjang();
      return json(res, { ok: true, dihapus: m.hapus(String(teks || '')) }), true;
    }

    if (jalur === '/api/agent/jadwal') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const j = require('./agen/jadwal').buatJadwal();
      return json(res, { jadwal: j.semua().filter((t) => !t.terkirim) }), true;
    }

    if (jalur === '/api/agent/memori') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const chat = url.searchParams.get('chat') || '';
      return json(res, { chat, giliran: ingatan ? ingatan.ambil(chat) : [] }), true;
    }

    if (jalur === '/api/agent/memori/hapus' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      const { chat } = await bacaBody(req);
      if (ingatan) ingatan.hapus(chat || '');
      return json(res, { ok: true }), true;
    }

    if (jalur === '/api/agent/memori/kosongkan' && req.method === 'POST') {
      if (!boleh) return json(res, { error: 'perlu token' }, 401), true;
      if (ingatan) ingatan.hapusSemua();
      return json(res, { ok: true }), true;
    }

    return false;
  };
}

module.exports = { buatPanelAgent, HTML };
