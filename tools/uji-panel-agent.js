'use strict';
/* ============================================================================
 * UJI PANEL AGENT + MEMORI
 *
 *   node tools/uji-panel-agent.js
 *
 * Server HTTP sungguhan, permintaan sungguhan — hanya penyedia AI-nya tiruan
 * supaya tidak memakai kuota dan bisa dipancing gagal.
 *
 *  1. GET /agent → halaman memuat judul & tabel model
 *  2. /api/agent/status → daftar penyedia, kunci ada/tidak, hasil terakhir
 *  3. POST /api/agent/uji → benar-benar MEMANGGIL penyedia, waktu diukur,
 *     kegagalan dilaporkan apa adanya (bukan selalu "ok")
 *  4. memori: tambah / lihat / hapus satu chat / kosongkan
 *  5. STATUS_TOKEN: tanpa token 401, token benar 200, dan TIDAK ada panggilan
 *     ke penyedia saat token salah
 *  6. agent memakai memori: giliran sebelumnya ikut dikirim ke model
 * ========================================================================== */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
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

const { buatPanelAgent } = require(path.join(AKAR, 'lib', 'panel-agent'));
const { buatIngatan } = require(path.join(AKAR, 'lib', 'ingatan'));
const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
const agent = require(path.join(AKAR, 'lib', 'agent'));

const cfg = { agent: { aktif: true, grup: false, batasMs: 5000 }, prefix: ['.'], paths: { db: '/tmp/x/db.json' } };

function jalankanPanel(deps) {
  const port = 19500 + Math.floor(Math.random() * 400);
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    panel(req, res, u).then((ditangani) => {
      if (!ditangani) { res.writeHead(404); res.end('tidak ada'); }
    }).catch(() => { res.writeHead(500); res.end('err'); });
  });
  const panel = buatPanelAgent(deps);
  return new Promise((selesai) => {
    server.listen(port, '127.0.0.1', () => {
      selesai({
        port,
        tutup: () => new Promise((r) => server.close(r)),
        ambil: (jalur, opsi = {}) => new Promise((resolve, reject) => {
          const req = http.request({
            host: '127.0.0.1', port, path: jalur, method: opsi.method || 'GET',
            headers: opsi.headers || {},
          }, (res) => {
            let d = '';
            res.on('data', (c) => { d += c; });
            res.on('end', () => resolve({ status: res.statusCode, isi: d }));
          });
          req.on('error', reject);
          if (opsi.body) req.write(JSON.stringify(opsi.body));
          req.end();
        }),
      });
    });
  });
}

console.log('='.repeat(70));
console.log(' UJI PANEL AGENT + MEMORI');
console.log('='.repeat(70));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-panel-'));
  const berkasIngatan = path.join(dir, 'ingatan.json');
  const ingatan = buatIngatan({ berkas: berkasIngatan });
  let panggilan = 0;
  let perilaku = 'sukses';
  const aiLib = {
    penyedia: {
      groq: async () => {
        panggilan += 1;
        if (perilaku === 'gagal') throw new Error('kuota habis (429)');
        if (perilaku === 'kosong') return '';
        return 'siap';
      },
      pollinations: async (messages) => {
        panggilan += 1;
        /* dipakai uji "coba agen": balas JSON protokol alat, lalu jawaban akhir */
        const isi = messages.map((m) => String(m.content || '')).join('\n');
        if (isi.includes('[HASIL ALAT waktu_sekarang]')) {
          return JSON.stringify({ pikir: 'sudah dapat jam', jawaban: 'Jam dari alat: ' + (isi.match(/"lokal":"([^"]+)"/) || [, '?'])[1] });
        }
        return JSON.stringify({ pikir: 'perlu jam', alat: 'waktu_sekarang', argumen: {} });
      },
    },
  };
  kolektif.kosongkanCatatan();
  const panel = await jalankanPanel({ cfg, aiLib, kolektif, ingatan });

  await cek('GET /agent → halaman panel tampil', async () => {
    const r = await panel.ambil('/agent');
    assert.equal(r.status, 200);
    assert.match(r.isi, /Panel Agent/);
    assert.match(r.isi, /Model yang bekerja sama/);
    assert.match(r.isi, /Memori percakapan/);
  });

  await cek('/api/agent/status → daftar penyedia + keadaan agent', async () => {
    const r = await panel.ambil('/api/agent/status');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.isi);
    assert.equal(j.agent.aktif, true);
    assert.deepEqual(j.penyedia.map((p) => p.nama).sort(), ['groq', 'pollinations']);
    assert.ok(j.penyedia.every((p) => typeof p.kunci === 'boolean'));
    assert.equal(j.ingatan.giliran, 0);
    assert.ok(j.agent.maksModel >= 1, 'maksModel tidak dilaporkan');
    assert.equal(j.agent.modelTotal, j.penyedia.length);
  });

  await cek('POST /api/agent/uji → benar-benar memanggil penyedia', async () => {
    const r = await panel.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'groq' } });
    const j = JSON.parse(r.isi);
    assert.equal(panggilan, 1, 'penyedia tidak dipanggil');
    assert.equal(j.ok, true);
    assert.ok(j.ms >= 0);
    assert.equal(j.cuplikan, 'siap');
  });

  await cek('uji gagal → dilaporkan gagal (bukan selalu "ok")', async () => {
    perilaku = 'gagal';
    const r = await panel.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'groq' } });
    const j = JSON.parse(r.isi);
    assert.equal(j.ok, false);
    assert.match(j.alasan, /429|kuota/);
    perilaku = 'sukses';
  });

  await cek('uji jawaban kosong → dianggap gagal', async () => {
    perilaku = 'kosong';
    const r = await panel.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'groq' } });
    assert.equal(JSON.parse(r.isi).ok, false);
    perilaku = 'sukses';
  });

  await cek('uji penyedia tak dikenal → 400, bukan crash', async () => {
    const r = await panel.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'entah' } });
    assert.equal(r.status, 400);
  });

  await cek('hasil uji tercatat di status (hasil terakhir)', async () => {
    /* uji sukses dulu — percobaan sebelumnya sengaja dibuat gagal */
    await panel.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'groq' } });
    const r = await panel.ambil('/api/agent/status');
    const j = JSON.parse(r.isi);
    const groq = j.penyedia.find((p) => p.nama === 'groq');
    assert.ok(groq.terakhir, 'hasil terakhir tidak tercatat');
    assert.equal(groq.terakhir.ok, true);
  });

  await cek('memori: tambah → lihat → hapus satu chat → kosongkan', async () => {
    ingatan.tambah('628111@s.whatsapp.net', 'halo', 'hai juga');
    ingatan.tambah('628222@s.whatsapp.net', 'pagi', 'pagi');
    let r = await panel.ambil('/api/agent/memori?chat=' + encodeURIComponent('628111@s.whatsapp.net'));
    let j = JSON.parse(r.isi);
    assert.equal(j.giliran.length, 1);
    assert.equal(j.giliran[0].tanya, 'halo');

    r = await panel.ambil('/api/agent/memori/hapus', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { chat: '628111@s.whatsapp.net' } });
    assert.equal(JSON.parse(r.isi).ok, true);
    r = await panel.ambil('/api/agent/memori?chat=' + encodeURIComponent('628111@s.whatsapp.net'));
    assert.equal(JSON.parse(r.isi).giliran.length, 0);

    r = await panel.ambil('/api/agent/memori/kosongkan', { method: 'POST' });
    assert.equal(JSON.parse(r.isi).ok, true);
    assert.equal(ingatan.ringkas().chats, 0);
  });

  await cek('memori disimpan ke berkas (tahan restart)', () => {
    ingatan.tambah('628333@s.whatsapp.net', 'tanya', 'jawab');
    assert.ok(fs.existsSync(berkasIngatan), 'berkas memori tidak dibuat');
    const ingatan2 = buatIngatan({ berkas: berkasIngatan });
    assert.equal(ingatan2.ambil('628333@s.whatsapp.net').length, 1, 'memori hilang saat dimuat ulang');
  });

  await cek('memori dibatasi (tidak tumbuh tanpa batas)', () => {
    const ing2 = buatIngatan({ berkas: path.join(dir, 'batas.json') });
    for (let i = 0; i < 20; i += 1) ing2.tambah('chat', `t${i}`, `j${i}`);
    const isi = ing2.ambil('chat');
    assert.ok(isi.length <= 6, `masih ${isi.length} giliran`);
    assert.equal(isi[isi.length - 1].tanya, 't19');
  });

  await cek('POST /api/agent/coba → agen SUNGGUHAN jalan dari panel (memakai 1 alat)', async () => {
    const r = await panel.ambil('/api/agent/coba', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: { pesan: 'jam berapa sekarang?' },
    });
    assert.equal(r.status, 200);
    const j = JSON.parse(r.isi);
    assert.equal(j.ok, true);
    assert.deepEqual(j.alat, ['waktu_sekarang'], 'alat tidak dipakai: ' + JSON.stringify(j.alat));
    assert.ok(j.langkah >= 2, 'langkah tidak tercatat');
    assert.match(j.jawaban, /Jam dari alat/);
    assert.ok(Array.isArray(j.jejak) && j.jejak.some((l) => l.alat === 'waktu_sekarang'), 'jejak audit tidak dikirim');
  });

  await cek('POST /api/agent/coba tanpa token → 401; pesan kosong → 400', async () => {
    const p2 = await jalankanPanel({ cfg, aiLib, kolektif, ingatan, token: 'rahasia' });
    try {
      const a = await p2.ambil('/api/agent/coba', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { pesan: 'halo' } });
      assert.equal(a.status, 401);
      const b = await p2.ambil('/api/agent/coba', { method: 'POST', headers: { 'content-type': 'application/json', 'x-status-token': 'rahasia' }, body: { pesan: ' ' } });
      assert.equal(b.status, 400);
    } finally { await p2.tutup(); }
  });

  await cek('GET /api/agent/pakai → angka pemakaian nyata dari panggilan di atas', async () => {
    const r = await panel.ambil('/api/agent/pakai');
    assert.equal(r.status, 200);
    const j = JSON.parse(r.isi);
    assert.ok(j.total >= 1, 'pemakaian kosong padahal penyedia sudah dipanggil');
    assert.ok(Array.isArray(j.penyedia) && j.penyedia.length >= 1);
    const p0 = j.penyedia[0];
    for (const k of ['nama', 'panggilan', 'berhasil', 'gagal', 'rataMs', 'persenBerhasil']) {
      assert.ok(Object.prototype.hasOwnProperty.call(p0, k), 'kunci ' + k + ' tidak ada');
    }
    const nol = await panel.ambil('/api/agent/pakai/nol', { method: 'POST', headers: { 'content-type': 'application/json' }, body: {} });
    assert.equal(nol.status, 200);
    const setelah = JSON.parse((await panel.ambil('/api/agent/pakai')).isi);
    assert.equal(setelah.total, 0, 'nolkan tidak bekerja');
  });

  await cek('rute agen baru tersedia: alat, fakta, jadwal', async () => {
    for (const jalur of ['/api/agent/alat', '/api/agent/fakta', '/api/agent/jadwal']) {
      const r = await panel.ambil(jalur);
      assert.equal(r.status, 200, jalur + ' → ' + r.status);
    }
    const a = JSON.parse((await panel.ambil('/api/agent/alat')).isi);
    assert.ok(a.alat.length >= 17, 'alat kurang: ' + a.alat.length);
    assert.ok(a.alat.some((x) => x.nama === 'buat_pdf'));
    assert.ok(a.alat.some((x) => x.nama === 'buat_docx'));
    assert.ok(a.alat.some((x) => x.nama === 'transkrip_suara'));
  });

  await panel.tutup();

  /* ------------------------------ token ------------------------------ */
  kolektif.kosongkanCatatan();
  panggilan = 0;
  const panelTerkunci = await jalankanPanel({ cfg, aiLib, kolektif, ingatan, token: 'rahasia-panel' });

  await cek('token: status tanpa token → 401', async () => {
    const r = await panelTerkunci.ambil('/api/agent/status');
    assert.equal(r.status, 401);
  });

  await cek('token: uji tanpa token → 401 dan penyedia TIDAK dipanggil', async () => {
    const r = await panelTerkunci.ambil('/api/agent/uji', { method: 'POST', headers: { 'content-type': 'application/json' }, body: { penyedia: 'groq' } });
    assert.equal(r.status, 401);
    assert.equal(panggilan, 0, 'penyedia dipanggil padahal token salah');
  });

  await cek('token: dengan token benar → 200', async () => {
    const r = await panelTerkunci.ambil('/api/agent/status', { headers: { 'x-status-token': 'rahasia-panel' } });
    assert.equal(r.status, 200);
  });

  await cek('halaman /agent tetap terbuka (untuk isi token)', async () => {
    const r = await panelTerkunci.ambil('/agent');
    assert.equal(r.status, 200);
    assert.match(r.isi, /STATUS_TOKEN/);
  });

  await panelTerkunci.tutup();

  /* ------------------------- agent memakai memori ------------------------- */
  await cek('agent mengirim riwayat percakapan ke model', async () => {
    const reg = new Map([['menu', { name: 'menu' }]]);
    const kirimKe = [];
    const ai = { penyedia: { groq: async (messages) => { kirimKe.push(messages); return 'oke'; } } };
    const ing2 = buatIngatan({ berkas: path.join(dir, 'agent.json') });
    ing2.tambah('628999@s.whatsapp.net', 'namaku Eyan', 'Halo Eyan');
    const m = { text: 'siapa namaku?', chat: '628999@s.whatsapp.net', isGroup: false, reply: async () => {} };
    const cfgUji = { prefix: ['.'], agent: { batasMs: 3000, daftarPenyedia: ['groq'], tampilkanSumber: false } };
    await agent.tangani({ m, registry: reg, cfg: cfgUji, kolektif, aiLib: ai, ingatan: ing2 });
    const terkirim = kirimKe[0];
    assert.ok(terkirim.some((p) => p.role === 'user' && /namaku Eyan/.test(p.content)), 'riwayat tidak dikirim ke model');
    assert.ok(terkirim.some((p) => p.role === 'assistant' && /Halo Eyan/.test(p.content)));
    assert.equal(ing2.ambil('628999@s.whatsapp.net').length, 2, 'giliran baru tidak disimpan');
  });

  fs.rmSync(dir, { recursive: true, force: true });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
