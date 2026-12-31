'use strict';
/* ============================================================================
 * DIAGNOSA BOT — kenapa bot tidak menjawab chat pribadi?
 *
 *   npm run diagnosa
 *   npm run diagnosa -- --db /jalur/lain/db.json     (periksa berkas data lain)
 *
 * Tidak menyambung ke WhatsApp dan tidak mengubah apa pun: hanya MEMBACA
 * keadaan yang benar-benar dipakai bot saat berjalan, lalu menyebut penyebab
 * yang paling mungkin + langkah perbaikannya.
 *
 * Yang diperiksa:
 *   1. sesi & koneksi  — creds ada? terdaftar? heartbeat terakhir berapa lama?
 *   2. setelan bot     — .mati (botMati), banned, banChat, prefix
 *   3. penjawab AI     — ada kunci model? Hermes hidup?
 *   4. fitur agent     — perintah .hermes tersedia di kode?
 *   5. uji jawab nyata — (dengan --jawab) tanya AI lewat jalur agen yang asli,
 *                        tanpa WhatsApp: memisahkan "WhatsApp belum nyambung"
 *                        dari "AI-nya yang mati"
 *   6. kesimpulan      — BLOCKER (harus diperbaiki) / PERHATIAN (bisa jadi sebab)
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AKAR = path.resolve(__dirname, '..');
const arg = process.argv.slice(2);
const nilaiArg = (nama) => { const i = arg.indexOf(nama); return i >= 0 ? arg[i + 1] : null; };

const cfg = require(path.join(AKAR, 'config.js'));
const { pilihMode, folderSesi, nilaiJejak } = require(path.join(AKAR, 'lib', 'sesi'));

const adaPaket = (n) => { try { require.resolve(n); return true; } catch (_) { return false; } };
const adaBerkas = (p) => { try { return fs.existsSync(p); } catch (_) { return false; } };
const umur = (ms) => {
  if (ms == null) return '?';
  const m = Math.floor(ms / 60000);
  if (m < 1) return `${Math.round(ms / 1000)} dtk`;
  if (m < 60) return `${m} menit`;
  const j = Math.floor(m / 60);
  if (j < 24) return `${j} jam ${m % 60} menit`;
  return `${Math.floor(j / 24)} hari`;
};

const blocker = [];
const perhatian = [];
const ok = [];

(async () => {
  const punyaMongo = adaPaket('mongodb');
  const mode = pilihMode(cfg, punyaMongo);

  console.log('='.repeat(70));
  console.log(' DIAGNOSA BOT — "kenapa chat pribadi saya tidak dijawab?"');
  console.log('='.repeat(70));

  /* ------------------------------ 1. SESI ------------------------------ */
  console.log('\n1) SESI & KONEKSI');
  console.log(`   mode penyimpanan : ${mode}`);
  let creds = null;
  let jejak = null;
  let jumlahDokumen = null;

  try {
    if (mode === 'mongo') {
      const { ambilAdapterMongo } = require(path.join(AKAR, 'lib', 'sesi-mongo'));
      const adapter = await ambilAdapterMongo(cfg.mongoUri, cfg.mongoDb || 'eyanvers', { timeout: cfg.mongoTimeout || 8000 });
      const Baileys = require(path.join(AKAR, 'tools', 'tenang')).requireTenang('@whiskeysockets/baileys');
      const teks = await adapter.ambil('creds');
      if (teks) creds = JSON.parse(teks, Baileys.BufferJSON.reviver);
      const tJejak = await adapter.ambil('jejak');
      if (tJejak) { try { jejak = JSON.parse(tJejak); } catch (_) { /* diabaikan */ } }
      jumlahDokumen = (await adapter.info()).dokumen;
      await adapter.tutup();
      console.log(`   database         : ${cfg.mongoDb || 'eyanvers'} · ${jumlahDokumen} dokumen`);
    } else {
      const folder = folderSesi(cfg);
      const Baileys = require(path.join(AKAR, 'tools', 'tenang')).requireTenang('@whiskeysockets/baileys');
      const fCreds = path.join(folder, 'creds.json');
      if (adaBerkas(fCreds)) creds = JSON.parse(fs.readFileSync(fCreds, 'utf8'), Baileys.BufferJSON.reviver);
      const fJejak = path.join(folder, 'jejak.json');
      if (adaBerkas(fJejak)) { try { jejak = JSON.parse(fs.readFileSync(fJejak, 'utf8')); } catch (_) { /* diabaikan */ } }
      console.log(`   folder sesi      : ${path.resolve(folder)}`);
    }
  } catch (e) {
    blocker.push(`Sesi tidak bisa dibaca: ${e.message}`);
    console.log(`   ✗ gagal membaca sesi: ${e.message}`);
  }

  if (creds?.me?.id) {
    console.log(`   akun tertaut     : ${creds.me.id}${creds.me.name ? ` (${creds.me.name})` : ''}`);
    ok.push('sesi berisi akun WhatsApp (bot pernah pairing)');
  } else {
    blocker.push('Belum ada creds akun — bot belum pernah pairing. Jalankan bot, buka panel, minta kode pairing.');
    console.log('   akun tertaut     : TIDAK ADA');
  }

  const nilai = nilaiJejak(jejak);
  console.log(`   koneksi terakhir : ${nilai.status} — ${nilai.pesan}`);
  if (nilai.status === 'TERHUBUNG') ok.push('heartbeat koneksi segar (bot hidup & tersambung)');
  else if (nilai.status === 'TIDAK PASTI') perhatian.push(`Koneksi tidak terbukti hidup (${nilai.pesan}). Kalau bot tidak menjawab, cek bot benar-benar berjalan.`);
  else if (nilai.status === 'TERPUTUS') blocker.push(`Bot terakhir terputus (${nilai.pesan}). Jalankan ulang bot dan lihat log [CONNECTED].`);

  /* ---------------------------- 2. SETELAN ---------------------------- */
  console.log('\n2) SETELAN TERSIMPAN (menentukan bot mau menjawab atau tidak)');
  const berkasDb = nilaiArg('--db') || cfg.paths.db;
  let setelan = null;
  if (adaBerkas(berkasDb)) {
    try {
      const d = JSON.parse(fs.readFileSync(berkasDb, 'utf8'));
      setelan = d.settings || {};
      console.log(`   berkas data      : ${path.relative(AKAR, berkasDb) || berkasDb}`);
    } catch (e) {
      console.log(`   ✗ berkas data rusak: ${e.message}`);
      perhatian.push('Berkas database bot tidak bisa dibaca — setelan tidak bisa dipastikan.');
    }
  } else {
    console.log(`   berkas data      : belum ada (${berkasDb}) — bot belum pernah berjalan di sini`);
  }

  if (setelan) {
    if (setelan.botMati) {
      blocker.push('Bot sedang DIMATIKAN lewat .mati (settings.botMati = true). Kirim .hidup dari nomor owner.');
      console.log('   status bot       : ⛔ MATI (.mati) — hanya owner yang dilayani');
    } else {
      console.log('   status bot       : hidup');
    }
    const banned = Array.isArray(setelan.banned) ? setelan.banned.length : 0;
    const daftarBanChat = Array.isArray(setelan.banChat) ? setelan.banChat : [];
    const daftarBanNomor = Array.isArray(setelan.banned) ? setelan.banned : [];
    console.log(`   diblokir         : ${daftarBanNomor.length} nomor · ${daftarBanChat.length} chat`);
    /* tampilkan siapa yang diblokir — kalau nomor sendiri ada di sini, bot
       memang diam total untukmu dan tidak ada pesan galat apa pun */
    const samar = (j) => String(j).replace(/@.*/, '').replace(/^(\d{4})\d+(\d{3})$/, '$1…$2');
    if (daftarBanNomor.length) console.log('   nomor diblokir   : ' + daftarBanNomor.slice(0, 6).map(samar).join(', '));
    if (daftarBanChat.length) console.log('   chat diblokir    : ' + daftarBanChat.slice(0, 6).map(samar).join(', '));
    if (banned || daftarBanChat.length) {
      perhatian.push('Ada nomor/chat yang diblokir — untuk mereka bot DIAM TOTAL tanpa balasan apa pun. Cocokkan nomormu dengan daftar di atas (lihat juga .unban / .unbanchat).');
    }
    if (setelan.public === false) {
      /* Aturan nyata di index.js: `if (!settings.public && !ownerMode && m.prefix) return;`
         Artinya: kalau public=false, perintah berprefix dari nomor selain OWNER_NUMBER
         DIABAIKAN TANPA BALASAN APA PUN — inilah penyebab paling sering "tidak ada respon". */
      blocker.push(
        `Mode public = FALSE. Perintah dari nomor selain owner (OWNER_NUMBER=${cfg.ownerNumber || 'kosong'}) ` +
        'diabaikan TANPA balasan (index.js). Kirim .public on dari nomor owner, atau ubah settings.public di database.',
      );
    }
    console.log(`   mode public      : ${setelan.public === false ? 'FALSE (perintah non-owner diabaikan tanpa balasan)' : 'true'}`);
  }

  console.log(`   prefix perintah  : ${JSON.stringify(cfg.prefix)} (tanpa prefix, hanya AI yang menjawab)`);
  console.log(`   nomor pairing    : +${cfg.pairingNumber}`);
  console.log(`   OWNER_NUMBER     : ${cfg.ownerNumber || '(KOSONG — tidak ada yang dianggap owner)'}`);
  if (!cfg.ownerNumber) {
    blocker.push('OWNER_NUMBER kosong: tidak ada nomor yang dianggap owner, jadi .hidup/.public tidak bisa dijalankan siapa pun.');
  } else if (cfg.ownerNumber === cfg.pairingNumber) {
    perhatian.push('OWNER_NUMBER sama dengan nomor bot. Itu bisa dipakai, tapi Anda harus chat dari nomor lain dan nomor itu bukan owner.');
  }

  /* ------------------------- 3. PENJAWAB AI --------------------------- */
  console.log('\n3) PENJAWAB OTOMATIS (kalau chat tanpa perintah, siapa yang menjawab?)');
  const kunci = [
    ['GROQ_API_KEY', 'Groq'],
    ['GEMINI_API_KEY', 'Gemini'],
    ['NVIDIA_API_KEY', 'NVIDIA NIM'],
    ['OPENROUTER_API_KEY', 'OpenRouter'],
    ['MISTRAL_API_KEY', 'Mistral'],
  ].filter(([k]) => (process.env[k] || '').trim().length > 3);
  if (kunci.length) {
    console.log(`   kunci model ada  : ${kunci.map((k) => k[1]).join(', ')}`);
    ok.push('ada kunci model AI — chat biasa bisa dijawab AI');
  } else {
    console.log('   kunci model ada  : TIDAK ADA');
    perhatian.push('Tidak ada kunci API model di .env. Chat tanpa prefix tidak akan dijawab AI (bot hanya menjawab perintah berprefix).');
  }

  let hermesAda = false;
  let versiHermes = '';
  try {
    versiHermes = execFileSync('hermes', ['--version'], { encoding: 'utf8', timeout: 20000, stdio: 'pipe' }).trim().split('\n').slice(-1)[0];
    hermesAda = true;
  } catch (_) { hermesAda = false; }
  console.log(`   aplikasi hermes  : ${hermesAda ? `ada (${versiHermes.slice(0, 40)})` : 'TIDAK ada di PATH'}`);
  console.log(`   HERMES_URL       : ${process.env.HERMES_URL || '(kosong)'}`);
  if (!hermesAda && !process.env.HERMES_URL) {
    perhatian.push('Hermes tidak terpasang dan HERMES_URL kosong. Bot tetap jalan memakai model lain, tapi fitur .hermes tidak akan hidup.');
  }

  /* -------------------------- 4. FITUR AGENT -------------------------- */
  console.log('\n4) FITUR DI MENU');
  const berkasPerintah = adaBerkas(path.join(AKAR, 'commands')) ? fs.readdirSync(path.join(AKAR, 'commands')).filter((f) => f.endsWith('.js')).length : 0;
  console.log(`   berkas perintah  : ${berkasPerintah} di commands/`);
  console.log(`   perintah .hermes : ${adaBerkas(path.join(AKAR, 'commands', 'hermes.js')) ? 'ADA di kode (cek dari WhatsApp: .hermes)' : 'tidak ada'}`);
  console.log('   catatan          : isi menu di WhatsApp berasal dari kode yang SEDANG JALAN, bukan dari repo ini.');
  console.log('                      Kalau menu tidak memuat kategori baru, kemungkinan server masih memakai kode lama.');

  /* ---------------------- 5. UJI JAWAB NYATA (opt-in) ------------------ */
  if (arg.includes('--jawab')) {
    console.log('\n5) UJI JAWAB NYATA (lewat jalur agen, tanpa WhatsApp)');
    const teksUji = (nilaiArg('--jawab') && !String(nilaiArg('--jawab')).startsWith('--'))
      ? String(nilaiArg('--jawab')) : 'halo, kamu siapa?';
    try {
      const aiLib = require(path.join(AKAR, 'lib', 'ai'));
      const kolektif = require(path.join(AKAR, 'lib', 'kolektif'));
      const agent = require(path.join(AKAR, 'lib', 'agent'));
      const siap = kolektif.daftarTersedia(aiLib.penyedia || {});
      console.log('   pertanyaan       : ' + teksUji.slice(0, 60));
      console.log('   penyedia siap    : ' + (siap.slice(0, 6).join(', ') || '(tidak ada)'));
      if (!siap.length) {
        blocker.push('Tidak ada satu pun penyedia AI yang siap — chat biasa tidak akan dijawab.');
      } else {
        const mulai = Date.now();
        let balasan = null;
        await agent.tangani({
          m: { text: teksUji },
          registry: { get: () => null },
          cfg, kolektif, aiLib,
          kirim: (isi) => { balasan = isi; },
        });
        const lama = ((Date.now() - mulai) / 1000).toFixed(1);
        const catatan = kolektif.statusTerakhir ? kolektif.statusTerakhir() : {};
        const ringkas = Object.keys(catatan).map((n) =>
          n + (catatan[n].ok ? ' ok ' + catatan[n].ms + 'ms' : ' GAGAL ' + (catatan[n].alasan || ''))).slice(0, 6);
        console.log('   hasil            : ' + (balasan ? 'ADA BALASAN' : 'TIDAK ADA BALASAN'));
        console.log('   durasi           : ' + lama + ' dtk');
        console.log('   balasan          : ' + String(balasan || '').replace(/\n+/g, ' ').slice(0, 160));
        if (ringkas.length) console.log('   tiap model       : ' + ringkas.join(' | '));
        if (!balasan) {
          blocker.push('AI tidak menghasilkan balasan walau penyedia terdaftar siap — periksa kuota/kunci di .env (lihat baris "tiap model" di atas).');
        } else if (Number(lama) > 12) {
          perhatian.push('AI butuh ' + lama + ' dtk untuk menjawab. Turunkan AGENT_BATAS_MS / AGENT_MAKS_MODEL kalau terasa lama.');
        } else {
          ok.push('AI menjawab lewat jalur agen dalam ' + lama + ' dtk — kalau WhatsApp tetap diam, sebabnya di koneksi/sesi, bukan di AI.');
        }
      }
    } catch (e) {
      console.log('   gagal uji        : ' + String((e && e.message) || e).slice(0, 160));
      perhatian.push('Uji jawab nyata gagal dijalankan: ' + String((e && e.message) || e).slice(0, 100));
    }
  } else {
    console.log('\n5) UJI JAWAB NYATA');
    console.log('   dilewati — jalankan: npm run diagnosa -- --jawab');
    console.log('   (memakai kuota AI sedikit; memisahkan masalah WhatsApp dari masalah AI)');
  }

  /* --------------------------- 6. KESIMPULAN -------------------------- */
  console.log('\n' + '='.repeat(70));
  console.log(' KESIMPULAN');
  console.log('='.repeat(70));
  if (!blocker.length) console.log(' ✓ Tidak ada penghalang besar yang terdeteksi.');
  for (const b of blocker) console.log(` ⛔ BLOCKER  : ${b}`);
  for (const p of perhatian) console.log(` ⚠️  PERHATIAN: ${p}`);
  for (const o of ok) console.log(` ✓ ${o}`);

  console.log('\n LANGKAH CEK CEPAT (dari WhatsApp, kirim ke nomor bot):');
  console.log('   1. .ping          → kalau tidak dijawab, bot tidak tersambung / sedang .mati');
  console.log('   2. .menu          → memakai prefix, bukan chat biasa');
  console.log('   3. .hermes        → status Hermes (owner)');
  console.log('   4. .hidup         → kalau sebelumnya tidak sengaja .mati (owner)');
  console.log('   5. chat biasa     → JAPRI dijawab semua; di GRUP hanya kalau bot di-tag');
  console.log('                       atau dibalas pesannya (AGENT_GRUP_SEMUA=1 = jawab semua)');
  console.log('='.repeat(70));

  process.exit(blocker.length ? 1 : 0);
})();
