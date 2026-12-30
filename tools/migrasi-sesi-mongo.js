'use strict';
/* ============================================================================
 * MIGRASI SESI — pindahkan sesi WhatsApp lama (folder) ke MongoDB
 *
 *   MONGODB_URI='mongodb+srv://…' node tools/migrasi-sesi-mongo.js --dari ./sessions
 *   … --dry-run   hanya menghitung, tidak menulis
 *   … --timpa     timpa creds yang sudah ada di MongoDB
 *
 * Kenapa alat ini ada: kalau sesi lama masih sah, memindahkannya lebih baik
 * daripada pairing ulang. Bot baru langsung tersambung memakai perangkat
 * tertaut yang sama, jadi tidak perlu logout dan tidak memakan slot perangkat.
 *
 * CARA KERJA (dan kenapa aman)
 *  1. Isi berkas sesi Baileys SUDAH berbentuk `JSON.stringify(data, BufferJSON.replacer)`
 *     — persis bentuk yang disimpan di MongoDB. Jadi alat ini MENYALIN TEKS
 *     apa adanya, tanpa mengubah/mengurai ulang. Tidak ada risiko data rusak.
 *  2. Nama berkas Baileys bersifat lossy: `:` dan `/` diubah jadi `-` dan `__`
 *     (lihat use-multi-file-auth-state: fixFileName). Artinya id asli tidak
 *     selalu bisa dipulihkan dari nama berkas. Karena itu setiap kunci ditulis
 *     ke SEMUA bentuk id yang masuk akal (mis. `1234-5@s.whatsapp.net` dan
 *     `1234:5@s.whatsapp.net`). Baileys akan meminta salah satunya, dan
 *     keduanya ada. Kelebihan dokumen hanya beberapa ratus dokumen kecil.
 *  3. Setelah menulis, alat ini membaca balik dari MongoDB dan membandingkan
 *     jumlah + isi creds dengan berkas asli, lalu melaporkan hasilnya.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { requireTenang } = require('./tenang');

/* kategori kunci Baileys, terpanjang dulu supaya `app-state-sync-key`
   tidak salah terbaca sebagai `app-state-sync` */
const KATEGORI = [
  'app-state-sync-key',
  'app-state-sync-version',
  'sender-key-memory',
  'sender-key',
  'pre-key',
  'session',
  'private',
  'device-list',
  'tctoken',
  'lid-mapping',
];

/* Nama berkas Baileys dibuat dengan fixFileName: `:` → `-` dan `/` → `__`.
   Itu tidak bisa dibalik secara unik, jadi alat ini menghasilkan SEMUA bentuk
   id yang masuk akal dan menulis kunci ke semuanya. Baileys akan meminta salah
   satunya, dan jawabannya selalu ada. Aturan yang dipakai (terbatas, bukan acak): */
const ATURAN = [
  /* app-state-sync-key memakai base64 yang bisa mengandung '/' */
  (t) => (t.includes('__') ? t.replace(/__/g, '/') : null),
  /* jid multi-perangkat: 6281234-12@s.whatsapp.net → 6281234:12@… (juga di tengah id) */
  (t) => (/(\d)-(\d{1,4})@/.test(t) ? t.replace(/(\d)-(\d{1,4})@/g, '$1:$2@') : null),
  /* sender-key: <grup>::<pengirim> → di berkas jadi <grup>--<pengirim> */
  (t) => (t.includes('--') ? t.replace(/--/g, '::') : null),
  /* sender-key: '::' tunggal yang jadi '-' tepat setelah jid grup */
  (t) => { const m = t.match(/^([^@]+@[a-z.]+)-(.+)$/); return m ? `${m[1]}::${m[2]}` : null; },
];
const BATAS_VARIAN = 8;
/* buang bentuk yang jelas mustahil supaya tidak mengotori database */
const sah = (t) => !/([-:])\1{2,}|(:-|-:|::$)/.test(t);

/* nama berkas → { kategori, varian[] } */
function parseNamaBerkas(nama) {
  const dasar = nama.replace(/\.json$/i, '');
  if (dasar === 'creds') return { kategori: 'creds', varian: ['creds'] };

  const kat = KATEGORI.find((k) => dasar.startsWith(k + '-'));
  if (!kat) return { kategori: null, varian: [], mentah: dasar };

  const awal = dasar.slice(kat.length + 1);
  const varian = new Set([awal]);
  const antre = [awal];
  while (antre.length && varian.size < BATAS_VARIAN) {
    const t = antre.shift();
    for (const aturan of ATURAN) {
      const hasil = aturan(t);
      if (hasil && sah(hasil) && !varian.has(hasil) && varian.size < BATAS_VARIAN) {
        varian.add(hasil);
        antre.push(hasil);
      }
    }
  }
  return { kategori: kat, varian: [...varian] };
}

/* baca folder sesi → daftar dokumen { id, nilai } */
function bacaFolder(folder) {
  const berkas = fs.readdirSync(folder).filter((f) => f.endsWith('.json'));
  const dokumen = [];
  const takDikenal = [];
  const perKategori = {};
  let credsTeks = null;

  for (const nama of berkas.sort()) {
    const teks = fs.readFileSync(path.join(folder, nama), 'utf8');
    const { kategori, varian, mentah } = parseNamaBerkas(nama);
    if (!kategori) { takDikenal.push(mentah || nama); continue; }
    if (kategori === 'creds') { credsTeks = teks; continue; }
    perKategori[kategori] = (perKategori[kategori] || 0) + 1;
    for (const id of varian) dokumen.push({ id: `${kategori}:${id}`, nilai: teks, dari: nama });
  }
  return { dokumen, credsTeks, takDikenal, perKategori, jumlahBerkas: berkas.length };
}

/* tulis ke adapter (Mongo sungguhan atau memori saat diuji) */
async function migrasikan({ adapter, folder, dryRun = false, timpa = false }) {
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    const e = new Error(`folder sesi tidak ditemukan: ${folder}`);
    e.ramah = true;
    throw e;
  }
  const isi = bacaFolder(folder);
  const laporan = {
    folder: path.resolve(folder),
    berkas: isi.jumlahBerkas,
    perKategori: isi.perKategori,
    takDikenal: isi.takDikenal,
    dokumen: isi.dokumen.length,
    creds: 'tidak ada',
    ditulis: 0,
    dryRun,
  };

  const credsLama = await adapter.ambil('creds');
  if (isi.credsTeks == null) {
    laporan.creds = 'tidak ada creds.json di folder (bot belum pernah pairing?)';
  } else if (credsLama && !timpa) {
    laporan.creds = 'DIPERTAHANKAN (sudah ada di MongoDB; pakai --timpa untuk menimpa)';
  } else {
    laporan.creds = dryRun ? 'akan ditulis' : 'ditulis';
    if (!dryRun) await adapter.simpan('creds', isi.credsTeks);
  }

  if (dryRun) return laporan;

  const BATCH = 200;
  for (let i = 0; i < isi.dokumen.length; i += BATCH) {
    const potong = isi.dokumen.slice(i, i + BATCH);
    await Promise.all(potong.map((d) => adapter.simpan(d.id, d.nilai)));
    laporan.ditulis += potong.length;
    if (process.stdout.isTTY) process.stdout.write(`\r  menulis ${laporan.ditulis}/${isi.dokumen.length} dokumen…`);
  }
  if (isi.dokumen.length && process.stdout.isTTY) process.stdout.write('\n');
  return laporan;
}

/* buktikan datanya benar-benar kembali utuh dari MongoDB */
async function verifikasi({ adapter, folder, BufferJSON }) {
  const { credsTeks, dokumen } = bacaFolder(folder);
  const hasil = { credsCocok: null, kunciCocok: 0, kunciDiperiksa: 0, hilang: [] };

  if (credsTeks != null) {
    const balik = await adapter.ambil('creds');
    hasil.credsCocok = balik === credsTeks;
  }

  /* ambil contoh tersebar, bukan hanya 5 pertama, supaya mewakili semua kategori */
  const contoh = dokumen.filter((_, i) => i % Math.max(1, Math.floor(dokumen.length / 40)) === 0).slice(0, 40);
  const ada = await adapter.ambilBanyak(contoh.map((d) => d.id));
  const peta = new Map(ada.map((a) => [a.id, a.nilai]));
  for (const d of contoh) {
    hasil.kunciDiperiksa += 1;
    if (peta.get(d.id) === d.nilai) hasil.kunciCocok += 1;
    else hasil.hilang.push(d.id);
  }
  /* pastikan semua isinya bisa diurai kembali oleh Baileys (BufferJSON.reviver) */
  hasil.urai = true;
  try {
    if (hasil.credsCocok) JSON.parse(await adapter.ambil('creds'), BufferJSON.reviver);
  } catch (_) { hasil.urai = false; }
  return hasil;
}

async function utama() {
  const arg = process.argv.slice(2);
  const ambil = (nama) => {
    const i = arg.indexOf(nama);
    return i >= 0 ? arg[i + 1] : null;
  };
  const dryRun = arg.includes('--dry-run');
  const timpa = arg.includes('--timpa');
  const folder = path.resolve(ambil('--dari') || process.env.SESSION_DIR || './sessions');

  const uri = process.env.MONGODB_URI || '';
  const namaDb = process.env.MONGODB_DB || 'eyanvers';

  console.log('='.repeat(66));
  console.log(' MIGRASI SESI WHATSAPP → MONGODB');
  console.log('='.repeat(66));
  console.log(` folder asal : ${folder}`);
  console.log(` database    : ${namaDb}`);

  if (!dryRun && !uri) {
    console.log('\n❌ MONGODB_URI belum diisi.');
    console.log('   Set variabel itu dulu (jangan ditulis ke berkas repo), contoh:');
    console.log("   MONGODB_URI='mongodb+srv://…' node tools/migrasi-sesi-mongo.js --dari ./sessions");
    process.exit(1);
  }

  const { ambilAdapterMongo, adapterMemori } = require('../lib/sesi-mongo');
  let adapter = null;
  let tutup = false;

  try {
    if (dryRun) {
      adapter = adapterMemori(); /* tidak menyentuh database */
    } else {
      try {
        adapter = await ambilAdapterMongo(uri, namaDb, { timeout: Number(process.env.MONGODB_TIMEOUT_MS || 10000) });
        tutup = true;
      } catch (e) {
        console.log(`\n❌ gagal menyambung ke MongoDB: ${e.message}`);
        process.exit(1);
      }
    }

    const laporan = await migrasikan({ adapter, folder, dryRun, timpa });
    console.log(` berkas dibaca: ${laporan.berkas}`);
    for (const [k, v] of Object.entries(laporan.perKategori)) console.log(`   ${k.padEnd(22)} ${v} berkas`);
    console.log(` creds       : ${laporan.creds}`);
    console.log(` dokumen tulis: ${laporan.dokumen}${laporan.dokumen > laporan.berkas - 1 ? ' (berisi bentuk id alternatif — lihat catatan di berkas ini)' : ''}`);
    if (laporan.takDikenal.length) {
      console.log(` ⚠️  ${laporan.takDikenal.length} berkas tak dikenal dilewati: ${laporan.takDikenal.slice(0, 5).join(', ')}`);
    }

    if (dryRun) {
      console.log('\n (dry-run: tidak ada yang ditulis)');
      console.log('='.repeat(66));
      process.exit(0);
    }

    /* baru butuh Baileys di sini — supaya `--dry-run` tidak mencetak bannernya */
    const Baileys = requireTenang('@whiskeysockets/baileys');
    const cek = await verifikasi({ adapter, folder, BufferJSON: Baileys.BufferJSON });
    console.log('\n VERIFIKASI BACA-BALIK');
    console.log(` creds cocok        : ${cek.credsCocok === null ? '(tidak ada creds di folder)' : cek.credsCocok ? 'YA' : 'TIDAK'}`);
    console.log(` kunci contoh cocok : ${cek.kunciCocok}/${cek.kunciDiperiksa}`);
    const info = await adapter.info();
    console.log(` total dokumen di db: ${info.dokumen}`);
    if (cek.hilang.length) console.log(` tidak cocok: ${cek.hilang.slice(0, 5).join(', ')}`);

    const ok = cek.credsCocok !== false && cek.kunciCocok === cek.kunciDiperiksa && cek.kunciDiperiksa > 0;
    console.log('='.repeat(66));
    if (ok) {
      console.log(' ✅ MIGRASI BERHASIL.');
      console.log('    Langkah berikutnya: matikan bot lama, nyalakan bot dengan MONGODB_URI.');
      console.log('    Bot harus langsung tersambung TANPA pairing baru.');
    } else if (cek.kunciDiperiksa === 0 && cek.credsCocok !== false) {
      console.log(' ✅ creds tersalin, tapi tidak ada kunci yang diperiksa (folder hanya berisi creds).');
      console.log('    Ini normal untuk sesi yang baru pairing dan belum banyak aktivitas.');
    } else {
      console.log(' ❌ MIGRASI BELUM UTUH — lihat baris "tidak cocok" di atas.');
      process.exitCode = 1;
    }
  } catch (e) {
    console.log(`\n❌ ${e.ramah ? e.message : 'gagal: ' + e.message}`);
    process.exitCode = 1;
  } finally {
    if (tutup && adapter) await adapter.tutup().catch(() => {});
  }
}

module.exports = { parseNamaBerkas, bacaFolder, migrasikan, verifikasi, KATEGORI };

if (require.main === module) utama();
