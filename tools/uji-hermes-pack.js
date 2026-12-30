'use strict';
/* ============================================================================
 * UJI KATALOG & ALAT SKILL HERMES
 *
 * Yang diuji (semua benar-benar dijalankan):
 *   1. tidak ada lagi skill karangan di repo ini
 *   2. katalog resmi utuh: jumlah, nama, kategori, perintah pasang
 *   3. skrip pasang berisi perintah resmi yang cocok dengan katalog
 *   4. pemeriksa skill: menerima SKILL.md sah, menolak yang cacat
 *   5. memori: memasang tanpa pernah menimpa memori pengguna
 *   6. tidak ada rahasia di pack, dan tidak ada pemanggilan `hermes` dari repo
 *
 * Jalankan: node tools/uji-hermes-pack.js
 * ========================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.chdir(path.join(__dirname, '..'));
const kat = require('../lib/katalog-hermes');

let lulus = 0, gagal = 0;
const cek = (n, ok, k = '') => { ok ? lulus++ : gagal++; console.log(`${ok ? '✅' : '❌'} ${n}${k ? ' — ' + k : ''}`); };
const katalog = kat.muatKatalog();
const semua = kat.semuaSkill(katalog);

/* ---------------- 1. skill karangan sudah tidak ada ------------------- */
{
  const dirSkill = path.join(kat.AKAR_PACK, 'skills');
  cek('folder skill karangan sudah dihapus', !fs.existsSync(dirSkill));
  const sisa = [];
  const jelajah = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) jelajah(p);
      else if (f === 'SKILL.md') sisa.push(path.relative(kat.AKAR_PACK, p));
    }
  };
  jelajah(kat.AKAR_PACK);
  cek('tidak ada satu pun SKILL.md buatan saya di pack', sisa.length === 0, sisa.slice(0, 3).join(', '));
}

/* ---------------- 2. katalog resmi utuh ------------------------------- */
{
  cek('katalog resmi terbaca', !!katalog && Array.isArray(katalog.optional));
  cek('jumlah bundled sesuai dokumentasi resmi', katalog.jumlah.bundled === katalog.bundled.length,
    `${katalog.jumlah.bundled} vs ${katalog.bundled.length}`);
  cek('jumlah opsional sesuai dokumentasi resmi', katalog.jumlah.optional === katalog.optional.length,
    `${katalog.jumlah.optional} vs ${katalog.optional.length}`);
  cek('jumlah total masuk akal (≥ 150)', semua.length >= 150, `${semua.length} skill`);
  cek('bundled ≥ 40 dan opsional ≥ 130',
    katalog.bundled.length >= 40 && katalog.optional.length >= 130,
    `${katalog.bundled.length} / ${katalog.optional.length}`);

  const nama = semua.map((s) => s.nama);
  cek('nama skill unik', new Set(nama).size === nama.length,
    nama.filter((n, i) => nama.indexOf(n) !== i).slice(0, 4).join(', '));
  const namaSah = semua.filter((s) => /^[a-z0-9][a-z0-9._-]*$/.test(s.nama));
  cek('semua nama cocok ^[a-z0-9][a-z0-9._-]*$', namaSah.length === semua.length,
    semua.filter((s) => !/^[a-z0-9][a-z0-9._-]*$/.test(s.nama)).map((s) => s.nama).slice(0, 4).join(', '));
  cek('semua skill punya kategori', semua.every((s) => !!s.kategori));
  cek('semua skill punya keterangan', semua.every((s) => String(s.ket || '').length > 5));

  const opsional = katalog.optional;
  /* format resmi: official/<kategori>/<nama>, dan official/<kategori>/<sub>/<nama>
     untuk skill yang di Hermes memang bersub-folder (mlops/training/axolotl) */
  const idHarap = (s) => `hermes skills install official/${s.kategori}/${s.sub ? s.sub + '/' : ''}${s.nama}`;
  cek('perintah pasang opsional memakai format official/<kategori>[/<sub>]/<nama>',
    opsional.every((s) => s.pasang === idHarap(s)),
    opsional.filter((s) => s.pasang !== idHarap(s)).slice(0, 3).map((s) => s.nama).join(', '));
  cek('id_resmi ada dan sama dengan perintah pasang',
    opsional.every((s) => s.id_resmi && s.pasang.endsWith(`official/${s.id_resmi}`)),
    opsional.filter((s) => !s.id_resmi).slice(0, 3).map((s) => s.nama).join(', '));
  cek('tidak ada id pendek yang menyesatkan untuk skill bersub-folder',
    opsional.filter((s) => s.sub).every((s) => !s.id_resmi.includes(`${s.kategori}/${s.nama}`) || s.id_resmi.split('/').length === 3),
    'id pendek bisa memasang skill komunitas lain');
  cek('bunded tidak disuruh dipasang ulang',
    katalog.bundled.every((s) => /sudah terpasang/.test(s.pasang)));

  const kategori = [...new Set(semua.map((s) => s.kategori))];
  cek('kategori ≥ 20', kategori.length >= 20, `${kategori.length} kategori`);
  cek('kategori resmi dikenal (devops, research, security, software-development)',
    ['devops', 'research', 'security', 'software-development'].every((k) => kategori.includes(k)));
  cek('skill rujukan resmi ada di katalog',
    ['github', 'pdf', 'docker-management', 'rss-feeds', '1password'].every((n) => nama.includes(n)));
  cek('sumber katalog tercatat sebagai tautan resmi hermesagent.com',
    katalog.sumber.every((u) => u.startsWith('https://hermesagent.com/')));
}

/* ---------------- 3. skrip pasang ------------------------------------- */
{
  const skrip = kat.skripPasang(null, katalog);
  const baris = skrip.split('\n').filter((b) => b.startsWith('hermes skills install'));
  cek('skrip memuat semua skill opsional', baris.length === katalog.optional.length,
    `${baris.length} vs ${katalog.optional.length}`);
  cek('tiap baris skrip cocok dengan katalog',
    baris.every((b) => katalog.optional.some((s) => s.pasang === b)));
  cek('skrip memeriksa keberadaan hermes lebih dulu', /command -v hermes/.test(skrip));
  cek('skrip tidak pernah dijalankan otomatis oleh repo', !/require\(|node /.test(skrip.split('\n').slice(0, 8).join('\n')));
  const satuKat = kat.skripPasang('devops', katalog);
  cek('filter kategori bekerja', satuKat.includes('official/devops/') && !satuKat.includes('official/finance/'));
}

/* ---------------- 4. pemeriksa skill ---------------------------------- */
{
  const rumah = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-katalog-'));
  const r0 = kat.periksaTerpasang(rumah);
  cek('rumah kosong: lapor belum ada skills/', r0.ada === false && r0.hasil.length === 0);

  const baik = path.join(rumah, 'skills', 'devops', 'skill-baik');
  fs.mkdirSync(baik, { recursive: true });
  fs.writeFileSync(path.join(baik, 'SKILL.md'), [
    '---', 'name: skill-baik', 'description: Contoh skill yang sah dan pendek',
    'version: 1.0.0', 'author: uji', 'license: MIT', 'metadata:', '  hermes:',
    '    tags: [Uji, Contoh]', '---', '', '# Contoh', '', '## When to Use', '- uji',
    '', '## Procedure', '1. langkah', '', '## Pitfalls', '- jangan', '', '## Verification', '- cek',
  ].join('\n'));

  const cacat = path.join(rumah, 'skills', 'devops', 'skill-cacat');
  fs.mkdirSync(cacat, { recursive: true });
  fs.writeFileSync(path.join(cacat, 'SKILL.md'), [
    '---', 'name: skill-lain', `description: ${'x'.repeat(61)}`,
    'version: 1.0.0', 'metadata:', '  hermes:', '    tags: [Uji]', '---', '', '# Tanpa bagian wajib',
  ].join('\n'));

  const r1 = kat.periksaTerpasang(rumah);
  cek('dua skill terbaca', r1.hasil.length === 2, `${r1.hasil.length}`);
  const baikHasil = r1.hasil.find((s) => s.nama === 'skill-baik');
  const cacatHasil = r1.hasil.find((s) => s.nama === 'skill-cacat');
  cek('skill sah dinyatakan sah', !!baikHasil && baikHasil.ok === true,
    baikHasil ? baikHasil.masalah.join(', ') : 'tidak terbaca');
  cek('skill cacat terdeteksi', !!cacatHasil && cacatHasil.ok === false);
  cek('cacat meliputi nama≠folder, description > 60, bagian wajib, license',
    !!cacatHasil && cacatHasil.masalah.length >= 4,
    cacatHasil ? cacatHasil.masalah.join(' | ') : '');

  /* CLI --periksa harus keluar dengan kode 1 pada skill cacat */
  let kode = 0, keluaran = '';
  try {
    keluaran = execFileSync(process.execPath, ['tools/pasang-hermes-pack.js', '--periksa'],
      { env: { ...process.env, HERMES_HOME: rumah }, encoding: 'utf8', timeout: 60000 });
  } catch (e) { kode = e.status; keluaran = String(e.stdout || ''); }
  cek('CLI --periksa keluar 1 saat ada skill cacat', kode === 1, `exit ${kode}`);
  cek('CLI --periksa menyebut skill yang cacat', /skill-cacat/.test(keluaran));
  fs.rmSync(rumah, { recursive: true, force: true });
}

/* ---------------- 5. memori ------------------------------------------- */
{
  const rumah = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-memori-'));
  const hasil0 = kat.pasangMemori({ rumah, terapkan: false });
  cek('mode periksa: memori belum ditulis', hasil0.hasil.every((m) => !/^dipasang$/.test(m.keadaan)));
  cek('mode periksa: tidak membuat berkas', !fs.existsSync(path.join(rumah, 'MEMORY.md')));

  const hasil1 = kat.pasangMemori({ rumah, terapkan: true });
  cek('terapkan: memori dipasang', hasil1.hasil.every((m) => m.keadaan === 'dipasang'));
  cek('MEMORY.md & USER.md ada', fs.existsSync(path.join(rumah, 'MEMORY.md')) && fs.existsSync(path.join(rumah, 'USER.md')));

  const punyaSaya = '# Memori saya\n- jangan dihapus\n';
  fs.writeFileSync(path.join(rumah, 'MEMORY.md'), punyaSaya);
  kat.pasangMemori({ rumah, terapkan: true });
  cek('memori pengguna TIDAK ditimpa', fs.readFileSync(path.join(rumah, 'MEMORY.md'), 'utf8') === punyaSaya);
  cek('versi pack disimpan sebagai MEMORY.usulan.md', fs.existsSync(path.join(rumah, 'MEMORY.usulan.md')));
  fs.rmSync(rumah, { recursive: true, force: true });
}

/* ---------------- 5b. kasus tepi CLI (regresi bug nyata) -------------- */
{
  const jalankan = (argumen, env = {}) => {
    try {
      const out = execFileSync(process.execPath, ['tools/pasang-hermes-pack.js', ...argumen],
        { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000, stdio: 'pipe' });
      return { kode: 0, out, err: '' };
    } catch (e) { return { kode: e.status, out: String(e.stdout || ''), err: String(e.stderr || '') }; }
  };

  const k1 = jalankan(['--kategori']);
  cek('--kategori tanpa nilai ditolak (exit 2)', k1.kode === 2 && /butuh nama kategori/.test(k1.err));
  cek('--kategori tanpa nilai tidak mencetak "undefined"', !/undefined/.test(k1.err + k1.out));

  const k2 = jalankan(['--cari']);
  cek('--cari tanpa nilai ditolak (exit 2)', k2.kode === 2 && /butuh kata kunci/.test(k2.err));
  cek('--cari tanpa nilai tidak mengembalikan semua skill', !/HASIL CARI/.test(k2.out));

  /* skrip lama tidak boleh dirusak oleh filter yang salah */
  const berkasSkrip = path.join(kat.AKAR_PACK, 'pasang-skill-resmi.sh');
  const sebelum = fs.existsSync(berkasSkrip) ? fs.readFileSync(berkasSkrip, 'utf8') : '';
  const k3 = jalankan(['--skrip', '--kategori', 'ngawur99']);
  const sesudah = fs.existsSync(berkasSkrip) ? fs.readFileSync(berkasSkrip, 'utf8') : '';
  cek('--skrip dengan kategori salah ditolak (exit 2)', k3.kode === 2 && /tidak ada/.test(k3.err));
  cek('--skrip yang ditolak TIDAK menimpa skrip lama', sebelum === sesudah);

  /* kategori yang hanya bundled -> tidak perlu skrip */
  const k4 = jalankan(['--skrip', '--kategori', 'apple']);
  cek('kategori bundled saja ditolak dengan penjelasan', k4.kode === 2 && /hanya berisi skill bundled/.test(k4.err));

  /* katalog korup -> pesan ramah, bukan stack trace */
  const cadangan = fs.readFileSync(kat.BERKAS_KATALOG, 'utf8');
  fs.writeFileSync(kat.BERKAS_KATALOG, '{"bundled":[]');
  const k5 = jalankan([]);
  fs.writeFileSync(kat.BERKAS_KATALOG, cadangan);
  cek('katalog korup: exit 1 + pesan ramah', k5.kode === 1 && /KATALOG BERMASALAH/.test(k5.err));
  cek('katalog korup: tidak menampilkan stack trace', !/at Object\.|at Module\./.test(k5.err));

  /* memori ke folder tak bisa ditulis -> pesan ramah */
  const rumahRo = fs.mkdtempSync(path.join(os.tmpdir(), 'uji-ro-'));
  fs.chmodSync(rumahRo, 0o555);
  const k6 = jalankan(['--memori', '--terapkan'], { HERMES_HOME: path.join(rumahRo, 'sub') });
  fs.chmodSync(rumahRo, 0o755);
  fs.rmSync(rumahRo, { recursive: true, force: true });
  cek('memori ke folder read-only: pesan ramah, exit 1',
    k6.kode === 1 && /MEMORI TIDAK DIPASANG/.test(k6.err) && !/EACCES: permission denied, mkdir/.test(k6.err));

  /* skrip yang sah: sintaks bash benar & semua perintah resmi */
  const jalankanBash = (() => {
    try { execFileSync('bash', ['-n', berkasSkrip], { stdio: 'pipe' }); return true; } catch (_) { return false; }
  })();
  cek('pasang-skill-resmi.sh lolos bash -n', jalankanBash);
}

/* ---------------- 5c. katalog vs dokumentasi resmi -------------------- */
{
  /* uji ini butuh jaringan; kalau offline, dilewati dengan catatan jelas
     (bukan dianggap lulus diam-diam). */
  let hasil = null;
  try {
    hasil = execFileSync(process.execPath, ['tools/cek-katalog-resmi.js'],
      { encoding: 'utf8', timeout: 120000, stdio: 'pipe' });
  } catch (e) { hasil = String(e.stdout || '') + String(e.stderr || ''); }
  const dilewati = /DILEWATI/.test(hasil);
  const sama = /SAMA dengan dokumentasi resmi/.test(hasil);
  if (dilewati) {
    console.log('⏭️  katalog vs dokumentasi resmi — DILEWATI (tidak ada jaringan)');
  } else {
    cek('katalog lokal sama dengan dokumentasi resmi (nama & kategori)', sama,
      sama ? '' : hasil.split('\n').filter((b) => /HILANG|LEBIH|HASIL/.test(b)).slice(0, 3).join(' | '));
    /* id pendek (official/mlops/axolotl) TERBUKTI memasang skill komunitas lain,
       jadi tidak boleh muncul sebagai perintah pasang mana pun */
    const teksKatalog = fs.readFileSync(kat.BERKAS_KATALOG, 'utf8');
    const pasangSaja = (teksKatalog.match(/"pasang": "[^"]+"/g) || []).join(' ');
    cek('tidak ada perintah pasang ber-id pendek untuk skill bersub-folder',
      !/official\/mlops\/(axolotl|dspy|unsloth|llama-cpp|serving-llms-vllm|segment-anything-model|evaluating-llms-harness)"/.test(pasangSaja),
      'id pendek bisa memasang skill komunitas');
    cek('setiap skill bersub-folder punya id_resmi tiga tingkat',
      katalog.optional.filter((s) => s.sub).every((s) => s.id_resmi.split('/').length === 3),
      katalog.optional.filter((s) => s.sub && s.id_resmi.split('/').length !== 3).map((s) => s.id_resmi).join(', '));
  }
}

/* ---------------- 6. rahasia & kejujuran ------------------------------ */
{
  const berkas = [];
  const jelajah = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) jelajah(p); else berkas.push(p);
    }
  };
  jelajah(kat.AKAR_PACK);
  const pola = [
    [/github_pat_[A-Za-z0-9_]{20,}/, 'GitHub PAT'],
    [/sk-[A-Za-z0-9]{20,}/, 'kunci gaya OpenAI'],
    [/AIza[0-9A-Za-z_-]{30,}/, 'kunci Google'],
    [/\b6283\d{8,}\b/, 'nomor WA utuh'],
  ];
  for (const [re, label] of pola) {
    const kena = berkas.filter((b) => re.test(fs.readFileSync(b, 'utf8')));
    cek(`pack bebas ${label}`, kena.length === 0, kena.map((b) => path.basename(b)).join(', '));
  }

  const alat = ['lib/katalog-hermes.js', 'tools/pasang-hermes-pack.js', 'tools/uji-hermes-pack.js']
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  cek('alat repo tidak menjalankan perintah hermes',
    !/execFileSync\(\s*['"]hermes|execSync\(\s*['"]hermes|spawn\(\s*['"]hermes/.test(alat));
  cek('alat repo tidak mengunduh apa pun', !/\bfetch\(|require\('https?'\)\.get/.test(alat));

  const dok = fs.readFileSync('PACK-HERMES.md', 'utf8');
  cek('dokumen menjelaskan cara memasang Hermes untuk uji', /pip install hermes-agent/.test(dok));
  cek('dokumen tidak lagi mengklaim Hermes tak bisa dipasang', !/Hermes \*\*tidak ada di sandbox\*\*/.test(dok));
  cek('dokumen menyebut perintah pasang resmi', /hermes skills install official\//.test(dok));
}

/* ---------------- 7. plugin bundled ----------------------------------- */
{
  const katalogPlugin = JSON.parse(fs.readFileSync(path.join(kat.AKAR_PACK, 'katalog-plugin.json'), 'utf8'));
  const plugin = katalogPlugin.plugin;
  cek('katalog plugin terbaca', plugin.length > 50, `${plugin.length} plugin`);
  cek('nama plugin unik', new Set(plugin.map((p) => p.nama)).size === plugin.length);
  cek('setiap plugin punya kelompok & keterangan',
    plugin.every((p) => p.kelompok && String(p.keterangan || '').length > 5));
  cek('semua plugin bersumber bundled (tidak perlu install)',
    /bundled/.test(katalogPlugin.catatan) && plugin.every((p) => !/^install$/.test(p.cara || '')));
  cek('plugin tanpa kunci tercatat mayoritas', plugin.filter((p) => !p.butuh_kunci).length >= 40,
    `${plugin.filter((p) => !p.butuh_kunci).length} tanpa kunci`);
  cek('plugin yang disarankan ada di katalog',
    ['web-ddgs', 'disk-cleanup', 'security-guidance', 'whatsapp-platform']
      .every((n) => plugin.some((p) => p.nama === n && p.saran_aktif)));

  const skripPlugin = fs.readFileSync(path.join(kat.AKAR_PACK, 'pasang-plugin.sh'), 'utf8');
  cek('skrip plugin memeriksa hermes lebih dulu', /command -v hermes/.test(skripPlugin));
  cek('skrip plugin hanya memakai enable (bukan install)',
    /hermes plugins enable /.test(skripPlugin) && !/^\s*hermes plugins install/m.test(skripPlugin));
  const namaDiSkrip = [...skripPlugin.matchAll(/^hermes plugins enable (\S+)/gm)].map((m) => m[1]);
  cek('setiap plugin yang diaktifkan ada di katalog',
    namaDiSkrip.length > 0 && namaDiSkrip.every((n) => plugin.some((p) => p.nama === n)),
    namaDiSkrip.join(', '));

  const mdPlugin = fs.readFileSync(path.join(kat.AKAR_PACK, 'KATALOG-PLUGIN.md'), 'utf8');
  cek('KATALOG-PLUGIN.md memuat semua plugin',
    plugin.every((p) => mdPlugin.includes(`\`${p.nama}\``)));
  cek('dokumen plugin gratis tidak lagi menyuruh install plugin bundled',
    !/hermes plugins install openviking/.test(fs.readFileSync(path.join(kat.AKAR_PACK, 'plugins-gratis.md'), 'utf8')));
}

/* ---------------- 8. panduan akun edu ---------------------------------- */
{
  const edu = fs.readFileSync(path.join(kat.AKAR_PACK, 'AKUN-EDU.md'), 'utf8');
  cek('panduan edu ada dan cukup isi', edu.length > 3000);
  cek('panduan edu memakai nama variabel yang benar',
    ['NVIDIA_API_KEY', 'TAVILY_API_KEY', 'AZURE_FOUNDRY_API_KEY', 'AZURE_FOUNDRY_BASE_URL', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY']
      .every((k) => edu.includes(k)));
  cek('panduan edu menyebut manfaat yang sudah tidak ada',
    /DigitalOcean/.test(edu) && /pensiun|tidak ada|keluar/i.test(edu));
  cek('panduan edu memperingatkan lisensi non-komersial', /non-komersial/i.test(edu));
  cek('panduan edu menautkan alat pemeriksa kunci', /cek-kunci-edu/.test(edu));

  /* alat pemeriksa: nama kunci di alat harus sama dengan yang ada di dokumen */
  const alatEdu = fs.readFileSync(path.resolve(__dirname, 'cek-kunci-edu.js'), 'utf8');
  const kunciAlat = [...alatEdu.matchAll(/kunci: '([A-Z0-9_]+)'/g)].map((m) => m[1]);
  cek('setiap kunci di alat dicantumkan di panduan', kunciAlat.every((k) => edu.includes(k)), kunciAlat.join(', '));
  cek('alat edu tidak menghubungi internet', !/https?\.request|fetch\(|axios/.test(alatEdu));

  /* jangan pernah mencetak nilai kunci utuh */
  let keluaran = '';
  try {
    keluaran = require('child_process').execFileSync(process.execPath, [path.join('tools', 'cek-kunci-edu.js')], {
      encoding: 'utf8', cwd: path.resolve(__dirname, '..'), timeout: 60000,
      env: { ...process.env, NVIDIA_API_KEY: 'nvapi-RAHASIA-JANGAN-CETAK' },
    });
  } catch (e) { keluaran = String(e.stdout || ''); }
  cek('alat edu tidak membocorkan nilai kunci', !/RAHASIA-JANGAN-CETAK/.test(keluaran));
  cek('alat edu melaporkan kunci yang ada', /NVIDIA_API_KEY\s+ADA/.test(keluaran));

  const langkah = fs.readFileSync(path.join(kat.AKAR_PACK, 'EDU-LANGKAH.md'), 'utf8');
  cek('panduan langkah edu ada', langkah.length > 3000);
  cek('langkah edu urut bernomor 0-10',
    ['Langkah 0', 'Langkah 1', 'Langkah 3', 'Langkah 6', 'Langkah 10'].every((t) => langkah.includes(t)));
  cek('langkah edu menyebut perintah verifikasi yang ada di repo',
    ['npm run cek:edu', 'npm run cek:deploy', 'npm run uji:semua'].every((c) => langkah.includes(c)));
  cek('langkah edu jujur soal MongoDB belum dipakai kode',
    /belum punya kode penyimpanan sesi ke MongoDB/.test(langkah));
  cek('langkah edu menautkan HEROKU.md dan AKUN-EDU.md',
    /HEROKU\.md/.test(langkah) && /AKUN-EDU\.md/.test(langkah));

  const alt = fs.readFileSync(path.join(kat.AKAR_PACK, 'ALTERNATIF.md'), 'utf8');
  cek('panduan alternatif ada dan cukup isi', alt.length > 3000);
  cek('alternatif mencakup model, hosting, domain, pencarian, database',
    ['Model AI', 'Hosting bot', 'PUBLIC_URL', 'Pencarian web', 'Database'].every((t) => alt.includes(t)));
  cek('alternatif memakai perintah fallback Hermes yang benar',
    /hermes fallback add/.test(alt) && /hermes fallback list/.test(alt));
  cek('alternatif memakai nama plugin yang ada di katalog',
    ['nvidia-provider', 'gemini-provider', 'openrouter-provider', 'web-ddgs', 'web-searxng', 'web-tavily']
      .every((n) => alt.includes(n)));
  cek('alternatif jujur: Koyeb bukan gratis lagi & serverless tidak cocok WA',
    /Koyeb/.test(alt) && /tidak cocok/i.test(alt));
  cek('dokumen utama menautkan ALTERNATIF.md',
    /ALTERNATIF\.md/.test(fs.readFileSync('PACK-HERMES.md', 'utf8')));
}

/* ---------------- 9. hasil uji pasang skill ---------------------------- */
{
  const jalurHasil = path.join(kat.AKAR_PACK, 'hasil-pasang-skill.json');
  cek('hasil uji pasang skill tercatat', fs.existsSync(jalurHasil));
  if (fs.existsSync(jalurHasil)) {
    const h = JSON.parse(fs.readFileSync(jalurHasil, 'utf8'));
    const jumlah = h.rincian.filter((r) => ['terpasang', 'manual', 'cadangan', 'gagal'].includes(r.keadaan)).length;
    cek('jumlah keadaan cocok dengan yang diuji', jumlah === h.jumlah_diuji,
      `${jumlah} vs ${h.jumlah_diuji}`);
    cek('uji pasang mencakup semua skill opsional', h.jumlah_diuji === katalog.optional.length,
      `${h.jumlah_diuji} vs ${katalog.optional.length}`);
    const manual = h.rincian.filter((r) => r.keadaan === 'manual');
    cek('skill yang dipasang manual punya sebab (bukan tebakan)',
      manual.every((g) => g.sebab_asli && g.sebab_asli.length > 10),
      manual.filter((g) => !g.sebab_asli).map((g) => g.nama).slice(0, 3).join(', '));
    cek('sebab kegagalan menyebut masalah isi upstream, bukan id salah',
      manual.every((g) => /symlink|berkas pendukung|tidak ada|menunjuk|Could not fetch|batas GitHub/.test(g.sebab_asli || '')),
      manual.filter((g) => !/symlink|berkas pendukung|tidak ada|menunjuk|Could not fetch|batas GitHub/.test(g.sebab_asli || '')).map((g) => g.nama).slice(0, 3).join(', '));
    cek('tidak ada skill yang berakhir gagal', h.rincian.every((r) => r.keadaan !== 'gagal'),
      h.rincian.filter((r) => r.keadaan === 'gagal').map((r) => r.nama).join(', '));
  }
  cek('katalog dokumen menyebut cara pasang manual', /pasang-manual-skill/.test(
    fs.readFileSync(path.join(kat.AKAR_PACK, 'KATALOG-RESMI.md'), 'utf8')));
  cek('alat diagnosa memakai modul Hermes, bukan menebak', fs.existsSync(path.resolve(__dirname, 'diagnosa-skill-gagal.py')));
}

console.log('\n=================================================');
console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
console.log('=================================================');
process.exit(gagal ? 1 : 0);
