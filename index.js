'use strict';
/* USER-AGENT GLOBAL: pasang sekali, semua fetch() ikut (lihat lib/ua.js) */
require('./lib/ua').pasang();

/* ===== PENGUNCI PEMEGANG WHATSAPP =====
 * Satu nomor hanya boleh dipegang satu klien. Kalau nomor sudah diserahkan ke
 * Hermes (HERMES_PEGANG_WA=1), bot ini MENOLAK start supaya tidak terjadi dua
 * sesi yang saling menendang. Lihat lib/pegangan-wa.js & MIGRASI-HERMES-WA.md */
try {
  const wa = require('./lib/pegangan-wa').cekSaatMulai();
  if (wa.parkir) {
    console.error('\n\x1b[33m[PARKIR]\x1b[0m ' + wa.judul);
    console.error('  Nomor WhatsApp sedang dipegang Hermes Agent.');
    console.error('  Bot ini sengaja tidak dinyalakan agar tidak bentrok (dua sesi = saling tendang).');
    console.error('  Hidupkan lagi hanya setelah Hermes berhenti:');
    console.error('     node tools/pulihkan-dari-hermes.js --ya\n');
    process.exit(1);
  }
  if (wa.konflik) {
    console.warn('\n\x1b[33m[PERINGATAN]\x1b[0m ' + wa.judul);
    for (const d of wa.detail) console.warn('  ' + d);
    console.warn('');
  }
} catch (_) {}

/* ============================================================
   🌸 EYANVERS — WhatsApp Bot AI Interaktif
   Fitur: Game Multiplayer (Werewolf, Siapa Spy), Sticker Video+Audio,
   AI Multi-Model, Menu Interaktif + Banner Bergerak, Level XP,
   Downloader, Adzan Otomatis, Anti-Spam, Angpao Digital, dll.
   Login: PAIRING CODE (tanpa QR)
   ============================================================ */
const {
  makeWASocket, DisconnectReason,
  fetchLatestBaileysVersion, makeCacheableSignalKeyStore, downloadMediaMessage, Browsers
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-terminal');

/* Kunci API & sandi panel yang diisi pemilik lewat WhatsApp disalin ke env
   SEBELUM config.js dibaca — config membaca process.env sekali di awal. */
const kunciRuntime = require('./lib/kunci-runtime');
kunciRuntime.muat();

const cfg = require('./config');
const db = require('./lib/database');
const serialize = require('./lib/serialize');
const games = require('./lib/games');
const level = require('./lib/level');
const reminder = require('./lib/reminder');
const adzan = require('./lib/adzan');
const antispam = require('./lib/antispam');
/* Tabel anti-fitur lanjutan (antilink per platform, antiforward, antiphoto, …)
   dulu diambil dari commands/grupkit — modul itu ikut terhapus saat rombakan
   bot→agen, jadi sekarang kosong dan penjagaannya dilewati (tidak ada yang
   crash karena kode pemakainya sudah memeriksa null). */
const antiLanjut = null;
const aiLib = require('./lib/ai');
const tools = require('./lib/tools');
const registry = require('./commands');
const { sleep, isOwner, numberFromJid, tanggal } = require('./lib/utils');
/* commands/menu.js sudah dihapus saat rombakan bot→agen (lihat komentar di
   commands/index.js). Dulu baris ini require tanpa pengaman: di hosting yang
   hanya berisi berkas dari git, modul itu tidak ada sehingga proses bot MATI
   di detik pertama ("Cannot find module './commands/menu'") — WhatsApp tidak
   pernah tersambung dan semua pesan dibalas diam. Menu angka kini opsional. */
/* menuCore = registry kosong (commands/index.js). Dipakai untuk navigasi menu
   angka; tanpa perintah terdaftar, semua cabangnya otomatis tidak jalan. */
const menuCore = require('./commands');
/* pembaca media non-teks: stiker, dokumen, kontak, lokasi, polling */
const mediaAgen = require('./lib/agen/media');
/* daftar alat agen = daftar kemampuan bot yang sebenarnya (dipakai menu) */
const alatAgen = require('./lib/agen/alat');
/* ---------------- STATUS BOT (untuk /health) ----------------
   Tanpa ini, "bot diam" tidak bisa dibedakan dari "foto tidak sampai".
   Penghitung di bawah ditulis ke berkas supaya panel (web/server.js) bisa
   membacanya — panel dan bot beda proses. */
const durable = require('./lib/durable');
const STATUS_BOT = {
  mulai: Date.now(), media: {}, gagal: {}, visi: '',
  /* PESAN MASUK. Tanpa pencatat ini, "bot tidak merespon" tidak bisa
     dibedakan dari "pesan tidak pernah sampai" — dan kita menebak-nebak
     padahal cukup satu angka. `masuk.total` naik = pesan diterima WhatsApp;
     `dibalas` naik = bot benar-benar mengirim sesuatu. */
  masuk: { total: 0, terakhir: null }, dibalas: 0,
  /* KEADAAN SAMBUNGAN. Tanpa ini, /health hanya bisa bilang "connected: true"
     dari variabel yang tidak pernah menjelaskan KAPAN terhubung dan apakah
     pernah putus. Kalau pesan tidak masuk, angka ini yang membedakan
     "sambungan mati" dari "pengguna memang belum mengirim". */
  koneksi: { status: 'memulai', kode: null, waktu: null, terakhirBuka: null, putus: 0 },
  /* TINGKAT KARTU AIRICH yang terakhir terpakai: 'native' | 'kartu' | 'teks' |
     'gagal'. Balasan panjang (>= AIRICH_BATAS_KARTU) dan menu memakai jalur
     ini, jadi tanpa catatan ini tidak ada bukti kartunya benar-benar terkirim. */
  kartu: null,
  /* HASIL PENGIRIMAN. `dibalas` dulu bertambah SEBELUM kirim, jadi ia
     menghitung percobaan, bukan pesan yang benar-benar keluar — laporan yang
     tampak "sudah dibalas" padahal pengguna menerima nol pesan. */
  kirim: { ok: 0, gagal: 0, terakhir: null },
  berkasStatus: durable.berkasData('status-bot.json'),
};
let jamStatus = 0;
function tulisStatusBot(paksa = false) {
  const sekarang = Date.now();
  if (!paksa && sekarang - jamStatus < 3000) return;
  jamStatus = sekarang;
  try {
    const data = {
      ok: true,
      versi: process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GIT_COMMIT || '',
      tahanRestart: durable.tahanRestart(),
      folderData: durable.folderData(),
      connected,
      nomor: cfg.botNumber || cfg.pairingNumber || '',
      uptime: Math.round(process.uptime()),
      media: STATUS_BOT.media,
      mediaTerakhir: STATUS_BOT.mediaTerakhir || null,
      gagal: STATUS_BOT.gagal,
      visi: STATUS_BOT.visi,
      /* Pembaca gambar LOKAL (tanpa kunci API): dipakai sebagai cadangan saat
         model multimodal tidak bisa dipakai. `siap` berarti pustaka gambar
         terpasang; `qr` berarti pengenal QR tersedia. Bukan klaim "bisa
         melihat" — hanya apa yang benar-benar bisa dilakukan tanpa kunci. */
      /* ASET VTUBER yang benar-benar ADA di server. `*.png` masuk .gitignore,
         jadi tanpa catatan ini tidak ada cara memastikan potret dan bingkai
         mulut ikut ter-deploy — halaman /vtuber sendiri di balik login,
         sehingga "mulutnya bergerak" hanya bisa diklaim, bukan dibuktikan. */
      vtuberAset: (() => {
        try {
          const aset = require('./lib/avatar-aset');
          return Object.keys(aset.ASET).reduce((akum, id) => {
            const jalurDasar = aset.jalur(id);
            akum[id] = {
              ada: !!(jalurDasar && require('fs').existsSync(jalurDasar)),
              open: aset.varian(id).open !== aset.varian(id).closed,
            };
            return akum;
          }, {});
        } catch (_) { return null; }
      })(),
      bacaLokal: (() => {
        try {
          const bisa = (n) => { try { require.resolve(n); return true; } catch (_) { return false; } };
          return { siap: bisa('sharp'), qr: bisa('jsqr') };
        } catch (_) { return null; }
      })(),
      ingatan: (() => { try { return ingatanAgent.ringkas(); } catch (_) { return null; } })(),
      masuk: STATUS_BOT.masuk,
      koneksi: STATUS_BOT.koneksi,
      /* balasan yang lewat m.reply (jalur perintah & agen) — dulu tidak
         tercatat sama sekali sehingga "tidak ada balasan" tidak bisa dibedakan
         dari "balasan dicoba lalu ditolak WhatsApp" */
      balasan: (() => { try { return require('./lib/hitung-balas').ringkas(); } catch (_) { return null; } })(),
      kartu: STATUS_BOT.kartu || null,
      kartuGalat: (() => { try { return require('./lib/airich').galatTerakhir(); } catch (_) { return null; } })(),
      agen: (() => {
        try { return { jejak: require('./lib/agen/inti').jejakTerakhir(), hasil: STATUS_BOT.agenHasil || null, galat: STATUS_BOT.galatAgen || null }; }
        catch (_) { return null; }
      })(),
      dibalas: STATUS_BOT.dibalas,
      kirim: STATUS_BOT.kirim,
      penyedia: (() => {
        /* Siapa yang BISA menjawab, menurut daftar yang sama yang dipakai agen.
           `/health.kunci` hanya membaca kunci-runtime (10 nama) sehingga bisa
           berkata "tidak ada kunci" padahal ada penyedia tanpa kunci yang siap
           — laporan yang menyesatkan lebih buruk daripada tidak ada laporan. */
        try {
          const k = require('./lib/kolektif');
          const siap = k.daftarTersedia(aiLib.penyedia);
          const catatan = typeof k.statusTerakhir === 'function'
            ? siap.map((n) => ({ nama: n, ...(k.statusTerakhir(n) || {}) })) : [];
          return { siap, jumlah: siap.length, catatan };
        } catch (e) { return { siap: [], galat: String((e && e.message) || e).slice(0, 80) }; }
      })(),
      alat: Object.keys(alatAgen.ALAT).length,
      verifikasi: (() => {
        try { return require('./lib/agen/verifikasi').angka(); } catch (_) { return {}; }
      })(),
      slop: (() => {
        try { return require('./lib/agen/anti-slop').angka(); } catch (_) { return {}; }
      })(),
      kunci: (() => {
        try {
          const st = kunciRuntime.status().kunci;
          const out = {};
          for (const [nama, v] of Object.entries(st)) out[nama] = v.terisi ? (v.dari || 'env') : false;
          return out;
        } catch (_) { return {}; }
      })(),
      /* KUNCI TERSAMAR: cukup untuk memastikan kunci yang terpasang memang kunci
         yang dimaksud (6 huruf awal + panjang), tanpa membocorkan isinya.
         Berguna karena kesalahan paling sering bukan "kunci salah", melainkan
         kunci tersimpan dengan tanda kutip, terpotong, atau tertanam di layanan
         hosting yang salah. */
      kunciSamar: (() => {
        try {
          const st = kunciRuntime.status().kunci;
          const out = {};
          for (const [nama, v] of Object.entries(st)) {
            if (!v.terisi) continue;
            out[nama] = { samar: v.samar, dari: v.dari || 'env' };
          }
          return out;
        } catch (_) { return {}; }
      })(),
      airich: (() => {
        try {
          const info = require('./lib/airich').infoWa();
          return { native: !!info.rich, paket: info.paket, versi: info.versi, alasan: info.alasanRich || '' };
        } catch (e) { return { native: false, alasan: String((e && e.message) || e).slice(0, 80) }; }
      })(),
      waktu: new Date().toISOString(),
    };
    require('fs').writeFileSync(STATUS_BOT.berkasStatus, JSON.stringify(data));
  } catch (_) { /* status tidak boleh mengganggu bot */ }
}
function catatMedia(jenis, ok = true, rincian = {}) {
  STATUS_BOT.media[jenis] = (STATUS_BOT.media[jenis] || 0) + 1;
  if (!ok) STATUS_BOT.gagal[jenis] = (STATUS_BOT.gagal[jenis] || 0) + 1;
  /* RINCIAN MEDIA TERAKHIR. Angka per jenis saja tidak bisa menjelaskan
     "foto tidak bisa dibaca": bisa macet saat unduh, saat baca, atau saat
     dikirim ke pembaca gambar. Satu catatan terakhir membuat sebabnya
     kelihatan dari /health tanpa membuka log server. */
  STATUS_BOT.mediaTerakhir = {
    jam: new Date().toISOString(), jenis, ok: ok !== false,
    tahap: rincian.tahap || '', ukuran: rincian.ukuran || 0, mime: rincian.mime || '',
    frame: rincian.frame || 0, detik: rincian.detik || 0, galat: rincian.galat || '',
  };
  tulisStatusBot(true);
}

const logger = pino({ level: 'silent' });
let sock = null;
let restarting = false;
let pairingCode = '';
let pairingAt = 0;
let connected = false;
let lastOpenAt = 0;   // waktu terakhir koneksi WA terbuka (untuk watchdog)

/* ---------------- HALAMAN STATUS (port 8080) ---------------- */
let pairBusy = false;
let pairError = '';
let requestPairingNow = async () => {};
/* web/server.js menjalankan pair.js dengan PAIR_NOW=1: minta kode begitu WhatsApp siap.
   Tanpa ini tidak ada yang meminta kode, sehingga halaman /pair menunggu sia-sia. */
let wantCode = process.env.PAIR_NOW === '1' ? Date.now() : 0;
let sockReady = false;
let magick = null; // null = belum dicek
require('child_process').execFile('convert', ['-version'], (e) => { magick = !e; });
/* memori percakapan agent + panel agent (dipakai statuspage & mode agent) */
const { buatIngatan, letakBerkas } = require('./lib/ingatan');
const ingatanAgent = buatIngatan({ berkas: letakBerkas(cfg.paths.db) });
/* ---- ROMBAKAN TOTAL: AGEN ---- */
const agenInti = require('./lib/agen/inti');
const kolektif = require('./lib/kolektif');
const { buatMemoriPanjang } = require('./lib/agen/memori-panjang');
const { buatJadwal } = require('./lib/agen/jadwal');
const ingatanPanjang = buatMemoriPanjang();
const jadwalAgen = buatJadwal();
let jadwalBerhenti = null;
const AGEN_SAJA = String(process.env.AGEN_SAJA ?? '1') !== '0';

/** pembungkus kirim WhatsApp untuk agen */
/* Balasan panjang dikirim sebagai kartu AIRich (gaya balasan asisten AI), bukan
   dinding teks. Rangkaian lama sempat memutus sambungan ini: modul AIRich masih
   ada, tapi jalur agen hanya mengirim teks polos. AIRICH=off memaksa teks biasa. */
const AIRICH_ON = String(process.env.AIRICH || 'on').toLowerCase() !== 'off';
const BATAS_KARTU = Number(process.env.AIRICH_BATAS_KARTU || 600);

/* AKAR "BOT TIDAK PERNAH MEMBALAS" (terukur 2026-12-31).
 *
 * Fungsi ini dulu memakai variabel `m` dan `msg` milik handleMessage,
 * padahal keduanya TIDAK ada di lingkupnya. Setiap percobaan kirim melempar
 * `ReferenceError: m is not defined` SEBELUM `sock.sendMessage`, lalu galatnya
 * ditelan oleh pemanggil (`catch` di lib/agen/inti.js). Akibatnya: pesan masuk
 * tercatat (masuk.total naik), jawaban jadi, tetapi tidak ada satu pun balasan
 * keluar dan tidak ada penghitung yang bergerak — persis gejala "bot diam"
 * yang dilaporkan. Karena itu alamat tujuan sekarang WAJIB diberikan pemanggil
 * (`opsi.ke`), tidak lagi dipinjam dari variabel di luar lingkup. */
async function kirimKaya(teks, opsi = {}) {
  const isi = String(teks || '');
  const ke = String(opsi.ke || '');
  const kutip = opsi.kutip || opsi.kirim || undefined;
  if (!ke) { console.error('[KIRIM] alamat tujuan kosong — tidak dikirim'); return { tingkat: 'tanpa-alamat' }; }
  /* Jangan pernah mengirim pesan kosong: gelembung tanpa isi itulah yang
     membuat orang mengira bot "muncul tapi tidak menjawab". */
  if (!isi.trim()) { console.error('[KIRIM] teks kosong — tidak dikirim'); return { tingkat: 'kosong' }; }
  const mauKartu = AIRICH_ON && (opsi.paksa || isi.length >= BATAS_KARTU);
  if (mauKartu) {
    try {
      const { kirimKartu } = require('./lib/airich');
      const hasil = await kirimKartu(sock, ke, {
        judul: opsi.judul || (process.env.BOT_NAME || 'EYANVERS'),
        teks: opsi.bagian || [isi],
        tabel: opsi.tabel,
        saran: opsi.saran,
        kaki: opsi.kaki || 'asisten bot ini',
        kirim: kutip ? { quoted: kutip.quoted || kutip } : undefined,
      });
      /* kirimKartu() sudah MENGIRIM sendiri (termasuk saat jatuh ke teks).
         Jadi apa pun tingkatannya, jangan kirim lagi — dulu bisa dobel. */
      if (hasil && hasil.tingkat && hasil.tingkat !== 'kosong') {
        /* TINGKAT KARTU DICATAT. Kartu AIRich punya tiga tingkat (native /
           kartu / teks) dan yang terpakai hanya bisa diketahui dari sini —
           tanpa catatan ini "kartunya jalan" hanya jadi klaim. */
        STATUS_BOT.kartu = {
          jam: new Date().toISOString(),
          ke,
          tingkat: hasil.tingkat,
          panjang: isi.length,
          headerMedia: !!hasil.headerMedia,
        };
        return hasil;
      }
    } catch (e) {
      console.error('[AIRICH] kartu gagal, kirim teks biasa:', String((e && e.message) || e).slice(0, 100));
      STATUS_BOT.kartu = { jam: new Date().toISOString(), ke, tingkat: 'gagal', galat: String((e && e.message) || e).slice(0, 140) };
    }
  }
  try {
    const r = await sock.sendMessage(ke, { text: isi }, kutip ? { quoted: kutip.quoted || kutip } : undefined);
    STATUS_BOT.kirim.ok += 1;
    STATUS_BOT.kirim.terakhir = { jam: new Date().toISOString(), ke, ok: true, id: (r && r.key && r.key.id) || '' };
    return r;
  } catch (e) {
    /* Cadangan: kalau alamat pertama ditolak, coba alamat alternatif (LID ↔
       nomor asli). Menebak satu alamat saja membuat sebagian chat pribadi
       tidak pernah menerima balasan sama sekali. */
    const alt = opsi.cadangan && opsi.cadangan !== ke ? String(opsi.cadangan) : '';
    if (alt) {
      try {
        const r2 = await sock.sendMessage(alt, { text: isi }, kutip ? { quoted: kutip.quoted || kutip } : undefined);
        STATUS_BOT.kirim.ok += 1;
        STATUS_BOT.kirim.terakhir = { jam: new Date().toISOString(), ke: alt, ok: true, cadangan: true, id: (r2 && r2.key && r2.key.id) || '' };
        return r2;
      } catch (_) { /* lanjut ke pelaporan gagal di bawah */ }
    }
    STATUS_BOT.kirim.gagal += 1;
    STATUS_BOT.kirim.terakhir = { jam: new Date().toISOString(), ke, ok: false, galat: String((e && e.message) || e).slice(0, 120) };
    throw e;
  }
}

function kirimUntuk(m, msg) {
  /* isi bisa Buffer (hasil unduhan) atau jalur berkas */
  const isi = (x) => (Buffer.isBuffer(x) ? x : fs.readFileSync(x));
  return {
    teks: async (t) => {
      const r = await kirimKaya(t, { ke: m.chat, kutip: { quoted: msg }, cadangan: m.chatLid });
      /* dihitung SETELAH kirim berhasil (kirimKaya melempar bila gagal) */
      STATUS_BOT.dibalas += 1;
      tulisStatusBot(true);
      return r;
    },
    berkas: async (jalur, opsi = {}) => sock.sendMessage(m.chat, {
      document: fs.readFileSync(jalur),
      fileName: path.basename(jalur),
      mimetype: 'application/octet-stream',
      caption: String(opsi.keterangan || ''),
    }, { quoted: msg }),
    /* dipakai alat agen: unduh_media, buat_stiker, olah_gambar, avatar */
    gambar: (x, opsi = {}) => sock.sendMessage(m.chat, {
      image: isi(x), caption: String(opsi.keterangan || ''),
    }, { quoted: msg }),
    video: (x, opsi = {}) => sock.sendMessage(m.chat, {
      video: isi(x), mimetype: 'video/mp4', caption: String(opsi.keterangan || ''),
    }, { quoted: msg }),
    audio: (x, opsi = {}) => sock.sendMessage(m.chat, {
      audio: isi(x), mimetype: opsi.mimetype || 'audio/mpeg', ptt: !!opsi.ptt,
    }, { quoted: msg }),
    stiker: (x) => sock.sendMessage(m.chat, { sticker: isi(x) }, { quoted: msg }),
  };
}
let panelAgentHandler = null;
try {
  panelAgentHandler = require('./lib/panel-agent').buatPanelAgent({
    cfg, aiLib, kolektif: require('./lib/kolektif'), ingatan: ingatanAgent,
  });
} catch (e) {
  console.error('[PANEL-AGENT] tidak aktif:', String((e && e.message) || e).slice(0, 120));
}

/* STATUS_PANEL=0 → jangan nyalakan panel sendiri. Dipakai `npm run hosting`:
   panel dipegang web/server.js, kalau keduanya pakai PORT yang sama,
   statuspage gagal bind (EADDRINUSE) dan lognya jadi bising. */
const panel = (process.env.STATUS_PANEL === '0') ? null : require('./lib/statuspage').start({
  port: process.env.STATUS_PORT || process.env.PORT || 8080,
  state: () => ({ connected, code: pairingCode, codeAt: pairingAt, number: cfg.pairingNumber, busy: pairBusy || !!wantCode, error: wantCode && Date.now() - wantCode > 60000 ? (wantCode = 0, pairError = 'Koneksi ke WhatsApp belum siap. Klik Minta kode lagi.') : pairError, magick }),
  requestCode: () => requestPairingNow(true),
  panel: panelAgentHandler,
});
/* status ditulis berkala supaya /health di panel tetap segar walau bot lama diam */
setInterval(() => tulisStatusBot(true), 20000).unref?.();
tulisStatusBot(true);

if (panel && !panel.terkunci) {
  console.log(`\x1b[33m[STATUS]\x1b[0m Panel pairing terbuka di port ${panel.port} TANPA token. ` +
    'Kalau port ini bisa diakses dari internet, set STATUS_TOKEN supaya nomor & kode pairing tidak dilihat orang lain.');
}

/* ---------------- ANTI-MATI: WATCHDOG KONEKSI ----------------
   Perbaikan "kenapa bot mati": bila koneksi WA putus tapi event 'close'
   tidak pernah datang (jaringan server hilang / sesi macet), bot dulu
   diam saja seperti mati. Watchdog ini memaksa sambung ulang.          */
let watchdogJalan = false;
function pasangWatchdog() {
  if (watchdogJalan) return;
  watchdogJalan = true;
  const t = setInterval(() => {
    try {
      if (connected) return;                 // sehat
      if (!sock) return;                     // belum siap
      if (restarting) return;                // sedang reconnect resmi
      /* belum tertaut = sedang menunggu kode diketik di HP. Memutus sambungan di
         sini membatalkan kodenya, jadi penautan selalu gagal. */
      if (!sock.authState?.creds?.registered) return;
      if (Date.now() - lastOpenAt < 90000) return; // baru saja nyambung/gagal, beri waktu
      console.log('\x1b[33m[WATCHDOG]\x1b[0m Koneksi terlihat mati >90 dtk — sambung ulang paksa.');
      try { sock.end(undefined); } catch (_) {}
      restarting = true;
      setTimeout(() => { restarting = false; startBot().catch(() => {}); }, 1000);
    } catch (_) {}
  }, 30000);
  if (t.unref) t.unref();
}


/* ---------------- BANNER KONSOL ---------------- */
function bannerConsole() {
  console.log(`
\x1b[35m╔══════════════════════════════════════════╗\x1b[0m
\x1b[35m║\x1b[0m  🌸 \x1b[1;36mE Y A N V E R S   B O T\x1b[0m 🌸          \x1b[35m║\x1b[0m
\x1b[35m║\x1b[0m  WhatsApp AI • Game • Sticker • Tools   \x1b[35m║\x1b[0m
\x1b[35m║\x1b[0m  Edition: ${cfg.edition.padEnd(28)}\x1b[35m║\x1b[0m
\x1b[35m╚══════════════════════════════════════════╝\x1b[0m
`);
}

const { siapkanSesi } = require('./lib/sesi');
let sesiAktif = null;

/* ---------------- KONEKSI ---------------- */
async function startBot() {
  bannerConsole();
  pairingAt = 0; pairBusy = false; pairError = '';
  pairingCode = '';
  lastOpenAt = Date.now(); // beri sambungan baru waktu 90 detik sebelum dinilai mati
  /* Sesi persisten: MongoDB (kalau MONGODB_URI ada) atau folder (volume /data).
     Lihat lib/sesi.js — urutan pilihan & alasan tiap mode. */
  const sesi = await siapkanSesi(cfg);
  sesiAktif = sesi;
  const { state, saveCreds } = sesi;
  console.log(`\x1b[36m[SESI]\x1b[0m ${sesi.keterangan}`);
  for (const p of sesi.peringatan || []) console.log(`\x1b[33m[SESI]\x1b[0m ${p}`);

  /* JEJAK = bukti koneksi yang ditulis bot sendiri (dibaca `npm run status:sesi`).
     Tujuannya supaya "bot terhubung atau tidak" bisa DIBUKTIKAN, bukan ditebak. */
  const tulisJejak = async (data) => {
    try {
      if (sesi.jejak) await sesi.jejak.tulis({ ...data, mode: sesi.jenis, uptimeDetik: process.uptime() });
    } catch (_) { /* jejak tidak boleh mematikan bot */ }
  };
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 0] }));

  sock = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger)
    },
    /* Nama peramban harus yang dikenal WhatsApp: nama bebas (mis. "Hermes") membuat
       permintaan kode pairing ditolak "bad-request". Tampil di HP: "Chrome (Ubuntu)". */
    browser: [cfg.deviceOs || 'Ubuntu', 'Chrome', '22.04'],
    markOnlineOnConnect: true,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    retryRequestDelayMs: 500
  });

  /* ===== PELACAK PESAN BOT (untuk .hapusbot / .editbot khusus owner) =====
     Membungkus sock.sendMessage supaya key + teks setiap pesan yang DIKIRIM
     bot tercatat per chat. Dengan begitu owner bisa menghapus/mengedit pesan
     bot terakhir tanpa harus me-reply-nya. */
  try { require('./lib/pesan-bot').pasang(sock); } catch (_) {}

  /* ===== BUBBLE "MENGETIK…" SEBELUM BOT MENGIRIM PESAN =====
     Membungkus sock.sendMessage: sebelum tiap pesan keluar, presence
     'composing' dikirim ke chat tujuan (bubble "sedang mengetik…" muncul),
     jeda singkat, lalu pesan dikirim; 'paused' otomatis setelahnya.
     Matikan lewat .bubblechat off (khusus owner). Logika: lib/bubble.js */
  try { require('./lib/bubble').pasang(sock); } catch (_) {}

  /* ---- PAIRING CODE: HANYA saat diminta lewat tombol di web (tidak ada permintaan otomatis,
     karena WhatsApp membatasi permintaan kode per nomor dan kode baru membatalkan yang lama). ---- */
  const mySock = sock;
  sockReady = false;
  requestPairingNow = async function (manual) {
    if (manual) {
      if (connected || pairBusy) return;
      if (pairingAt && Date.now() - pairingAt < 10000) return;
      wantCode = Date.now(); pairError = '';
    }
    if (!wantCode || !sockReady || mySock !== sock || mySock.authState.creds.registered || connected || pairBusy) return;
    pairBusy = true;
    try {
      const code = await mySock.requestPairingCode(cfg.pairingNumber);
      pairingCode = code.match(/.{1,4}/g)?.join('-') || code;
      pairingAt = Date.now();
      console.log(`\n[PAIRING] Nomor +${cfg.pairingNumber} — KODE: ${pairingCode}\n`);
    } catch (e) {
      pairError = /rate/i.test(e.message)
        ? 'WhatsApp membatasi permintaan kode untuk nomor ini. Tunggu 30-60 menit tanpa menekan tombol, lalu coba sekali lagi.'
        : 'Gagal membuat kode: ' + e.message;
      console.error('[PAIRING] Gagal:', e.message);
    }
    wantCode = 0; pairBusy = false;
  };

  sock.ev.on('creds.update', saveCreds);

  /* ---- STATUS KONEKSI ---- */
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { sockReady = true; await requestPairingNow(false); }
    if (connection === 'open') {
      connected = true;
      try {
        STATUS_BOT.koneksi.status = 'terbuka';
        STATUS_BOT.koneksi.kode = null;
        STATUS_BOT.koneksi.waktu = new Date().toISOString();
        STATUS_BOT.koneksi.terakhirBuka = STATUS_BOT.koneksi.waktu;
        tulisStatusBot(true);
      } catch (_) {}
      lastOpenAt = Date.now();
      pairingCode = '';
      /* nomor bot sendiri — dipakai memutuskan apakah dia DI-TAG di grup */
      try { cfg.botNumber = numberFromJid(sock.user?.id || '') || cfg.botNumber || ''; } catch (_) {}
      console.log('\x1b[32m[CONNECTED]\x1b[0m 🌸 EYANVERS terhubung ke WhatsApp!');
      /* penjadwal tugas agen: pengingat berkala yang tersimpan di disk */
      if (!jadwalBerhenti) {
        try {
          jadwalBerhenti = jadwalAgen.pasang({
            kirim: { teks: (chat, t) => sock.sendMessage(chat, { text: t }) },
            intervalMs: 20000,
          });
          console.log('[AGEN] penjadwal tugas aktif (' + jadwalAgen.daftar().length + ' tugas menunggu)');
        } catch (e) { console.error('[AGEN] penjadwal gagal:', String(e.message || e).slice(0, 120)); }
      }
      await tulisJejak({
        terhubung: true,
        peristiwa: 'terhubung',
        jid: state.creds?.me?.id || null,
        nama: state.creds?.me?.name || null,
      });
      /* heartbeat tiap 2 menit: kalau bot mati, jejak jadi basi dan status:sesi
         akan bilang TIDAK PASTI — bukan terus mengaku terhubung. */
      if (sock._jejakTimer) clearInterval(sock._jejakTimer);
      sock._jejakTimer = setInterval(() => {
        if (!connected) return;
        tulisJejak({ terhubung: true, peristiwa: 'heartbeat', jid: state.creds?.me?.id || null, nama: state.creds?.me?.name || null });
      }, 2 * 60 * 1000);
      if (sock._jejakTimer.unref) sock._jejakTimer.unref();
      try {
        await sock.sendPresenceUpdate('available');
      } catch (_) {}
      // restore reminder & adzan
      reminder.restoreAll(sock);
      adzan.restoreAll(sock);
      require('./lib/updater').startScheduler(sock);
      /* auto-bio berkala (efek nyata: bio WhatsApp bot diperbarui tiap 15 menit) */
      try {
        if (sock._bioTimer) clearInterval(sock._bioTimer);
        sock._bioTimer = setInterval(async () => {
          try {
            if (!db.settings().autobio) return;
            const jam = Math.floor(process.uptime() / 3600);
            const cmd = [...new Set([...registry.values()].map(c => c.name))].length;
            await sock.updateProfileStatus(`🤖 ${cfg.botName} · ${cmd} fitur · online ${jam}j`);
          } catch (_) {}
        }, 15 * 60 * 1000);
        if (sock._bioTimer.unref) sock._bioTimer.unref();
      } catch (_) {}
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      connected = false;
      try {
        STATUS_BOT.koneksi.status = code === DisconnectReason.loggedOut ? 'keluar' : 'terputus';
        STATUS_BOT.koneksi.kode = code != null ? code : null;
        STATUS_BOT.koneksi.waktu = new Date().toISOString();
        STATUS_BOT.koneksi.putus = (STATUS_BOT.koneksi.putus || 0) + 1;
        tulisStatusBot(true);
      } catch (_) {}
      lastOpenAt = Date.now();
      console.log(`\x1b[31m[DISCONNECT]\x1b[0m Kode: ${code}`);
      if (sock._jejakTimer) { clearInterval(sock._jejakTimer); sock._jejakTimer = null; }
      await tulisJejak({
        terhubung: false,
        peristiwa: code === DisconnectReason.loggedOut ? 'keluar (logged out)' : 'terputus',
        kode: code != null ? code : null,
        jid: state.creds?.me?.id || null,
        nama: state.creds?.me?.name || null,
      });
      /* diputus watchdog: watchdog sendiri yang menyambung ulang. Sesi TIDAK dihapus. */
      if (code !== DisconnectReason.loggedOut && restarting) return;
      if (code !== DisconnectReason.loggedOut) {
        console.log('[RECONNECT] Menghubungkan ulang dalam 3 detik...');
        await sleep(3000);
        startBot();
      } else {
        console.log('[LOGGED OUT] Session dihapus, menyiapkan pairing baru...');
        try {
          if (sesiAktif && typeof sesiAktif.hapusSesi === 'function') await sesiAktif.hapusSesi();
          else fs.rmSync(cfg.sessionDir, { recursive: true, force: true });
        } catch (_) {}
        pairingAt = 0;
        await sleep(3000);
        startBot();
      }
    }
  });

  /* ---- PARTISIPAN GRUP (welcome/left) ---- */
  /* ================= ANTI-CALL (per grup) =================
   * Sebelumnya tidak ada sama sekali: panggilan masuk diterima terus.
   * Sekarang ditolak otomatis bila grup menyalakan `.anticall on`.
   * ======================================================== */
  sock.ev.on('call', async (daftar) => {
    try {
      for (const c of (daftar || [])) {
        if (!c || c.status !== 'offer') continue;
        const gCall = db.group(c.chatId || c.from || '');
        if (!gCall || !gCall.anticall) continue;
        await sock.rejectCall(c.id, c.from).catch(() => {});
        await sock.sendMessage(c.chatId || c.from, {
          text: '📵 *ANTI-CALL* — panggilan ditolak otomatis. Silakan kirim pesan teks.'
        }).catch(() => {});
      }
    } catch (e) { console.error('[ANTI-CALL]', e.message); }
  });

  sock.ev.on('group-participants.update', async (update) => {
    try {
      const g = db.group(update.id);
      /* BUG YANG DIPERBAIKI: dulu ada `if (!g.welcome && !g.left) return;` di sini.
         Akibatnya SELURUH handler ini mati kalau welcome & left dimatikan —
         termasuk ANTI-KUDETA dan CAPTCHA yang tidak ada hubungannya dengan welcome.
         Sekarang handler tetap jalan; welcome/left dijaga masing-masing di bawah. */
      const meta = await sock.groupMetadata(update.id);
      // ANTI-KUDETA: admin tidak boleh diturunkan kecuali oleh owner
      if (update.action === 'demote') {
        const gg = db.group(update.id);
        if (gg.antikudeta) {
          // kembalikan jabatan admin
          try {
            await sock.groupParticipantsUpdate(update.id, update.participants, 'promote');
            await sock.sendMessage(update.id, {
              text: `👑 *ANTI-KUDETA* — upaya menurunkan admin diblokir.\nJabatan dikembalikan otomatis.`
            });
          } catch (_) {}
          return;
        }
      }
      /* AUTO-PROMOTE / AUTO-DEMOTE (daftar nomor dari .setpromote/.setdemote) */
      try {
        const gAuto = db.group(update.id);
        const nomor = (p2) => String(p2).split('@')[0].split(':')[0];
        if (update.action === 'add' && gAuto.autopromote && (gAuto.promoteList || []).length) {
          const target = update.participants.filter(x => (gAuto.promoteList || []).includes(nomor(x)));
          if (target.length) {
            await sock.groupParticipantsUpdate(update.id, target, 'promote').catch(() => {});
            await sock.sendMessage(update.id, {
              text: `📈 *AUTO-PROMOTE* — ${target.map(x => '@' + nomor(x)).join(', ')} langsung dijadikan admin.`,
              mentions: target
            }).catch(() => {});
          }
        }
        if (update.action === 'promote' && gAuto.autodemote && (gAuto.demoteList || []).length) {
          const target = update.participants.filter(x => (gAuto.demoteList || []).includes(nomor(x)));
          if (target.length) {
            await sock.groupParticipantsUpdate(update.id, target, 'demote').catch(() => {});
            await sock.sendMessage(update.id, {
              text: `📉 *AUTO-DEMOTE* — ${target.map(x => '@' + nomor(x)).join(', ')} diturunkan dari admin.`,
              mentions: target
            }).catch(() => {});
          }
        }
      } catch (e) { console.error('[AUTO-PROMOTE]', e.message); }

      for (const p of update.participants) {
        const tag = '@' + p.split('@')[0];
        if (update.action === 'add' && g.welcome) {
          // template welcome bisa diubah owner/admin lewat .setwelcome (4 desain + kustom)
          let caption;
          try {
            const st = require('./lib/pengaturan');
            const tpl = st.getTemplateWelcome('welcome');
            if (tpl) {
              caption = st.isiTemplate(tpl, {
                nama: tag, grup: meta.subject, jumlah: meta.participants.length,
                bot: cfg.botName, owner: cfg.ownerName
              });
            }
          } catch (_) {}
          if (!caption) {
            caption = `🌸 *SELAMAT DATANG!* 🌸\n\nHalo ${tag}! 👋\nSelamat datang di *${meta.subject}*!\n\n` +
              `📜 Silakan baca deskripsi grup ya.\n🎮 Mau main? ketik *${cfg.prefix[0]}menu*\n\n` +
              `Member ke-${meta.participants.length} 🎉`;
          }
          /* FIX BUG: dulu readFileSync langsung. Kalau group.jpg hilang/rusak,
             seluruh fungsi MELEMPAR ERROR -> welcome tidak terkirim sama sekali
             (padahal teksnya sudah siap). Sekarang ada cadangan teks. */
          let fileBanner = null;
          try {
            const jalur = path.join(cfg.paths.banners, 'group.jpg');
            if (fs.existsSync(jalur)) fileBanner = fs.readFileSync(jalur);
          } catch (_) {}
          if (fileBanner) {
            await sock.sendMessage(update.id, { image: fileBanner, caption, mentions: [p] });
          } else {
            await sock.sendMessage(update.id, { text: caption, mentions: [p] });
          }
        }
        /* ---- CAPTCHA MEMBER BARU ----
           BUG YANG DIPERBAIKI: `.captcha on` hanya MENYIMPAN setelan; tidak ada
           satu baris pun yang mengirim soal verifikasi ke member baru.
           Sekarang soal dikirim otomatis, dan jawabannya diperiksa di jalur
           pesan masuk (lihat blok `captchaSoal` pada handleMessage). */
        if (update.action === 'add' && g.captcha) {
          try {
            const a = Math.floor(Math.random() * 10) + 1;
            const b = Math.floor(Math.random() * 10) + 1;
            g.captchaSoal = g.captchaSoal || {};
            g.captchaSoal[p] = a + b;
            g.captchaAt = g.captchaAt || {};
            g.captchaAt[p] = Date.now();
            db.save();
            await sock.sendMessage(update.id, {
              text: `🔐 *VERIFIKASI*\n\n${tag}, untuk bisa ikut chat jawab soal ini:\n\n*${a} + ${b} = ?*\n\n⏳ Waktu 5 menit. Ketik jawabannya langsung.`,
              mentions: [p]
            });
          } catch (_) {}
        }

        if (update.action === 'remove' && g.left) {
          // FIX REQ-85: teks dari .setgoodbye dulu hanya DISIMPAN (g.goodbye) dan
          // tidak pernah dibaca — perpisahan selalu memakai kalimat bawaan.
          // Sekarang teks kustom benar-benar dipakai, dengan placeholder {nama}/{grup}.
          let teksKeluar = `👋 ${tag} keluar dari grup.\nSemoga cepat kembali! 🌸`;
          if (g.goodbye && String(g.goodbye).trim()) {
            teksKeluar = String(g.goodbye)
              .replace(/\{nama\}/gi, tag)
              .replace(/\{grup\}/gi, meta.subject)
              .replace(/@user/gi, tag);
          }
          await sock.sendMessage(update.id, { text: teksKeluar, mentions: [p] });
        }
      }
    } catch (e) { console.error('[GROUP EVENT]', e.message); }
  });

  /* ---- PESAN MASUK ---- */
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        /* catat SEBELUM diproses: kalau handler-nya melempar, tetap terbukti
           pesannya sampai. */
        try {
          STATUS_BOT.masuk.total += 1;
          const kunci = Object.keys(msg.message || {});
          STATUS_BOT.masuk.terakhir = {
            jam: new Date().toISOString(),
            jenis: kunci[0] || 'kosong',
            dari: (msg.key && msg.key.remoteJid) || '',
            grup: String((msg.key && msg.key.remoteJid) || '').endsWith('@g.us'),
            dariSaya: !!(msg.key && msg.key.fromMe),
          };
          tulisStatusBot(true);
        } catch (_) {}
        await handleMessage(msg);
      } catch (e) {
        console.error('[HANDLER]', e);
      }
    }
  });
}

/* ---------------- HANDLE PESAN ---------------- */
async function handleMessage(msg) {
  if (!msg.message || msg.key.fromMe) return;
  if (msg.key.remoteJid === 'status@broadcast') return;

  /* ===== SAKELAR HIDUP/MATI (paling awal — sebelum jalur tombol) =====
     Tap tombol dideteksi SEBELUM serialize(); tanpa guard ini, non-owner
     masih bisa memicu perintah lewat tombol walau bot dimatikan.
     Logika di lib/sakelar.js (bisa diaudit terpisah), termasuk nomor asli
     saat pengirim berupa @lid (participantAlt). */
  try {
    if (!require('./lib/sakelar').bolehLanjut({ settings: db.settings(), cfg, key: msg.key })) return;
  } catch (_) {}

  /* =====================================================================
   * TAP TOMBOL — DIDETEKSI DI SINI, DIJALANKAN SETELAH serialize()
   *
   * POLL TIDAK DIPAKAI LAGI sebagai tombol (permintaan pemilik bot). Yang
   * dibaca hanya tombol nativeFlow / daftar (list) / template / legacy.
   *
   * KENAPA DIUBAH (audit tombol, bug hunter):
   * Versi lama langsung MENJALANKAN perintah di sini dengan objek `m` tiruan
   * yang dibuat tangan:
   *
   *     { chat, sender, pushName:'Tombol', isOwner:false, mentions:[], quoted:null,
   *       msg:{message:{}}, raw:null, reply(), react(){} }
   *
   * akibatnya, SETIAP tombol di menu mewarisi kerusakan yang sama:
   *   • isOwner SELALU false  -> tombol fitur owner/premium selalu ditolak
   *   • sender tidak diterjemahkan dari @lid -> pengguna LID dianggap bukan
   *     siapa-siapa (level, ekonomi, premium, syarat grup semuanya meleset)
   *   • raw = null -> perintah yang menghapus pesan / memakai pesan yang
   *     dikutip error ("Cannot read properties of null (reading 'key')")
   *   • jalur poll (sudah dibuang) bahkan tidak mengirim games/tools/ai ->
   *     perintah game & AI error walau saat DIKETIK berfungsi normal
   *   • guard ban / maintenance / hanya-admin / mode grup DILEWATI, jadi
   *     tombol bisa menembus larangan yang berlaku untuk jalur ketik
   *
   * Sekarang keduanya hanya MENCATAT aksi (aksiTombol), lalu setelah
   * serialize() kita tempelkan ke `m` yang asli dan biarkan SATU jalur
   * dispatch yang sama (penegakan, owner, premium, admin grup, sakelar)
   * yang menjalankannya. Penerjemah id ada di lib/tombol-router.js supaya
   * index.js dan tools/audit-tombol.js memakai aturan yang sama.
   * ===================================================================== */
  let aksiTombol = null;

  /* ---- TAP TOMBOL nativeFlow / daftar / template / tombol legacy ---- */
  try {
    const tap = require('./lib/tombol-router').ambilIdTombol(msg.message);
    if (tap) aksiTombol = { jenis: 'tombol', id: tap.id, sumber: tap.jenis };
  } catch (e) {
    console.warn('[TOMBOL] baca id:', String((e && e.message) || e).slice(0, 70));
  }

  /* serialize kini async: dipakai untuk menerjemahkan tag LID -> nomor asli */
  const m = await serialize(sock, msg);

  /* ===== AKSI TOMBOL/POLL DITEMPELKAN KE `m` ASLI =====
     Terjemahan id + penempelan ke `m` ada di lib/tombol-router.js supaya
     index.js dan tools/audit-tombol.js memakai aturan yang SAMA PERSIS
     (bisa diuji tanpa menjalankan bot). */
  if (aksiTombol) {
    const hasilAksi = require('./lib/tombol-router').tempelkanKeM(aksiTombol, m, {
      registry, prefix: cfg.prefix
    });
    if (hasilAksi.jenis === 'perintah') {
      console.log('[TOMBOL] tap "' + String(hasilAksi.teks || hasilAksi.perintah) + '" -> .' + hasilAksi.perintah);
    } else if (hasilAksi.jenis === 'mati') {
      /* Perintah KUSTOM grup (.cmdset) tidak ada di registry, jadi jangan
         langsung dianggap mati: kalau namanya terdaftar sebagai perintah
         kustom, biarkan dispatch yang menjalankannya. */
      try {
        const rK = require('./lib/tombol-router').rute(hasilAksi.id, cfg.prefix);
        const namaK = rK && rK.perintah;
        if (namaK) {
          const gK = m.isGroup ? db.group(m.chat) : null;
          const stK = db.settings();
          const kustomAda = (gK && gK.cmdKustom && gK.cmdKustom[namaK]) ||
            ((stK.cmdKustom || {})[namaK]);
          if (kustomAda) {
            m.command = namaK;
            m.args = rK.args || [];
            m.arg = (rK.args || []).join(' ');
            m.prefix = rK.prefix || cfg.prefix[0];
            console.log('[TOMBOL] tap -> perintah kustom "' + namaK + '"');
          }
        }
      } catch (_) {}
    }
    if (hasilAksi.jenis === 'mati' && !m.command) {
      /* Dulu: bot DIAM TOTAL saat id tombol tak dikenal -> terasa "tombol rusak".
         Sekarang dijelaskan, plus jalan keluarnya. */
      console.warn('[TOMBOL] id tanpa perintah: "' + String(hasilAksi.id || '').slice(0, 60) + '"');
      try {
        await m.reply(
          '⌛ *Tombol ini sudah kedaluwarsa.*\n\n' +
          'Menu sudah diperbarui — buka yang baru:\n' +
          `• *${cfg.prefix[0]}menu* — semua fitur\n` +
          `• *${cfg.prefix[0]}menu <kategori>* — fitur per kategori\n\n` +
          'Kalau tombol ini masih muncul di menu terbaru, laporkan ke owner.'
        );
      } catch (_) {}
      return;
    }
  }

  db.addStat('messages');
  const g = m.isGroup ? db.group(m.chat) : null;
  const settings = db.settings();
  /* ===== SUDO (fitur dari bot lain) =====
     Owner bisa menunjuk nomor lain sebagai "sudo": aksesnya seperti owner.
     Daftar disimpan di settings.sudo lewat .sudo / .delsudo. */
  const sudoList = Array.isArray(settings.sudo) ? settings.sudo : [];
  const nomorKirim = String(m.sender || '').split('@')[0].split(':')[0];
  const ownerMode = isOwner(m.sender, cfg) || m.isOwner || sudoList.includes(nomorKirim);

  /* ===== BAN CHAT =====
     .banchat menutup layanan bot untuk satu grup/nomor. Owner tetap dilayani
     supaya bisa membuka blokir. */
  try {
    const banChat = Array.isArray(settings.banChat) ? settings.banChat : [];
    if (!ownerMode && (banChat.includes(String(m.chat)) || banChat.includes(nomorKirim + '@s.whatsapp.net'))) return;
  } catch (_) {}

  /* ===== SAKELAR HIDUP/MATI BOT (khusus owner, tugas 30) =====
     .mati -> settings.botMati = true  : bot DIAM TOTAL untuk semua orang
              kecuali owner (owner tetap dilayani supaya bisa .hidup).
     .hidup -> settings.botMati = false: normal kembali.
     Guard ini menegakkan lagi SETELAH serialize (m.sender sudah diterjemahkan
     dari LID -> nomor), jadi tetap benar walau guard pertama meleset. */
  if (settings.botMati && !ownerMode) return;

  /* ban check */
  if ((settings.banned || []).includes(m.sender) && !ownerMode) return;

  /* =====================================================================
   * CAPTCHA — PEMERIKSAAN JAWABAN
   * BUG YANG DIPERBAIKI: dulu setelan captcha disimpan tapi tidak pernah
   * diperiksa. Sekarang jawaban member diverifikasi SEBELUM pesannya
   * diproses sebagai perintah. Salah 3x -> ditendang. Lewat 5 menit -> tendang.
   * ===================================================================== */
  if (g && g.captcha && g.captchaSoal && g.captchaSoal[m.sender] !== undefined && !ownerMode && !aksiTombol) {
    const jawabBenar = g.captchaSoal[m.sender];
    const teksJawab = String(m.text || '').trim().replace(/[^0-9]/g, '');
    const umur = Date.now() - (g.captchaAt?.[m.sender] || Date.now());
    /* BUG YANG DIPERBAIKI: urutannya dulu terbalik — jawaban benar diperiksa
       LEBIH DULU, jadi member yang diam 10 menit lalu menjawab benar tetap lolos
       melewati batas 5 menit. Sekarang kedaluwarsa diperiksa paling awal. */
    if (umur > 5 * 60 * 1000) {
      delete g.captchaSoal[m.sender];
      if (g.captchaAt) delete g.captchaAt[m.sender];
      db.save();
      await m.reply('⏳ *Waktu verifikasi habis.*').catch(() => {});
    } else if (teksJawab === String(jawabBenar)) {
      delete g.captchaSoal[m.sender];
      if (g.captchaAt) delete g.captchaAt[m.sender];
      db.save();
      await m.reply('✅ *Verifikasi berhasil!* Selamat bergabung, kamu bisa chat sekarang.').catch(() => {});
    } else {
      // salah -> hitung, 3x keluar
      g.captchaSalah = g.captchaSalah || {};
      g.captchaSalah[m.sender] = (g.captchaSalah[m.sender] || 0) + 1;
      db.save();
      if (g.captchaSalah[m.sender] >= 3) {
        delete g.captchaSalah[m.sender];
        delete g.captchaSoal[m.sender];
        if (g.captchaAt) delete g.captchaAt[m.sender];
        db.save();
        await sock.groupParticipantsUpdate(m.chat, [m.sender], 'remove').catch(() => {});
        await sock.sendMessage(m.chat, { text: `🚪 Verifikasi gagal 3x — @${m.sender.split('@')[0]} dikeluarkan.`, mentions: [m.sender] }).catch(() => {});
      } else {
        await m.reply(`❌ Jawaban salah (${g.captchaSalah[m.sender]}/3). Coba lagi!`).catch(() => {});
      }
    }
    return; // jangan proses sebagai perintah
  }

  /* ---- AUTO-READ / AUTO-TYPING / ANTI-BOT (lib/gatekeeper.js) ---- */
  {
    const gate = require('./lib/gatekeeper');
    const hasil = await gate.praProses(sock, msg, m, g, settings, ownerMode);
    if (hasil.blocked) return;
  }

  /* ---- AUTO-REACT (lib/gatekeeper2.js) ---- */
  { try { await require('./lib/gatekeeper2').autoReaksi(sock, msg, settings); } catch (_) {} }

  /* ---- ANTI-FOTO / ANTI-STIKER / ANTI-TAG ---- */
  if (m.isGroup && g) {
    const mod2 = require('./lib/gatekeeper2');
    const cek = await mod2.moderasi(sock, msg, m, g, ownerMode, settings);
    if (cek.blocked) return;
  }

  /* ---- AFK: lapor saat di-tag, sambut saat kembali ---- */
  try {
    const dAfk = db.load();
    dAfk.afk = dAfk.afk || {};
    // 1) user ini sedang AFK lalu mengirim pesan -> sambut kembali
    if (dAfk.afk[m.sender]) {
      const a = dAfk.afk[m.sender];
      delete dAfk.afk[m.sender];
      db.save();
      const menit = Math.max(1, Math.round((Date.now() - a.sejak) / 60000));
      await sock.sendMessage(m.chat, {
        text: `👋 Selamat datang kembali @${m.sender.split('@')[0]}!
Kamu AFK selama *${menit} menit* (alasan: ${a.alasan}).`,
        mentions: [m.sender]
      }).catch(() => {});
    }
    // 2) ada yang men-tag user AFK -> beri tahu
    /* Tag mentah bisa berupa @lid (angka acak). m.mentions sudah diterjemahkan
       serializer ke nomor telepon; pasangkan dengan versi mentahnya supaya
       pencarian AFK tetap jalan. */
    const pasangan = (m.mentionsMentah || []).map((mentah, i) => ({
      mentah,
      nomor: (m.mentions || [])[i] || mentah
    }));
    const ditag = pasangan
      .filter(x => dAfk.afk[x.nomor] || dAfk.afk[x.mentah])
      .map(x => x.nomor)
      .filter(j => j && !String(j).endsWith('@lid'));
    if (ditag.length) {
      const isi = ditag.map(j => {
        const a = dAfk.afk[j] || dAfk.afk[String(j)];
        const menit = Math.max(1, Math.round((Date.now() - a.sejak) / 60000));
        return `💤 @${String(j).split('@')[0]} sedang AFK (${menit} menit) — alasan: ${a.alasan}`;
      }).join(String.fromCharCode(10));
      await sock.sendMessage(m.chat, { text: isi, mentions: ditag }).catch(() => {});
    }
  } catch (_) {}

  /* ============ MODERASI ============ */
  const mod = require('./lib/moderation');

  // anti-delete: simpan pesan & teruskan yang dihapus / diedit
  if (m.isGroup && g) {
    mod.saveMessage(m);
    const rev = mod.parseRevoke(msg);
    if (rev && g.antidelete && rev.id) {
      const info = mod.getDeleted(rev.chat, rev.id);
      const revoker = String(msg.key.participant || '').split(':')[0];
      if (info && info.text && revoker !== info.sender.split(':')[0]) {
        await sock.sendMessage(rev.chat, {
          text: `👁️ *ANTI-DELETE!*\n\nPesan dari @${info.sender.split('@')[0]} (${info.pushName || '-'}) dihapus oleh @${revoker.split('@')[0]}:\n\n"${info.text}"`,
          mentions: [info.sender, revoker]
        });
      }
    }
    // anti edit pesan
    const edit = mod.parseEdit(msg);
    if (edit && g.antiedit && edit.id) {
      const info = mod.getDeleted(edit.chat, edit.id);
      if (info && info.text && info.text !== edit.newText) {
        await sock.sendMessage(edit.chat, {
          text: `✏️ *ANTI EDIT PESAN!*\n\n@${edit.editor.split('@')[0]} mengedit pesannya:\n\n` +
            `📝 *Sebelum:* "${info.text}"\n\n✏️ *Sesudah:* "${edit.newText}"`,
          mentions: [edit.editor]
        });
      }
    }
  }

  // anti view-once
  if (m.isGroup && g && g.antiviewonce) {
    const inner = mod.unwrapViewOnce(msg.message || {});
    if (inner) {
      try {
        const type = Object.keys(inner).find(k => k.endsWith('Message') && k !== 'messageContextInfo' && k !== 'messageContextInfo');
        const content = inner[type];
        if (content && content.url) {
          const buf = await downloadMediaMessage({ message: inner }, 'buffer', {}, { logger: undefined, reuploadRequest: sock.updateMediaMessage });
          const payload = {};
          if (type === 'imageMessage') payload.image = buf;
          else if (type === 'videoMessage') payload.video = buf;
          else if (type === 'audioMessage') payload.audio = buf;
          else if (type === 'stickerMessage') payload.sticker = buf;
          if (Object.keys(payload).length) {
            await sock.sendMessage(m.chat, {
              ...payload,
              caption: `📸 *ANTI VIEW-ONCE* — dari @${m.sender.split('@')[0]}`,
              mentions: [m.sender]
            }, { quoted: msg });
          }
        }
      } catch (e) { console.error('[VIEWONCE]', e.message); }
    }
  }

  /* ---- ANTI-TOXIC & ANTI-VIRUS (ref: zxcoderid) ---- */
  if (m.isGroup && g) {
    // 1) anti-toxic: hapus pesan kasar
    if (g.antitoxic && !ownerMode && !m.isAdmin) {
      try {
        const KASAR = /\b(anjing|anjg|anjir|bangsat|kontol|memek|ngentot|goblok|tolol|idiot|bego|kampang|bajingan|asu|peler|jancok)\b/i;
        if (m.text && KASAR.test(m.text)) {
          await sock.sendMessage(m.chat, { delete: { remoteJid: m.chat, fromMe: false, id: msg.key.id, participant: msg.key.participant } }).catch(() => {});
          await sock.sendMessage(m.chat, { text: `🚫 Pesan @${m.sender.split('@')[0]} dihapus — kata kasar dilarang!`, mentions: [m.sender] }).catch(() => {});
          return;
        }
      } catch (_) {}
    }
    // 2) anti-virus: hapus file berbahaya
    if (g.antivirus && !ownerMode) {
      try {
        const nama = (msg.message?.documentMessage?.fileName || '').toLowerCase();
        if (/\.(apk|exe|scr|bat|cmd|vbs|msi|jar)$/i.test(nama)) {
          await sock.sendMessage(m.chat, { delete: { remoteJid: m.chat, fromMe: false, id: msg.key.id, participant: msg.key.participant } }).catch(() => {});
          await sock.sendMessage(m.chat, { text: `🛡️ File *${nama}* dihapus otomatis (anti-virus aktif)` }).catch(() => {});
          return;
        }
      } catch (_) {}
    }
  }

  // anti stiker desah
  if (m.isGroup && g && g.antidesah && m.type === 'stickerMessage' && !ownerMode) {
    try {
      const meta = await sock.groupMetadata(m.chat).catch(() => null);
      const isAdmin = !!meta?.participants.find(p => p.id === m.sender)?.admin;
      if (isAdmin) {
        // admin: hanya blokir yang hash-nya ada di blocklist
      } else {
        const buf = await m.download();
        const chk = mod.checkSticker(buf);
        if (chk.block || g.antidesahStrict) {
          await sock.sendMessage(m.chat, { delete: m.key });
          await m.reply(`🚫 *ANTI STIKER DESAH!*\nStiker dari @${m.sender.split('@')[0]} dihapus${chk.reason ? ` (${chk.reason})` : ''}!`,
            { mentions: [m.sender] });
          return;
        }
      }
    } catch (e) { console.error('[ANTIDESAH]', e.message); }
  }

  /* anti-spam */
  if (g && g.antispam) {
    const check = antispam.check(m.sender);
    if (check.muted) return; // diam sementara
    if (check.flood && check.warned) {
      await m.reply('🛡️ *ANTI-SPAM!* Kamu terlalu cepat! Diam 5 menit ya 😅');
      return;
    }
  }

  /* =====================================================================
   * ANTI-LINK (semua jenis) — DIPERBAIKI
   *
   * BUG 1: dulu hanya regex `chat.whatsapp.com`, padahal spammer memakai
   *         t.me, discord.gg, wa.me, dan link grup tanpa protokol.
   * BUG 2: setelan `.antilinkgc` dan `.antilinkwa` ADA di menu dan tersimpan
   *         ke database, tapi TIDAK PERNAH DIBACA index.js -> fitur mati
   *         (owner mengira sudah aktif, spam tetap lolos).
   * ===================================================================== */
  if (g && m.text && (g.antilink || g.antilinkgc || g.antilinkwa)) {
    let kena = false;
    let jenis = '';
    try {
      const metaAl = await sock.groupMetadata(m.chat);
      const adminAl = metaAl.participants.find(x => x.id === m.sender)?.admin;
      if (!adminAl && !m.isOwner) {
        const teksAl = String(m.text);
        // link grup WhatsApp (dengan atau tanpa protokol)
        if ((g.antilink || g.antilinkgc) && /(chat\.whatsapp\.com|wa\.me\/|api\.whatsapp\.com)/i.test(teksAl)) {
          kena = true; jenis = 'Link grup WhatsApp';
        }
        // link saluran WhatsApp
        if (!kena && g.antilinkwa && /whatsapp\.com\/channel/i.test(teksAl)) {
          kena = true; jenis = 'Link saluran WhatsApp';
        }
        // platform lain (spam umum) — hanya kalau antilink atau antilinkgc aktif
        if (!kena && (g.antilink || g.antilinkgc) &&
            /(t\.me\/|telegram\.me\/|telegram\.dog\/|discord\.(gg|com\/invite|me)|bit\.ly\/|tinyurl\.com|cutt\.ly\/|s\.id\/|linktr\.ee\/)/i.test(teksAl)) {
          kena = true; jenis = 'Link luar grup';
        }
        if (kena) {
          await sock.sendMessage(m.chat, { delete: m.key });
          await m.reply(`🔗 *ANTI-LINK!* ${jenis} terdeteksi — pesan dihapus.`);
          return;
        }
      }
    } catch (_) {}
  }

  /* =====================================================================
   * ANTI-FITUR LANJUTAN (commands/grupkit.js)
   * Dulu bot lain punya antilinktt/ig/fb/yt, antiforward, antiporn, antivideo,
   * antiphoto, antivoicechat, antitagadmin, antivirtex … dan bot ini hanya
   * punya antilink biasa. Sekarang setelannya dibaca di sini dan DIPAKSA:
   *   - link per platform + "semua link"
   *   - pesan diteruskan (isForwarded)
   *   - kata porno
   *   - tipe media (video/foto/voice note)
   *   - tag admin & tag status
   *   - file APK/EXE
   *   - automute: grup ditutup 5 menit lalu dibuka lagi (autounmute)
   * ===================================================================== */
  if (m.isGroup && g && antiLanjut && !ownerMode) {
    try {
      const teksA = String(m.text || '');
      const tipeA = String(m.type || '');
      const ctxA = (msg.message && (
        (msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) ||
        (msg.message.imageMessage && msg.message.imageMessage.contextInfo) ||
        (msg.message.videoMessage && msg.message.videoMessage.contextInfo))) || {};
      let kenaA = '', labelA = '';
      const adminA = m.isAdmin;

      const POLA = {
        'link:tt': [/(tiktok\.com|vt\.tiktok|vm\.tiktok)/i, 'Link TikTok'],
        'link:ig': [/(instagram\.com|instagr\.am)/i, 'Link Instagram'],
        'link:fb': [/(facebook\.com|fb\.watch|fb\.me)/i, 'Link Facebook'],
        'link:yt': [/(youtube\.com|youtu\.be)/i, 'Link YouTube'],
        'link:capcut': [/capcut\.com/i, 'Link CapCut'],
        'link:channel': [/whatsapp\.com\/channel/i, 'Link saluran WhatsApp'],
        'link:daget': [/(chat\.whatsapp\.com|wa\.me\/)/i, 'Link grup WhatsApp'],
        'link:all': [/https?:\/\/|www\./i, 'Link']
      };
      const KATA_PORNO = /\b(bokep|porno|sex|seks|nude|telanjang|colmek|ngentot|onlyfans)\b/i;

      for (const [namaA, infoA] of Object.entries(antiLanjut)) {
        if (!g[namaA] || kenaA) continue;
        const jenisA = infoA[1];
        if (jenisA === 'call' || jenisA.startsWith('auto:')) continue;
        if (adminA && jenisA !== 'tipe:ptt') continue;      /* admin bebas, kecuali voice chat */
        if (jenisA.startsWith('link:')) {
          const p2 = POLA[jenisA];
          if (p2 && p2[0].test(teksA)) { kenaA = jenisA; labelA = p2[1]; }
        } else if (jenisA === 'forward') {
          if (ctxA.isForwarded || ctxA.forwardingScore >= 1) { kenaA = jenisA; labelA = 'Pesan diteruskan'; }
        } else if (jenisA === 'kata:porn') {
          if (KATA_PORNO.test(teksA)) { kenaA = jenisA; labelA = 'Kata tidak senonoh'; }
        } else if (jenisA === 'tipe:video') {
          if (tipeA === 'videoMessage') { kenaA = jenisA; labelA = 'Video'; }
        } else if (jenisA === 'tipe:image') {
          if (tipeA === 'imageMessage' || tipeA === 'stickerMessage') { kenaA = jenisA; labelA = 'Foto/stiker'; }
        } else if (jenisA === 'tipe:audio') {
          if (tipeA === 'audioMessage') { kenaA = jenisA; labelA = 'Voice note'; }
        } else if (jenisA === 'tipe:ptt') {
          if (tipeA === 'audioMessage' && msg.message?.audioMessage?.ptt) { kenaA = jenisA; labelA = 'Obrolan suara'; }
        } else if (jenisA === 'file:apk') {
          const namaFile = String(msg.message?.documentMessage?.fileName || '');
          if (/\.(apk|exe|scr|bat|cmd|vbs|msi|jar)$/i.test(namaFile)) { kenaA = jenisA; labelA = 'File ' + namaFile.slice(-4); }
        } else if (jenisA === 'tag:admin') {
          if (m.mentionedJid && m.mentionedJid.length) {
            const meta2 = await sock.groupMetadata(m.chat).catch(() => null);
            const adminIds = (meta2?.participants || []).filter(x => x.admin).map(x => String(x.id).split('@')[0].split(':')[0]);
            if (m.mentionedJid.some(j => adminIds.includes(String(j).split('@')[0].split(':')[0]))) {
              kenaA = jenisA; labelA = 'Tag admin';
            }
          }
        } else if (jenisA === 'tag:status') {
          if (String(ctxA.remoteJid || '') === 'status@broadcast') { kenaA = jenisA; labelA = 'Tag status'; }
        }
      }

      if (kenaA) {
        await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
        await sock.sendMessage(m.chat, {
          text: `🛡️ *${labelA.toUpperCase()} DILARANG*\nPesan dari @${String(m.sender).split('@')[0]} dihapus otomatis.`,
          mentions: [m.sender]
        }).catch(() => {});
        /* automute: tutup grup 5 menit, lalu buka lagi kalau autounmute */
        if (g.automute) {
          try {
            await sock.groupSettingUpdate(m.chat, 'announcement');
            await sock.sendMessage(m.chat, { text: '🔒 Grup ditutup 5 menit karena pelanggaran (automute).' }).catch(() => {});
            if (g.autounmute) {
              setTimeout(() => {
                sock.groupSettingUpdate(m.chat, 'not_announcement')
                  .then(() => sock.sendMessage(m.chat, { text: '🔓 Automute selesai — grup dibuka lagi.' }))
                  .catch(() => {});
              }, 5 * 60 * 1000);
            }
          } catch (_) {}
        }
        return;
      }
    } catch (e) { console.error('[ANTI-LANJUT]', e.message); }
  }

  /* =====================================================================
   * ANTI-BOT — DIPERBAIKI
   * BUG: `.antibot on` menyimpan setelan grup, tapi TIDAK ADA kode yang
   * memeriksa pesan masuk -> fitur mati total. Sekarang ditegakkan:
   * pesan dari akun ber-perangkat "web/desktop" TANPA isi (ciri bot spam)
   * dihapus, dan bila mode kick aktif, anggotanya ditendang.
   * ===================================================================== */
  if (g && g.antibot && m.isGroup && !m.isBot && !ownerMode) {
    try {
      const jidPengirim = m.sender;
      const metaAb = await sock.groupMetadata(m.chat);
      const tagLib = require('./lib/tag');
      const nomorKirim = tagLib.rapikan(jidPengirim);
      const adminAb = metaAb.participants.find(x =>
        x.id === jidPengirim || tagLib.nomorPeserta(x) === nomorKirim)?.admin;
      // jangan pernah menyentuh admin
      if (!adminAb) {
        const device = String(m.device || msg.key?.id || '');
        const ciriBot = m.raw?.message && !m.text && !m.msg?.message &&
                        /web|desktop/i.test(device) && (m.pushName || '').length > 0 &&
                        /bot|^[A-Z]{2,}\s/i.test(String(m.pushName || ''));
        if (ciriBot) {
          await sock.sendMessage(m.chat, { delete: m.key }).catch(() => {});
          if (g.antibotKick) {
            await sock.groupParticipantsUpdate(m.chat, [jidPengirim], 'remove').catch(() => {});
            await sock.sendMessage(m.chat, { text: `🤖 *ANTI-BOT* — akun bot terdeteksi & dikeluarkan.`, mentions: [jidPengirim] }).catch(() => {});
          } else {
            await sock.sendMessage(m.chat, { text: `🤖 *ANTI-BOT* — pesan akun bot dihapus.` }).catch(() => {});
          }
          return;
        }
      }
    } catch (_) {}
  }

  /* Di grup, sapaan otomatis (auto-translate, jawaban katalog bot, kata kunci)
     ikut aturan yang sama dengan agen: hanya kalau bot DI-TAG atau dibalas.
     Tanpa ini bot nyerocos di grup meski agennya sudah dibatasi. */
  const disapaDiGrup = !m.isGroup || agenInti.dipanggilDiGrup(m, cfg);

  /* auto-translate grup */
  if (disapaDiGrup && g && g.autoTranslate && !m.prefix && m.text && m.text.length > 5 && !m.isBot) {
    try {
      const out = await aiLib.translate(m.text, g.autoTranslate);
      if (out && !out.toLowerCase().startsWith(m.text.toLowerCase().slice(0, 15))) {
        await sock.sendMessage(m.chat, {
          text: `🌐 *AUTO-TRANSLATE (${g.autoTranslate.toUpperCase()})*\n@${m.sender.split('@')[0]}: ${out}`,
          mentions: [m.sender]
        });
      }
    } catch (_) {}
  }

  /* auto-sticker */
  if (g && g.autoSticker && /image/.test(m.type) && !m.prefix) {
    try {
      const buf = await m.download();
      const webp = await tools.imageToSticker(buf);
      await sock.sendMessage(m.chat, { sticker: webp }, { quoted: msg });
    } catch (_) {}
  }

  /* XP / Level */
  if (cfg.flags.autoLevel && !m.prefix) {
    const res = level.addChatXp(m.sender, m.pushName);
    if (res?.levelUp) {
      await sock.sendMessage(m.chat, {
        text: `🎉 *LEVEL UP!* 🎉\n\n@${m.sender.split('@')[0]} naik ke *Level ${res.newLevel}!*\n🎁 Bonus: $${res.bonus}\n\nKetik *${cfg.prefix[0]}rank* untuk lihat kartumu! ✨`,
        mentions: [m.sender]
      });
    }
  }

  /* mode public/self (ownerMode sudah dihitung di atas) */
  if (!settings.public && !ownerMode && m.prefix) return;

  /* mute grup */
  if (g && g.mute && !ownerMode && m.prefix) return;

  /* ---- 🎤 VOICE CHAT: kirim VN/audio -> didengar bot -> dibalas AI + VN ---- */
  if (!m.prefix && (m.type === 'audioMessage' || msg.message?.audioMessage || msg.message?.pttMessage)) {
    try {
      const buf = await m.download();
      if (buf && buf.length > 500) {
        // 1) transkripsi (Whisper)
        const teks = await aiLib.sttTranskripsi(buf, 'id');
        if (teks) {
          await sock.sendMessage(m.chat, {
            text: `🎤 *Kamu (voice):* "${teks.slice(0, 300)}"`,
            quoted: msg
          });
          // 2) AI jawab (dengan data live) — owner: tanpa titik/seru
          const jawab = await aiLib.chatAI(teks, { maxTokens: 400, tanpaSimbol: ownerMode });
          await sock.sendMessage(m.chat, { text: jawab }, { quoted: msg });
          // 3) balas voice note juga (bila TTS siap)
          try {
            const vn = await tools.ttsVoiceNote(jawab.slice(0, 250), 'id');
            await sock.sendMessage(m.chat, { audio: vn.buffer, mimetype: vn.mimetype, ptt: true }, { quoted: msg });
          } catch (_) {}
          return;
        }
      }
    } catch (e) { console.error('[VOICECHAT]', e.message.slice(0, 120)); }
    return; // jangan lanjur ke jalur lain
  }

  /* ==================================================================
   * MODE AGEN (ROMBAKAN TOTAL) — dijalankan PALING AWAL.
   *
   * Permintaan pemilik bot: "saya ingin bot saya jadi agent bukan bot biasa".
   * Mulai sekarang SEMUA pesan teks (dengan atau tanpa prefix) masuk ke
   * lib/agen/inti.js — agen memilih alat sendiri (cari web, baca halaman,
   * jalankan kode, tulis/kirim berkas, ingat fakta, jadwalkan pengingat).
   * Alur perintah/menu di bawah TIDAK PERNAH dijalankan pada mode ini.
   * Kembali ke alur lama: AGEN_SAJA=0.
   * ================================================================ */
  /* Voice note: transkrip dulu, lalu diperlakukan sebagai pesan teks agen.
     Tanpa ini, voice note dianggap "tidak ada teks" dan bot diam. */
  if (AGEN_SAJA && !String(m.text || '').trim() && msg.message?.audioMessage) {
    try {
      const buf = await m.download();
      if (buf && buf.length > 500 && typeof aiLib.sttTranskripsi === 'function') {
        const teksSuara = await aiLib.sttTranskripsi(buf, 'id');
        catatMedia('suara', !!teksSuara, { tahap: 'transkrip', ukuran: buf.length, galat: teksSuara ? '' : 'transkrip kosong' });
        if (teksSuara) m.text = String(teksSuara).trim();
      }
      if (!String(m.text || '').trim()) {
        await m.reply('🎤 Rekaman tidak bisa saya dengar (transkripsi belum siap). Coba ketik pesannya, atau isi kunci STT (Groq) di hosting.');
      }
    } catch (e) {
      console.error('[AGEN] transkrip suara gagal:', String((e && e.message) || e).slice(0, 140));
    }
  }

  /* Media yang TIDAK punya jalur sama sekali jangan dibiarkan DIAM: pengguna
     mengira bot rusak. Satu kalimat pendek, dan di grup tetap butuh tag/balasan.
     (Stiker, dokumen, kontak, lokasi, polling sudah punya jalur sendiri di
     blok agen di bawah — lihat lib/agen/media.js.) */
  if (AGEN_SAJA && !m.text && !m.fromMe) {
    const JALUR_KOSONG = ['buttonsMessage', 'listMessage', 'templateMessage', 'interactiveMessage'];
    if (JALUR_KOSONG.includes(String(m.type || '')) && (!m.isGroup || agenInti.dipanggilDiGrup(m, cfg))) {
      await m.reply('Belum bisa kubaca — kirim teks, foto, atau video ya.');
      return;
    }
  }

  /* ---- PERINTAH PEMILIK (kunci & sandi panel) ----
     Dijalankan paling awal supaya bisa dipakai walau otak AI sedang mati. */
  if (ownerMode && !m.isGroup) {
    try {
      const pemilik = require('./lib/perintah-pemilik');
      if (await pemilik.tangani({ teks: m.text, pribadi: true, kirim: kirimUntuk(m, msg) })) return;
    } catch (e) {
      console.error('[PEMILIK] perintah gagal:', String((e && e.message) || e).slice(0, 120));
    }
  }

  /* ---- MENU ---- 
     Dulu `.menu` dibuat dari registry perintah; registry itu kini kosong, jadi
     menu diambil dari DAFTAR ALAT AGEN yang benar-benar ada. Tidak ada baris
     yang menjual fitur yang tidak jalan. */
  {
    const teksMenu = String(m.text || '').trim().toLowerCase();
    const mintaMenu = /^[.!\/#]?(menu|help|bantuan|fitur|kemampuan)$/.test(teksMenu);
    if (mintaMenu && (!m.isGroup || m.prefix || agenInti.dipanggilDiGrup(m, cfg))) {
      /* menu = kartu AIRich (judul, bagian, footer) bila didukung */
      const barisMenu = alatAgen.menuTeks().split('\n').filter((b) => b.trim());
      await kirimKaya(alatAgen.menuTeks(), {
        ke: m.chat, kutip: { quoted: msg },
        paksa: true,
        /* TOMBOL CEPAT. Kartu nativeFlow tanpa tombol tampil seperti teks
           biasa di sebagian HP — pemilik bot melaporkan "masih teks biasa"
           padahal /health.kartu mencatat tingkat 'kartu'. Dua tombol ini yang
           membedakannya, dan ketukannya masuk sebagai pesan teks biasa yang
           sudah bisa dijawab agen. */
        saran: ['apa saja kemampuannya', 'contoh pakai alat'],
        judul: 'KEMAMPUAN ' + String(process.env.BOT_NAME || 'EYANVERS').toUpperCase(),
        bagian: barisMenu,
        kaki: Object.keys(alatAgen.ALAT).length + ' kemampuan · foto, video, dokumen ikut dibaca',
      });
      return;
    }
  }

  if (AGEN_SAJA && agenInti.harusAgen(m, cfg)) {
    /* Di grup pesan yang masuk biasanya berbentuk "@628123 halo" — tag itu
       dibuang dulu supaya AI tidak menganggapnya bagian pertanyaan. */
    const teksAgen = m.isGroup ? (agenInti.tanpaTag(m.text, cfg.botNumber) || '') : String(m.text || '');

    /* ---- FOTO: unduh byte-nya, jangan cuma teks caption ----
       Dulu foto tidak pernah dibaca: tanpa caption pesannya dibuang sebelum
       masuk agen, dan yang bercaption pun hanya teksnya yang dikirim ke model.
       Sekarang gambarnya diunduh (maks AGEN_MAKS_GAMBAR_MB, bawaan 6 MB) dan
       ikut dikirim ke penyedia yang multimodal. AGEN_LIHAT_GAMBAR=0 mematikan. */
    let gambarAgen = null;
    const adaFoto = String(process.env.AGEN_LIHAT_GAMBAR || '1') !== '0';
    const cariMedia = (tipe) => (m.type === tipe ? m : (m.quoted && m.quoted.type === tipe ? m.quoted : null));
    const sumberFoto = adaFoto ? cariMedia('imageMessage') : null;
    const sumberVideo = adaFoto ? cariMedia('videoMessage') : null;
    if (sumberFoto) {
      catatMedia('foto');
      try {
        const isiFoto = await sumberFoto.download();
        const buf = Buffer.isBuffer(isiFoto) ? isiFoto : Buffer.from(isiFoto || []);
        const batas = agenInti.MAKS_GAMBAR_MB * 1024 * 1024;
        if (buf.length > batas) {
          await m.reply('Fotonya ' + (buf.length / 1048576).toFixed(1) + ' MB, terlalu besar untuk kubaca (maks ' + agenInti.MAKS_GAMBAR_MB + ' MB). Kirim versi lebih kecil ya.');
          return;
        }
        if (buf.length) {
          gambarAgen = { data: buf.toString('base64'), mime: sumberFoto.mimetype || m.mimetype || 'image/jpeg' };
          catatMedia('foto-siap', true, { tahap: 'unduh', ukuran: buf.length, mime: gambarAgen.mime });
          console.log('[AGEN] foto diterima: ' + Math.round(buf.length / 1024) + ' KB · ' + gambarAgen.mime);
        }
      } catch (e) {
        catatMedia('foto', false, { tahap: 'unduh', galat: String((e && e.message) || e).slice(0, 120) });
        console.error('[AGEN] gagal mengunduh foto:', String((e && e.message) || e).slice(0, 120));
        await m.reply('Fotonya gagal kuunduh dari WhatsApp. Coba kirim ulang ya.');
        return;
      }
    }

    /* ---- VIDEO: model gambar tidak bisa membuka mp4, jadi dijadikan frame ----
       Dulu video membuat bot benar-benar diam: tidak ada teks untuk dijawab dan
       tidak ada gambar untuk dibaca. Sekarang beberapa frame diambil lewat
       ffmpeg lalu dikirim seperti foto. */
    if (!gambarAgen && sumberVideo) {
      catatMedia('video');
      try {
        const isiVideo = await sumberVideo.download();
        const buf = Buffer.isBuffer(isiVideo) ? isiVideo : Buffer.from(isiVideo || []);
        const batasVideo = Number(process.env.AGEN_MAKS_VIDEO_MB || 24) * 1024 * 1024;
        if (buf.length > batasVideo) {
          await m.reply('Videonya ' + (buf.length / 1048576).toFixed(1) + ' MB, terlalu besar untuk kubaca (maks ' + Number(process.env.AGEN_MAKS_VIDEO_MB || 24) + ' MB). Kirim versi lebih pendek ya.');
          return;
        }
        if (buf.length) {
          const { frames, detik } = await tools.potonganVideo(buf, { jumlah: Math.min(Math.max(Number(process.env.AGEN_FRAME_VIDEO || 3) || 3, 1), 6) });
          if (!frames.length) {
            await m.reply('Videonya tidak bisa kubuka. Coba kirim ulang atau jelaskan dalam teks ya.');
            return;
          }
          gambarAgen = frames.map((f) => ({ data: f.png.toString('base64'), mime: 'image/png' }));
          catatMedia('video-siap', true, { tahap: 'frame', ukuran: buf.length, frame: frames.length, detik });
          console.log('[AGEN] video diterima: ' + Math.round(buf.length / 1024) + ' KB · ' + detik.toFixed(0) + ' dtk · ' + frames.length + ' frame');
        }
      } catch (e) {
        catatMedia('video', false, { tahap: 'unduh', galat: String((e && e.message) || e).slice(0, 120) });
        console.error('[AGEN] gagal membaca video:', String((e && e.message) || e).slice(0, 120));
        await m.reply('Videonya gagal kuunduh dari WhatsApp. Coba kirim ulang atau pakai video lebih pendek ya.');
        return;
      }
    }

    /* ---- STIKER: webp → png, lalu dibaca seperti foto ---- */
    if (!gambarAgen && adaFoto && m.type === 'stickerMessage') {
      try {
        const buf = await m.download();
        const hasilStiker = await mediaAgen.bacaStiker(buf);
        catatMedia('stiker');
        if (hasilStiker.gambar) {
          gambarAgen = hasilStiker.gambar;
          console.log('[AGEN] stiker dibaca sebagai gambar');
        } else console.log('[AGEN] stiker gagal: ' + hasilStiker.alasan);
      } catch (e) {
        console.error('[AGEN] gagal mengunduh stiker:', String((e && e.message) || e).slice(0, 120));
      }
    }

    /* ---- DOKUMEN: teks/PDF/docx/gambar ---- */
    let dokumenAgen = null;
    let teksBerkas = '';
    const sumberDokumen = adaFoto ? cariMedia('documentMessage') : null;
    if (!gambarAgen && !dokumenAgen && sumberDokumen) {
      catatMedia('dokumen');
      try {
        const buf = await sumberDokumen.download();
        const batasDok = Number(process.env.AGEN_MAKS_DOKUMEN_MB || 12) * 1024 * 1024;
        if (buf.length > batasDok) {
          await m.reply('Berkasnya ' + (buf.length / 1048576).toFixed(1) + ' MB, terlalu besar untuk kubaca (maks ' + Number(process.env.AGEN_MAKS_DOKUMEN_MB || 12) + ' MB).');
          return;
        }
        const nama = sumberDokumen.content?.fileName || m.content?.fileName || '';
        const jenis = sumberDokumen.mimetype || m.mimetype || '';
        const hasilDok = mediaAgen.bacaDokumen({ buffer: buf, nama, mime: jenis });
        if (hasilDok.gambar) gambarAgen = hasilDok.gambar;
        else if (hasilDok.dokumen) dokumenAgen = hasilDok.dokumen;
        else if (hasilDok.teks) teksBerkas = 'Isi berkas "' + (nama || 'tanpa nama') + '":\n' + hasilDok.teks;
        else {
          await m.reply('Berkas itu ' + (hasilDok.alasan || 'belum bisa kubaca') + '. Kirim teks, foto, video, atau PDF ya.');
          return;
        }
        catatMedia('dokumen-siap', true, { tahap: 'baca', ukuran: buf.length, mime: jenis });
        console.log('[AGEN] dokumen dibaca: ' + (nama || jenis || 'tanpa nama') + ' · ' + Math.round(buf.length / 1024) + ' KB');
      } catch (e) {
        catatMedia('dokumen', false, { tahap: 'baca', galat: String((e && e.message) || e).slice(0, 120) });
        console.error('[AGEN] gagal membaca dokumen:', String((e && e.message) || e).slice(0, 120));
      }
    }

    /* ---- KONTAK / LOKASI / POLLING: sudah berupa data, jadikan teks ---- */
    const isiPesan = msg.message || {};
    const teksMedia = [mediaAgen.teksKontak(isiPesan), mediaAgen.teksLokasi(isiPesan), mediaAgen.teksPolling(isiPesan)]
      .filter(Boolean).join('\n\n');
    if (teksMedia) catatMedia('teks-media');

    /* Kalau ada media tapi tidak satu pun jalur menghasilkan apa pun, JANGAN
       diam: pengguna tidak bisa membedakan "bot rusak" dari "bot sibuk". */
    const adaMediaMasuk = ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage'].includes(String(m.type || ''));
    if (adaMediaMasuk && !gambarAgen && !dokumenAgen && !teksBerkas && !String(m.text || '').trim()) {
      await m.reply('Pesan itu belum bisa kubaca (media gagal diproses). Coba kirim ulang, atau tulis maksudmu dalam teks ya.');
      return;
    }
    try {
      if (m.chat) sock.sendPresenceUpdate?.('composing', m.chat).catch?.(() => {});
    } catch (_) {}
    try {
      const hasil = await agenInti.tangani({
        pesan: [teksAgen, teksBerkas, teksMedia].filter(Boolean).join('\n\n'),
        gambar: gambarAgen,
        dokumen: dokumenAgen,
        chat: m.chat,
        pengirim: String(m.sender || m.chat || ''),
        kirim: kirimUntuk(m, msg),
        aiLib,
        kolektif,
        ingatan: ingatanAgent,
        ingatanPanjang,
        jadwal: jadwalAgen,
      });
      try {
        const v = aiLib.statusVisi ? aiLib.statusVisi() : null;
        if (v) STATUS_BOT.visi = v.berhasil ? ('ok:' + v.berhasil) : (v.alasan.join(' · ') || '');
      } catch (_) {}
      STATUS_BOT.agenHasil = {
        jam: new Date().toISOString(),
        langkah: hasil.langkah,
        dikirim: !!hasil.dikirim,
        gagalKirim: hasil.gagalKirim || null,
        panjangJawaban: String(hasil.jawaban || '').length,
        /* cuplikan jawaban yang benar-benar dikirim: tanpa ini, "bot menjawab
           apa?" hanya bisa dijawab dari HP pemilik. */
        cuplikan: String(hasil.jawaban || '').slice(0, 140),
        alat: hasil.alatDipakai || [],
      };
      tulisStatusBot(true);
      console.log(`[AGEN] chat=${String(m.chat).split('@')[0]} langkah=${hasil.langkah} alat=${hasil.alatDipakai.join(',') || '-'}`);
    } catch (e) {
      console.error('[AGEN] gagal:', String((e && e.message) || e).slice(0, 200));
      STATUS_BOT.galatAgen = { jam: new Date().toISOString(), pesan: String((e && e.message) || e).slice(0, 200) };
      try {
        await m.reply('⚠️ Agen gagal memproses pesan ini: ' + String((e && e.message) || e).slice(0, 160));
      } catch (_) {}
    }
    return;
  }

  /* ==================================================================
   * SADAR MENU — dijalankan PALING AWAL (sebelum auto-respon & AI agent).
   *
   * Permintaan pemilik bot: "bot masih belum ada kesadaran untuk tahu menu
   * fiturnya". Dulu jalur ini (ada di lib/tag-balas.js) baru jalan SETELAH
   * AI agent grup, jadi di grup ber-`.aiagent on` semua pertanyaan sudah
   * dijawab AI lebih dulu — AI tidak tahu katalog, jawabannya mengarang.
   * Sekarang pertanyaan soal bot dijawab dari data bot (lib/pengetahuan.js).
   * ================================================================ */
  if (disapaDiGrup) try {
    const sudahSadar = await require('./lib/sadar-chat').tangani({
      sock, m, msg, registry: registry, cfg, settings, ownerMode
    });
    if (sudahSadar) return;
  } catch (e) { console.error('[SADAR]', String((e && e.message) || e).slice(0, 110)); }

  /* ---- AUTO-RESPON KATA KUNCI (ref: zxcoderid "Auto-respon kata kunci + media") ---- */
  if (!m.fromMe && disapaDiGrup) {
    try {
      const st = require('./lib/pengaturan');
      if (m.text) st.catatPesan(m.chat, m.sender);
      if (!m.prefix && m.text) {
        const kena = st.cariKata(m.text);
        if (kena) {
          if (kena.media) {
            try { await sock.sendMessage(m.chat, { image: { url: kena.media }, caption: kena.balasan || '' }, { quoted: msg }); }
            catch (_) { await m.reply(kena.balasan || ''); }
          } else {
            await m.reply(kena.balasan);
          }
          return; // sudah dijawab auto-respon
        }
      }
    } catch (e) { console.error('[AUTORESPON]', e.message.slice(0, 100)); }
  }

  /* ---- AI AGENT PER GRUP (ref: zxcoderid "AI Agent per grup") ----
   * Saat owner mengaktifkan .aiagent on di grup ini, SEMUA pesan tanpa prefix
   * dibalas AI otomatis sesuai persona grup. Khusus hasil AI milik OWNER:
   * jawaban dibersihkan dari titik & tanda seru. */
  if (!m.prefix && m.text && !m.fromMe) {
    try {
      const aiOwner = require('./lib/ai-owner');
      const aktifAgent = aiOwner.agentGrup(m.chat);
      if (aktifAgent) {
        // plafon kuota AI harian per grup (ref: zxcoderid "Plafon kuota AI harian")
        const sett = require('./lib/database').settings();
        const batas = (sett.aiKuota || {})[m.chat] || 500;
        sett.aiPakai = sett.aiPakai || {};
        const pakai = sett.aiPakai[m.chat] || 0;
        if (pakai >= batas) {
          return m.reply(`Kuota AI grup ini sudah habis (${pakai}/${batas}). Owner bisa menambah dengan .kuotai <jumlah>`);
        }
        sett.aiPakai[m.chat] = pakai + 1;
        require('./lib/database').save();
        const namaGrup = (g && g.subject) || m.chat.split('@')[0];
        const persona = aiOwner.personaGrup(m.chat);
        const soal = String(m.text).trim();
        if (soal.length >= 2 && !/^[1-9](\s|$)/.test(soal)) {
          await sock.sendMessage(m.chat, { react: { text: '🤖', key: msg.key } }).catch(() => {});
          /* Katalog fitur ikut ditempel ke system prompt: AI agent grup TIDAK
             boleh mengarang fitur yang tidak ada di bot ini. */
          let katalog = '';
          try { katalog = require('./lib/pengetahuan').katalogRingkas(registry); } catch (_) {}
          const jawab = await aiLib.chatAI(soal, {
            system: aiOwner.systemAgent(namaGrup, persona, cfg.botName, katalog),
            maxTokens: 400,
            tanpaSimbol: ownerMode // khusus owner: tanpa titik/seru
          });
          if (jawab) {
            await m.reply((ownerMode ? '' : '') + jawab);
            return; // jangan lanjut ke jalur lain
          }
        }
      }
    } catch (e) { console.error('[AIAGENT]', e.message.slice(0, 120)); }
  }

  /* ---- JALUR ANGKA MENU (tombol WA diblokir -> balas angka) ---- */
  if (!m.prefix && m.text) {
    try {
      const teks = String(m.text).trim();
      // dukung 1 angka (<=9) atau angka 2 digit (10-99) untuk halaman lanjutan
      const mAngka = teks.match(/^(\d{1,2})(?:\s|$)/);
      const mInline = teks.match(/^‹([^‹›]+)›$/);
      if (mAngka) {
        /* ---- PANEL UNO (tombol tanpa poll): balas angka 1..9 ---- */
        try {
          const uno = require('./lib/uno');
          if (uno.adaPanelUno && uno.adaPanelUno(m.chat)) {
            const pilihUno = uno.pilihAngkaUno(m.chat, parseInt(mAngka[1], 10));
            if (pilihUno) {
              m.command = pilihUno.command;
              m.args = pilihUno.args || [];
              m.arg = (pilihUno.args || []).join(' ');
              m.prefix = cfg.prefix[0];
            }
          }
        } catch (_) {}
        const tingkat = menuCore.tingkatMenu ? menuCore.tingkatMenu(m.chat) : null;
        if (!m.command && tingkat) {
          const dipilih = menuCore.pilihAngka(m.chat, parseInt(mAngka[1], 10), m.sender);
          if (dipilih && dipilih.command === '_menuHalaman') {
            // navigasi halaman kategori dari poll (⬅️ / ➡️)
            m.command = 'menu';
            m.args = [String(dipilih.args[1] || ''), String(dipilih.args[0] || '1')].filter(Boolean);
            m.arg = m.args.join(' ');
            m.prefix = cfg.prefix[0];
          } else if (dipilih) {
            m.command = dipilih.command;
            m.args = dipilih.args || [];
            m.arg = (dipilih.args || []).join(' ');
            m.prefix = cfg.prefix[0];
          }
        }
      } else if (mInline) {
        const isi = mInline[1].trim();
        if (isi.startsWith(cfg.prefix[0]) || cfg.prefix.some(x => isi.startsWith(x))) {
          const bagian = isi.replace(/^[.,!#/]/, '').trim().split(/\s+/);
          m.command = bagian[0];
          m.args = bagian.slice(1);
          m.arg = bagian.slice(1).join(' ');
          m.prefix = isi[0];
        }
      }
    } catch (_) { /* biarkan lanjut ke jalur lain */ }
  }

  /* ---- intersepsi game tanpa prefix (interaktif!) ---- */
  const session = games.get(m.chat);
  if (!m.prefix && session && m.text) {
    const first = m.text.trim().split(/\s+/)[0].toLowerCase();
    const bareMap = {
      join: 'join', mulai: 'mulai', hint: 'hint', hasilvote: 'hasilvote',
      stopgame: 'stopgame', endgame: 'stopgame', vote: 'vote', ww: 'ww',
      hasil: 'hasilvote'
    };
    if (bareMap[first]) {
      m.command = bareMap[first];
      m.prefix = '.';
      m.args = m.text.trim().split(/\s+/).slice(1);
      m.arg = m.args.join(' ');
    } else if (session.type === 'ttt' && /^[1-9]$/.test(first)) {
      m.command = 'ttt'; m.args = [first]; m.arg = first; m.prefix = '.';
    } else if (session.type === 'suit' && ['batu', 'gunting', 'kertas'].includes(first)) {
      m.command = 'suit'; m.args = [first]; m.arg = first; m.prefix = '.';
    } else {
      /* jawaban kuis */
      const consumed = await games.checkAnswer(sock, m.chat, m.sender, m.text.trim());
      if (consumed) return;
    }
  }

  /* ==================================================================
   * BALASAN SAAT DI-TAG / DITANYA
   *
   * BUG YANG DIPERBAIKI: dulu blok ini hanya mengirim template statis
   * (.setmention), dan hanya berjalan di japri karena referensi grup
   * sering null. Di grup bot DIAM walau di-tag, dan saat ditanya bot
   * tidak pernah menjawab isi pertanyaannya.
   *
   * Logikanya kini ada di lib/tag-balas.js (bisa diuji terpisah):
   *   di-tag / di-reply + ada pertanyaan -> dijawab AI
   *   di-tag / di-reply tanpa pertanyaan -> salam + menu
   * ================================================================== */
  try {
    const sudah = await require('./lib/tag-balas').tangani({
      sock, m, msg, db, g,
      registry: registry,            /* supaya bisa jawab soal menu tanpa AI */
      aiLib: require('./lib/ai')
    });
    if (sudah) return;                 // sudah dijawab, jangan lanjut jalur lain
  } catch (e) { console.error('[TAG]', String((e && e.message) || e).slice(0, 110)); }

  /* ===== ANTI BADWORD & AUTO-REPLY GRUP (.antibadword / .autoreply) =====
     Dua fitur dari bot lain yang belum ada: kata terlarang per grup (pesan
     dihapus) dan balasan otomatis untuk kata kunci tertentu. */
  if (g && !ownerMode && m.isGroup) {
    try {
      const teksPesan = String(m.text || '').toLowerCase();
      if (g.antibadword && Array.isArray(g.bannedWords) && g.bannedWords.length && teksPesan) {
        const kena = g.bannedWords.find(k => k && teksPesan.includes(String(k).toLowerCase()));
        if (kena) {
          await sock.sendMessage(m.chat, { delete: m.raw.key }).catch(() => {});
          await m.reply(`🚫 Kata *${kena}* dilarang di grup ini (anti badword).`).catch(() => {});
          return;
        }
      }
      if (g.autoReplyAktif && g.autoReply && teksPesan) {
        const kunci = Object.keys(g.autoReply).find(k => teksPesan.includes(k));
        if (kunci) await m.reply(g.autoReply[kunci]).catch(() => {});
      }
    } catch (_) {}
  }

  /* ===== MODE AGENT (tanpa prefix) =====
     Japri: kalimat biasa dijawab AI kolektif (beberapa model sekaligus).
     Grup : hanya kalau AGENT_GRUP=1, karena bot bisa dianggap spam.
     Perintah tanpa titik ("menu", "stiker 2") DIJALANKAN sebagai perintah —
     lib/agent.js yang memutuskan; baris ini tidak mengubah jalur prefix lama. */
  const agentBolehDiSini = !m.isGroup || agenInti.dipanggilDiGrup(m, cfg);
  if (cfg.agent && cfg.agent.aktif && !m.command && String(m.text || '').trim() && agentBolehDiSini) {
    try {
      const hasilAgent = await require('./lib/agent').tangani({
        m, registry, cfg,
        kolektif: require('./lib/kolektif'),
        aiLib,
        ingatan: ingatanAgent,
        kirim: (isi) => m.reply(isi),
      });
      if (hasilAgent.ditangani) return;
    } catch (e) {
      console.error('[AGENT]', String((e && e.message) || e).slice(0, 140));
    }
  }

  /* ---- dispatch command ---- */
  if (m.prefix && m.command) {
    /* ===== PENEGAKAN SETELAN (.banuser & .slowmode) =====
       Permintaan pemilik bot: fitur gelombang 4 harus BENAR-BENAR bekerja.
       Dulu `.banuser` hanya menulis daftar dan `.slowmode on` hanya menyimpan
       angka — tak ada kode yang membacanya. Sekarang diperiksa di sini
       (logikanya di lib/penegakan.js, punya audit sendiri). */
    try {
      const tegak = await require('./lib/penegakan').periksa({ m, db, ownerMode, sock });
      if (tegak.blokir) {
        if (tegak.reaksi) await m.react(tegak.reaksi).catch(() => {});
        if (tegak.hapus && m.raw && m.raw.key) {
          await sock.sendMessage(m.chat, { delete: m.raw.key }).catch(() => {});
        }
        if (tegak.pesan) await m.reply(tegak.pesan).catch(() => {});
        return;
      }
    } catch (e) {
      console.error('[PENEGAKAN]', String((e && e.message) || e).slice(0, 110));
    }

    const cmd = registry.get(m.command);
    if (cmd) {
      /* statistik pemakaian + riwayat (untuk menu .cepat) */
      try {
        db.addStat('cmd:' + cmd.name, 1);
        const uu = db.user(m.sender);
        uu.recent = [cmd.name, ...(uu.recent || [])].slice(0, 10);
        uu.pins = uu.pins || [];
      } catch (_) {}
      /* ===== GAME LAMA DIPENSIUNKAN (Game Center baru) =====
         Game generasi lama ditandai `pensiun` oleh lib/game-center.js.
         Di sini bot MENJELASKAN, tidak menjalankan kode lama. */
      if (cmd.pensiun) {
        const gc = require('./lib/game-center');
        try { await m.react('🗄️'); } catch (_) {}
        return m.reply(gc.pesanPensiun(cmd, (cfg.prefix && cfg.prefix[0]) || '.'));
      }

      if (cmd.owner && !ownerMode) return m.reply('👑 Perintah ini khusus owner!');

      /* ===== FLAG admin / botAdmin — DULU TIDAK PERNAH DIPERIKSA =====
         31 perintah bertanda `admin:true` dan 3 `botAdmin:true`, tapi index.js
         hanya menegakkan daftar nama `adminOnly`. Akibatnya anggota biasa bisa
         memakai .swgc / .setwarn / .nowarn / .approveall / .setintro dsb.
         Logikanya di lib/konteks.js (punya uji sendiri: uji-konteks.js). */
      try {
        const hak = await require('./lib/konteks').cekHakAdmin({ m, sock, cmd, ownerMode });
        if (hak.blokir) return m.reply(hak.pesan);
      } catch (e) {
        console.error('[HAK]', String((e && e.message) || e).slice(0, 110));
      }

      /* ===== MODE PERAWATAN — PENEGAKAN =====
         BUG YANG DIPERBAIKI: `.maintenance on` dulu hanya menyimpan setelan
         (bahkan ke objek yang salah), tanpa satu baris pun yang menegakkannya.
         Sekarang: saat maintenance ON, SEMUA perintah non-owner diblokir
         kecuali `.maintenance off` supaya owner tetap bisa mematikan. */
      if (settings.maintenance && !ownerMode && cmd.name !== 'maintenance') {
        return m.reply('🔧 *MODE PERAWATAN*\n\nBot sedang diperbaiki. Coba lagi nanti ya 🙏');
      }

      /* ===== FIX BUG: MODE "ONLYADMIN" TIDAK PERNAH DIPAKSA =====
         Perintah .onlyadmin menyimpan setelan, tapi tidak ada kode yang
         MEMBACANYA -> fiturnya seakan tidak ada. Sekarang ditegakkan di sini. */
      if (m.isGroup && !ownerMode && !String(cmd.name).startsWith('onlyadmin')) {
        try {
          const d0 = db.load();
          if (d0.onlyAdmin && d0.onlyAdmin[m.chat]) {
            const meta0 = await sock.groupMetadata(m.chat).catch(() => null);
            const admin0 = !!meta0?.participants.find(p => p.id === m.sender)?.admin;
            if (!admin0) return m.reply('🔒 Grup ini dalam *mode hanya-admin*. Hanya admin yang bisa memakai perintah.');
          }
        } catch (_) {}
      }
      if (cmd.group && !m.isGroup) return m.reply('👥 Perintah ini hanya untuk grup!');
      if (cmd.group && m.isGroup) {
        const meta = await sock.groupMetadata(m.chat).catch(() => null);
        const isAdmin = !!meta?.participants.find(p => p.id === m.sender)?.admin;
        /* ===== FIX BUG: 19 PERINTAH GRUP BISA DIJALANKAN ANGGOTA BIASA =====
           Daftar adminOnly hanya memuat 20 nama; `revoke`, `antilinkgc`,
           `pushkontak`, `setelan`, `antidelete`, `antibot`, dst. TIDAK ada di
           sana -> anggota biasa bisa mengubah setelan grup atau mencabut link.
           Sekarang: semua perintah bergrup=true wajib admin, kecuali yang
           memang murni informatif (info/link/list). */
        const adminOnly = ['promote', 'demote', 'kick', 'add', 'hidetag', 'tagall', 'open', 'close',
          'setname', 'setdesc', 'warn', 'delwarn', 'welcome', 'antilink', 'antispam',
          'autotr', 'autosticker', 'mutegrup', 'adzan', 'event',
          'groupinfo', 'revoke', 'antilinkgc', 'antilinkwa', 'setopen', 'setclose',
          'setgoodbye', 'reject', 'onlyadmin', 'antidesah', 'blocksticker',
          'antidelete', 'antiviewonce', 'antiedit', 'setelan', 'setdesk',
          'antibot', 'pushkontak'];
        // perintah grup yang AMAN untuk anggota biasa (hanya membaca data)
        const grupAman = ['linkgc', 'listadmin', 'getbio', 'cekabsen', 'absen', 'piket', 'listpiket'];
        if (m.isGroup && cmd.group && !grupAman.includes(cmd.name) && !isAdmin && !ownerMode) {
          return m.reply('🛡️ Khusus admin grup!');
        }
        if (adminOnly.includes(cmd.name) && !isAdmin && !ownerMode) {
          return m.reply('🛡️ Khusus admin grup!');
        }
      }
      // Command Manager: perintah yang dimatikan owner tidak jalan (kecuali owner)
      try {
        const st = require('./lib/pengaturan');
        st.catatPerintah(m.chat);
        if (!ownerMode && st.commandMatikan(cmd.name)) {
          return m.reply(`🚫 Perintah *${m.prefix}${cmd.name}* sedang dinonaktifkan owner`);
        }
      } catch (_) {}
      db.addStat('commands');
      await m.react('⚡').catch(() => {});
      /* ===== LENGKAPI KONTEKS (bug hunter) =====
         m.isAdmin / m.mentionedJid / m.sock tidak pernah diisi serialize,
         jadi perintah grup yang memeriksa admin SELALU menolak admin dan
         perintah bertarget tag selalu kehilangan target. Lihat lib/konteks.js. */
      try {
        await require('./lib/konteks').lengkapi(m, sock, { sumber: cmd.run });
      } catch (e) {
        console.error('[KONTEKS]', String((e && e.message) || e).slice(0, 110));
      }
      try {
        await cmd.run({ sock, m, args: m.args, arg: m.arg, db, registry, cfg, games, tools, ai: aiLib });
      } catch (e) {
        console.error(`[CMD:${m.command}]`, e);
        /* BIMBINGAN OTOMATIS: dulu user hanya melihat "⚠️ Error: ..." tanpa
           tahu cara pakai yang benar. Sekarang selalu disertai panduan. */
        if (typeof m.bimbing === 'function' && !/ENOENT/.test(e.message)) {
          await m.bimbing(cmd, 'Perintah ini sedang bermasalah').catch(() => {});
        } else {
          const msg = /ENOENT/.test(e.message) && /convert|magick/i.test(e.message)
            ? '⚠️ Fitur ini butuh ImageMagick yang belum terpasang di server. Hubungi owner.'
            : `⚠️ Error: ${e.message}`;
          await m.reply(msg).catch(() => {});
        }
      }
      return;
    }
    /* ===== PERINTAH KUSTOM GRUP (.cmdset) =====
       Admin grup bisa membuat perintah sendiri berisi teks/gambar. Disimpan di
       db.group(chat).cmdKustom supaya tidak bentrok dengan registry pusat. */
    try {
      const kustom = (g && g.cmdKustom && g.cmdKustom[m.command]) ||
        ((db.settings().cmdKustom || {})[m.command]);
      if (kustom) {
        db.addStat('cmd:kustom');
        if (kustom.gambar) return await sock.sendMessage(m.chat, { image: { url: kustom.gambar }, caption: kustom.teks || '' }, { quoted: m.raw });
        return await m.reply(kustom.teks || '(perintah kustom kosong)');
      }
    } catch (_) {}

    // command tidak ditemukan → saran
    if (m.command.length > 2 && !registry.has(m.command)) {
      /* Cari saran yang lebih pintar: awalan sama ATAU kemiripan huruf. */
      const daftar = [...new Set([...registry.values()].map(c => c.name))];
      /* Urutan saran: (1) sama persis, (2) nama yang MENGANDUNG ketikan,
         (3) awalan sama, (4) jarak huruf terdekat. Versi pertama hanya
         memakai awalan 3 huruf sehingga "stiker" disarankan "stickerwm"
         padahal ada "sticker". */
      const tanya = m.command;
      let close = daftar.includes(tanya) ? tanya : null;
      if (!close) {
        /* Semua kandidat dinilai dengan SATU ukuran: jarak huruf. Jangan
           memilih sekadar "namanya mengandung ketikan" karena "tranlate"
           lalu disarankan "tr" — terlalu pendek dan tidak mirip.
           Syarat tambahan: panjang nama tidak boleh jauh berbeda. */
        const kandidat = daftar
          .map(n => ({ n, d: jarakNama(n, tanya) }))
          .filter(x => x.d <= Math.max(2, Math.floor(tanya.length / 2)) &&
                       Math.abs(x.n.length - tanya.length) <= Math.max(2, Math.floor(tanya.length / 2)))
          .sort((a, b) => a.d - b.d || a.n.length - b.n.length);
        if (kandidat.length) close = kandidat[0].n;
      }
      let teks = `❓ Perintah *${m.prefix}${m.command}* tidak ada.`;
      if (close) teks += `\n\n💡 Mungkin maksudmu: *${m.prefix}${close}*\nCara pakai: *${m.prefix}help ${close}*`;
      teks += `\n\n📖 Ketik *${cfg.prefix[0]}menu* untuk semua fitur, atau *${cfg.prefix[0]}bantuan <topik>* untuk panduan.`;
      await m.reply(teks);
    }
    return;
  }
}

/* jarak sederhana antar nama perintah (untuk saran saat salah ketik) */
function jarakNama(a, b) {
  a = String(a); b = String(b);
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/* ---------------- JALANKAN ---------------- */
startBot()
  .then(() => pasangWatchdog())
  .catch(e => {
    console.error('[FATAL]', e);
    /* ANTI-MATI: jangan langsung keluar — coba lagi (proses tetap hidup) */
    setTimeout(() => {
      startBot().then(() => pasangWatchdog()).catch(() => {});
    }, 5000);
  });

process.on('uncaughtException', (e) => console.error('[UNCAUGHT]', e.message));
process.on('unhandledRejection', (e) => console.error('[UNHANDLED]', e?.message || e));
