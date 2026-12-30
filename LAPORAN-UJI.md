# Laporan uji — 10 Desember 2026

Semua angka di bawah berasal dari perintah yang benar-benar dijalankan di sandbox ini,
bukan perkiraan. Yang gagal, lambat, atau belum bisa diuji ditulis apa adanya.

## 0. Yang baru di putaran ini: Hermes dipasang sungguhan

Sebelumnya saya menulis "perintah `hermes` tidak bisa dijalankan di sini", sehingga
pemasangan skill tidak pernah diuji. Itu sudah tidak berlaku: Hermes Agent
**v0.19.0 (2026.7.20)** dipasang dari pip (`python3 -m venv`, `pip install hermes-agent`)
dengan `HERMES_HOME` terpisah, lalu **dipakai untuk memasang skill sungguhan**.

Hasil uji pemasangan nyata:

| Yang diuji | Hasil |
|---|---|
| 142 id skill opsional → `hermes skills inspect` | **142/142 dikenali, `Source: official`** |
| 8 skill resmi dipasang (`--yes`) | **8/8 terpasang**, SKILL.md ada di `~/.hermes/skills/` |
| 7 skill mlops id bertingkat | **6 terpasang langsung**, 1 (`segment-anything-model`) gagal di sisi upstream lalu dipasang manual (berhasil) |
| Total skill terpasang di uji | 8 + 7 (mlops) + flash-attention = **16**, semuanya terdaftar `enabled` |

## 1. Hasil gate — satu perintah, 24 skrip

`npm run uji:semua` (alat baru `tools/uji-gate.js`) menjalankan semua uji dengan batas
waktu masing-masing, membaca angka ringkasannya, dan gagal kalau ada yang tidak lulus:

```
LULUS 31 · GAGAL 0 · DILEWATI 0 · total 31 skrip   (±2 menit)
```

Di gate cepat, `cek:id-skill` memeriksa **sampel 24 id** (78 dtk). Pemeriksaan
**penuh 142 id** (±9 menit) dijalankan terpisah dan hasilnya di bawah; bisa juga
lewat `npm run uji:semua -- --penuh`.

| Perintah | Hasil |
|---|---|
| `npm run uji:pack` (`uji-hermes-pack`) | **99 lulus · 0 gagal** |
| `uji-hermes` | 60 · 0 |
| `uji-migrasi-hermes` | 38 · 0 |
| `cek-kode-bersih` | 53 · 0 |
| `uji-tombol` | 45 · 0 |
| `audit-tombol` | hidup 395 · **mati 0** · **rusak 0** · **poll 0** |
| `uji-konteks` | 18 · 0 |
| `cek-menu-lengkap` | **2355 fitur** (tidak turun) |
| `uji-arena` / `uji-fuzz-arena` | 182 · 0 / 49 · 0 |
| `uji-multiplayer-baru` | 38 · 0 |
| `uji-sfx-semua` | 157 · 0 |
| `uji-html-premium` / `uji-halaman-sandbox` | 40 · 0 / 42 · 0 |
| `uji-dino-nyata` / `uji-biliar-inti` / `uji-tetris-inti` | 32 · 0 / 44 · 0 / 39 · 0 |
| `uji-ludo-solo` / `uji-monopoli-solo` / `uji-dom-mini` | 27 · 0 / 38 · 0 / 18 · 0 |
| `uji-menu-kartu` / `uji-mabar` | 33 · 0 / 23 · 0 |
| `npm run cek:katalog` | **SAMA dengan dokumentasi resmi** (43 bundled / 142 opsional) |
| `npm run cek:id-skill` (penuh) | **142 id diperiksa · 0 tidak dikenali** (exit 0) |
| `npm run uji:semua` | **LULUS 27 · GAGAL 0 · DILEWATI 0** (27 skrip, ±2 menit) |

Kalau `hermes` tidak ada di PATH, `cek:id-skill` menulis **DILEWATI** dengan jelas
(alatnya tidak mengaku lulus). Status itu dihitung terpisah di tabel gate.

Audit penuh terpisah: `node tools/audit-isi-menu.js` → 2355 perintah =
JALAN 1705 · PETUNJUK 616 · JARINGAN 4 · **ERROR 0**.

## 2. Bug yang ditemukan — dan sudah diperbaiki

### a. Id skill mlops ditulis dalam bentuk yang salah (bug data, fatal)
Katalog saya menulis `official/mlops/training-axolotl` (bentuk `<kategori>-<sub>`).
Diuji ke Hermes: **ditolak**. Bentuk yang benar **tiga tingkat**:
`official/mlops/training/axolotl`. Semua tujuh sudah dikoreksi dan diuji:
`training/axolotl`, `research/dspy`, `evaluation/evaluating-llms-harness`,
`inference/llama-cpp`, `models/segment-anything-model`, `inference/serving-llms-vllm`,
`training/unsloth`.

### b. Id pendek jauh lebih berbahaya daripada sekadar "gagal"
`official/mlops/axolotl` **diterima** Hermes — tapi yang terpasang skill komunitas
ClawHub bernama mirip ("Axolotl Resilience / Axolotl dating for AI agents"),
`Trust: community`, dan lolos security scan. Sudah di-uninstall, dan seluruh
"alternatif nama pendek" dihapus dari katalog, skrip, dan dokumentasi.

### c. `uninstall` tidak punya `--yes`
Catatan lama saya salah. `hermes skills uninstall axolotl --yes` → *unrecognized
arguments*. Konfirmasinya lewat prompt, jadi dipakai `yes | hermes skills uninstall axolotl`.

### d. `segment-anything-model` tidak bisa dipasang (bug upstream)
`inspect` OK, berkas ada di repo (SKILL.md 13 KB + 2 berkas referensi), tapi
`install` selalu **"Could not fetch … from any source"** (dicoba 3×, lewat id resmi
maupun URL GitHub). Bukan salah katalog. Cadangan yang **berhasil** saya uji:
unduh 3 berkas dengan `curl` ke `~/.hermes/skills/mlops/models/segment-anything-model/`
— Hermes langsung mendaftarkannya (`Source: local`, `enabled`). Perintahnya ada di
`pasang-skill-resmi.sh` sebagai komentar `# cadangan kalau install gagal`.

### e. Alat uji saya sendiri memberi positif palsu (2×)
`cek-id-skill` versi pertama menyimpulkan id salah hanya karena kata "not found"
muncul di keluaran — padahal itu isi SKILL.md (`command not found`). Dua id
(`neuroskill-bci`, `hermes-agent-skill-authoring`) sempat dilaporkan salah padahal
valid. Sekarang yang dibaca hanya kotak metadata (`Identifier:` + `Source: official`),
dan pemeriksaan diulang 3× sebelum memutuskan gagal.

### f. 5 kasus tepi alat CLI katalog
| Masalah | Sekarang |
|---|---|
| `--kategori` tanpa nilai → mencetak "undefined" | ditolak, exit 2 + contoh pemakaian |
| `--cari` tanpa nilai → mengembalikan semua skill | ditolak, exit 2 |
| `--skrip --kategori <salah>` → **menimpa skrip bagus dengan skrip kosong** | ditolak, berkas lama tidak disentuh |
| katalog JSON rusak → stack trace mentah | pesan "KATALOG BERMASALAH…", exit 1 |
| `--memori` ke folder tanpa izin tulis → `EACCES` mentah | pesan "MEMORI TIDAK DIPASANG: …", exit 1 |

### g. `audit-isi-menu` melaporkan 10 "ERROR" palsu
6 perintah grup dianggap error karena mock `sock` di alat audit belum punya
`groupParticipantsUpdate` dan sejenisnya; 4 perintah (`stalktwitter`, `applemusic`,
`ytlist`, `play2`) butuh internet padahal audit mematikan jaringan. Keduanya bukan
bug bot; sekarang dihitung kategori **JARINGAN**, dan ERROR = 0.

### h. Parser alat verifikasi katalog saya sendiri
Regex greedy memotong slug panjang dan `turunkan()` dipanggil dengan struktur
bersarang. Diperbaiki; juga dibuat sadar sub-folder (`mlops/training/axolotl`)
sehingga dokumentasi yang menampilkan bentuk datar tetap cocok.

## 3. Yang masih belum beres (jujur)

- **`segment-anything-model`** hanya bisa lewat salinan manual selama bug fetch
  upstream belum diperbaiki. Perintah cadangannya ada di skrip.
- **616 perintah** membalas petunjuk pemakaian ("Pakai: …") kalau dipanggil tanpa
  argumen. Itu keadaan lama, bukan regresi; belum dirapikan satu per satu.
- **4 perintah** butuh jaringan sehingga tidak terverifikasi di audit offline.
- `audit-isi-menu` butuh **±335 detik** untuk 2355 perintah, jadi tidak masuk gate
  cepat; jalankan dengan `npm run uji:semua -- --penuh` atau langsung.
- `cek-media` gagal (`exit 1`) karena `PUBLIC_URL` belum diisi; `cek-hermes-wa`
  dulu keluar `2` karena `~/.hermes` tidak ada — sekarang bisa diuji dengan
  `HERMES_HOME`, tapi belum saya jadikan gate.
- Uji pemasangan memakai **`GITHUB_TOKEN`** (kuota). Tanpa token, GitHub membatasi
  60 permintaan/jam, jadi uji 142 id bisa gagal karena rate limit — bukan karena id salah.
- Bundled skill tidak bisa dihitung dari paket pip (`0 builtin`), jadi angka 43
  bundled tetap bersumber dari dokumentasi resmi, bukan dari sandbox.

## 4. Cara mengulang

```bash
npm run uji:semua            # semua gate cepat (±3 menit)
npm run uji:semua -- --penuh # + audit-isi-menu (2355 perintah)
npm run cek:katalog          # bandingkan katalog vs dokumentasi resmi
npm run cek:id-skill         # uji tiap id ke Hermes sungguhan
```

Untuk `cek:id-skill`, siapkan Hermes + token:

```bash
python3 -m venv /tmp/hv && /tmp/hv/bin/pip install hermes-agent
export HERMES_HOME=/tmp/hh GITHUB_TOKEN=<token-anda>
export PATH=/tmp/hv/bin:$PATH
hermes skills list                       # lihat yang terpasang
hermes skills inspect official/mlops/training/axolotl
hermes skills install official/mlops/training/axolotl --yes
yes | hermes skills uninstall axolotl     # tanpa --yes, pakai pipa
```

## 5. Putaran 3 — pindah akun, plugin, dan akun edu

### a. Repo pindah ke akun baru
`main` sekarang ada di **`github.com/kudzumo7/eyanvers-bot`** (privat→publik sesuai
pilihan Anda saat membuat repo). Commit terakhir yang dipush saat laporan ini ditulis:
lihat `git log -1`. Riwayat penuh (287 commit) ikut terbawa.

Dua masalah nyata yang muncul dan sudah dibereskan:

| Masalah | Sebab | Solusi |
|---|---|---|
| `git push` ditolak: *did not receive expected object* | repo lokal adalah **shallow clone** (`.git/shallow`), commit akar punya induk yang tidak ada di lokal | `git fetch --unshallow` dari remote lama, lalu push ulang → berhasil |
| push pertama ditolak *non-fast-forward* | repo baru sudah punya "Initial commit" (README) | merge `--allow-unrelated-histories`, README proyek dipakai |

Alat baru `tools/push-aman.js` (`npm run push`) dipakai untuk semua push: remote
diatur ke tujuan, token dipakai sekali di URL, keluaran disaring, lalu remote
dikembalikan bersih + `.git/config` diperiksa ulang (**0 kemunculan token**).

### b. Plugin: 82 plugin bawaan, 59 tanpa kunci
Ternyata plugin **tidak perlu dipasang** — 82 sudah bundled, semua berstatus
`not enabled`. Diuji aktif 4 plugin (`web-ddgs`, `disk-cleanup`,
`security-guidance`, `whatsapp-platform`) → keempatnya `✓ enabled`.

Perangkat barunya:

- `hermes-pack/katalog-plugin.json` + `KATALOG-PLUGIN.md` — 82 plugin, dikelompokkan,
  ditandai butuh kunci atau tidak, sumbernya `hermes plugins list --json` asli.
- `hermes-pack/pasang-plugin.sh` — aktifkan 4 plugin aman tanpa kunci (`bash -n` OK).
- `npm run plugin` untuk melihat daftar; `npm run cek:plugin` membandingkan katalog
  dengan instalasi nyata (**82 lokal · 82 di Hermes · 0 hilang**).

### c. Akun edu
`hermes-pack/AKUN-EDU.md` — manfaat GitHub Student Pack yang relevan (NVIDIA NIM,
Azure $100/tahun, Tavily Student, Heroku $13/bln × 24, domain, 1Password, MongoDB),
daftar yang **sudah mati** (DigitalOcean $200, Copilot Pro gratis, GitHub Models),
dan perintah pasangnya. Nama variabel (`NVIDIA_API_KEY`, `TAVILY_API_KEY`,
`AZURE_FOUNDRY_API_KEY`, …) dibaca dari kode Hermes yang terpasang, bukan tebakan.

`npm run cek:edu` memeriksa 15 kunci: mana yang sudah ada, plugin apa yang tinggal
diaktifkan. Diuji: kunci tiruan **tidak pernah dicetak utuh** (hanya 6 karakter).

### d. Bug di alat uji saya sendiri (lagi)
- `uji-gate` menyuntikkan `SESSION_DIR=./.sesi-gate` ke semua uji → `uji-arena`
  jadi flaky (181 lulus · 1 gagal). Env tiruan itu dihapus; arena kembali 182 · 0.
- Gate menandai `cek:id-skill` TIMEOUT karena `GITHUB_TOKEN` tidak ikut terbawa →
  tanpa token GitHub membatasi 60 permintaan/jam. Sekarang gate menampilkan
  status token di awal, dan sampel diperkecil ke 16 id (48–52 dtk).

### e. Masih belum beres
- Uji pasang **142 skill** belum dijalankan semua (baru 15 skill yang benar-benar
  dipasang). Bisa dijalankan kalau diminta.
- Manfaat edu yang butuh akun (Azure, Heroku, Tavily, NVIDIA) **belum diuji
  pemakaiannya** — hanya nama kunci & plugin-nya yang sudah diverifikasi.
- `segment-anything-model` tetap gagal `install` di sisi Hermes (pakai cara manual).

## 6. Putaran 4 — "lakukan semuanya": uji pasang 142 skill, deploy, langkah edu

### a. Uji pasang SELURUH 142 skill resmi (bukan sampel lagi)

`node tools/uji-pasang-skill.js --lanjut --cadangan` dijalankan sampai selesai
(±35 menit, 142 skill). Hasil:

| Keadaan | Jumlah | Keterangan |
|---|---|---|
| terpasang lewat `hermes skills install` | **118** | normal |
| dipasang manual (`tools/pasang-manual-skill.js`) | **23** | ditolak Hermes karena isi repo resmi |
| lewat perintah cadangan (curl) | **1** | `mlops/models/segment-anything-model` |
| gagal | **0** | – |

Hermes membaca **141 enabled** (118 hub-installed + 23 local). Satu skill
(`devops/hermes-s6-container-supervision`) ada di disk tapi **tidak didaftarkan**
karena `environments: [s6]` — memang hanya untuk image Docker Hermes. Itu perilaku
benar, bukan kegagalan.

### b. Kenapa 23 skill ditolak — bukan karena id salah

Didiagnosa dengan modul Hermes sendiri (`tools/diagnosa-skill-gagal.py`), bukan
menebak dari pesan CLI yang cuma bilang *"Could not fetch … from any source"*:

| Sebab | Contoh | Bukti dari Hermes |
|---|---|---|
| bundel berisi **symlink** | `creative/anatomy`, `creative/creative-ideation` | `Rejected non-regular file in skill bundle: …/examples/arcade-cabinet` |
| **SKILL.md menunjuk berkas yang tidak ada** di repo | `finance/dcf-model`, `mcp/fastmcp`, `research/blogwatcher`, `mlops/simpo`, `productivity/memento-flashcards`, 18 lainnya | `Referenced skill support file is missing: …/references/native-mcp.md` |
| isi ada tapi `install` tetap gagal | `mlops/models/segment-anything-model` | `Could not fetch …` (3× dicoba, id resmi & URL GitHub) |

Alasan-alasan ini **dari log internal Hermes**, jadi bukan dugaan saya.

### c. Deploy Heroku siap (belum di-deploy, butuh akun)

Berkas baru: `Procfile` (`worker: node index.js`), `Aptfile` (imagemagick + font
untuk stiker), `app.json` (2 buildpack, formation worker `mini`, env wajib),
`.slugignore`, dan `HEROKU.md`.

`npm run cek:deploy` → **23 lulus · 0 gagal** (memeriksa Procfile, urutan
buildpack, font di Aptfile, engines node, slugignore tidak membuang folder runtime).

Jujur: Heroku **tidak menyimpan sesi WA** (filesystem sementara, dyno restart
≥1×/hari) — sudah ditulis di `HEROKU.md` beserta alternatif ber-volume.

### d. Langkah klaim akun edu

`hermes-pack/EDU-LANGKAH.md` — 11 langkah berurutan (verifikasi → Copilot Student →
NVIDIA NIM → Tavily → Azure → Heroku → domain → 1Password → MongoDB opsional →
cek akhir), tiap langkah ada perintah verifikasinya dan jebakannya.

### e. Rencana B kalau kena limit / layanan hilang

`hermes-pack/ALTERNATIF.md` — cadangan berlapis untuk model (NVIDIA → Gemini →
OpenRouter `:free` → Groq via `custom-provider` → Ollama lokal), hosting
(Heroku → Oracle Always Free → Railway → Termux HP), domain (Cloudflare Tunnel /
DuckDNS), pencarian, database. Termasuk `hermes fallback add` untuk rantai otomatis.

Koreksi panduan lama yang masih beredar: **Koyeb free tier sudah tidak ada** untuk
akun baru, dan platform serverless (Workers/Vercel) **tidak cocok** untuk bot
WhatsApp.

### f. Masih belum beres
- Deploy ke Heroku **belum dijalankan** (butuh akun + kartu untuk verifikasi).
- Manfaat edu yang butuh akun (Azure, Tavily, NVIDIA) belum diuji pemakaian nyata.
- `devops/hermes-s6-container-supervision` tidak akan pernah aktif di luar Docker.

### g. Alat uji pasang: bisa diulang & tidak menimpa data
- `npm run uji:pasang` — uji pasang semua skill; `--ulang-gagal` mengulang hanya
  yang gagal; `--kategori <kat>` untuk sebagian (dan **tidak** menimpa rekap penuh).
- `npm run rekap:pasang` — bangun ulang `hasil-pasang-skill.json` dari keadaan nyata
  folder skill (dipakai kalau ragu angkanya).
- `tools/diagnosa-skill-gagal.py` — menangkap alasan asli dari log internal Hermes.
- `tools/pasang-manual-skill.js` — cadangan pasang manual (symlink dilewati).

Gate sekarang **27 skrip · LULUS 27 · GAGAL 0**, termasuk uji pasang nyata satu
kategori (`devops`, 7 skill) supaya kalau ada regresi pemasangan langsung ketahuan.

## 7. Sesi WhatsApp permanen (tidak pairing ulang tiap restart)

Masalah lama: Heroku me-restart dyno ≥1×/hari dan filesystem-nya sementara, jadi
folder `./sessions` hilang dan bot minta pairing terus. Sekarang bot punya tiga
mode penyimpanan yang dipilih otomatis:

| Mode | Syarat | Sesi awet |
|---|---|---|
| `mongo` | `MONGODB_URI` diisi (paket `mongodb` terpasang) | ✅ walau server diganti |
| `volume` | folder `/data` ada (Railway/Docker) | ✅ |
| `berkas` | sisanya (`./sessions`) | ❌ hilang saat restart |

`SESI_MODE=mongo|volume|berkas` memaksa pilihan. Kalau MongoDB tak terjangkau,
bot **tidak mati** — kembali ke folder dengan peringatan.

### Yang berubah
- `lib/sesi-mongo.js` — penyimpanan kredensial Baileys di MongoDB
  (`creds` + semua `keys`, lewat `BufferJSON` asli Baileys), dengan adapter
  terpisah supaya bisa diuji tanpa jaringan.
- `lib/sesi.js` — pemilih mode + `saveCreds`, `hapusSesi` (dipakai saat `loggedOut`).
- `index.js` — memakai `siapkanSesi(cfg)` (tidak lagi memanggil
  `useMultiFileAuthState` langsung); mencetak mode sesi saat start.
- `config.js` — `MONGODB_URI`, `MONGODB_DB`, `MONGODB_TIMEOUT_MS`.
- `tools/uji-sesi-mongo.js` (18 cek), `tools/cek-sesi.js` (uji sambungan nyata:
  tulis→baca→hapus satu dokumen), `SESI-PERSISTEN.md`.

### Bukti uji
- `npm run uji:sesi` → **18 lulus · 0 gagal**. Memakai `BufferJSON` &
  `initAuthCreds` **asli dari Baileys**, adapter memori (tanpa jaringan):
  roundtrip creds (termasuk Buffer), `keys.get/set`, `null` menghapus kunci,
  simulasi restart (state baru tetap melihat sesi lama), pemilih mode, mode folder
  benar-benar menulis `creds.json`, dan Mongo gagal → jatuh ke folder tanpa crash.
- Alat ujinya sendiri saya uji: satu assertion sengaja dirusak → **GAGAL 1**
  terdeteksi (jadi bukan uji yang selalu hijau).
- `npm run cek:sesi` tanpa URI → "mode BERKAS" + alasan; dengan URI palsu →
  gagal rapi (`querySrv ENOTFOUND`), tidak crash.
- Smoke test entry point: `node index.js` mencetak
  `[SESI] sesi di folder /tmp/sesi-uji (sementara di hosting tanpa volume)`
  tanpa error.

### Masih belum beres
- Sambungan ke MongoDB **sungguhan** belum diuji (butuh connection string Anda) —
  itu tugas `npm run cek:sesi`, yang benar-benar menulis/membaca/menghapus dokumen.
- Kunci sesi lama di folder tidak dimigrasi otomatis ke MongoDB; setelah mengisi
  `MONGODB_URI`, bot butuh **satu kali** pairing baru, setelah itu permanen.

### 7b. Migrasi sesi lama → MongoDB (`tools/migrasi-sesi-mongo.js`)

Dipakai kalau Anda ingin **tidak pairing ulang** sama sekali: sesi folder lama
disalin ke database, bot baru memakai perangkat tertaut yang sama (tidak makan slot
perangkat, tidak perlu logout).

- `npm run uji:migrasi` → **11 lulus · 0 gagal**. Folder ditulis oleh
  `useMultiFileAuthState` **asli Baileys**, dimigrasi, lalu dibaca lewat
  `buatStateMongo`: `creds` dan `keys.get()` **sama persis** dengan hasil baca dari
  folder — termasuk id yang mengandung `:` dan `/` (yang di nama berkas berubah
  jadi `-` dan `__`).
- Juga diuji: `--dry-run` tidak menulis apa pun, creds lama tidak ditimpa tanpa
  `--timpa`, migrasi dua kali tidak menggandakan creds, folder tidak ada → pesan
  jelas, folder kosong → laporan jujur.
- CLI: `--dry-run` tanpa `MONGODB_URI` jalan; tanpa `--dry-run` dan tanpa URI
  menolak dengan pesan + exit code 1.

**Bug nyata yang ditemukan & diperbaiki:** `lib/sesi-mongo.js` mengembalikan
`app-state-sync-key` sebagai objek biasa, sedangkan Baileys versi folder
mengubahnya menjadi `AppStateSyncKeyData` (proto). Uji lama tidak menangkapnya
karena hanya menguji nilai umum. Sekarang `keys.get` melakukan konversi yang sama,
dan uji `app-state-sync-key kembali sebagai objek proto` **terbukti gagal** kalau
perbaikan dicabut (sudah saya coba: 10 lulus · 1 gagal).

### 7c. Uji di MongoDB sungguhan (`tools/uji-mongo-nyata.js`)

Sebelumnya saya menyatakan jujur bahwa sambungan ke MongoDB nyata belum diuji.
Sekarang sudah: `mongod` dijalankan lokal (paket dev `mongodb-memory-server`) dan
diuji lewat driver `mongodb` asli — **6 lulus · 0 gagal**:

1. tersambung ke server, `info()` melaporkan jumlah dokumen & versi driver;
2. `siapkanSesi` memilih mode **mongo** saat `MONGODB_URI` diisi;
3. creds + kunci ditulis proses pertama, lalu dibaca proses kedua (simulasi
   restart) — `registrationId`, `me`, pre-key (Buffer), session semuanya utuh;
4. migrasi folder Baileys → MongoDB nyata, isi sama persis, `app-state-sync-key`
   kembali sebagai proto;
5. `hapusSesi` (logged out) mengosongkan koleksi;
6. Mongo mati → bot jatuh ke folder, tidak crash, ada peringatan.

Keluaran nyata dari CLI (`cek:sesi`, `migrasi:sesi`, kasus gagal) direkam di
**`CONTOH-KELUARAN.md`** supaya bisa dibandingkan dengan hasil di mesin Anda.

### 7d. Dua perbaikan yang ikut ketemu saat sesi terakhir

1. **Gate kini menyebut pemeriksaan yang gagal.** Sebelumnya gate hanya mencetak
   "1 gagal" tanpa nama pemeriksaan, sehingga kelakian (flaky) sulit dilacak.
   Sekarang baris `❌` dari skrip yang gagal ikut dicetak.
   Catatan jujur: `uji-arena` pernah sekali gagal di dalam gate (181 lulus · 1 gagal)
   tetapi lulus 182/0 saat diulang 30× berturut-turut — jadi itu kelakian
   lingkungan, bukan bug yang bisa saya tunjuk. Sekarang kalau terulang, nama
   pemeriksaannya akan muncul.
2. **`devops/hermes-s6-container-supervision` tidak lagi dihitung gagal** di
   `uji-pasang-skill.js`. Skill itu hanya berlaku di dalam image Docker Hermes
   (`environments: [s6]`), jadi di mesin biasa Hermes memang menolaknya. Kini
   dicatat **cadangan**, sesuai keterangan di `KATALOG-RESMI.md`.

### 7e. Bukti koneksi (`lib/sesi.js` jejak + `tools/status-sesi.js`)

Pertanyaan "apakah bot benar terhubung?" tidak bisa saya jawab dari sandbox — jadi
bot dibuat **membuktikan sendiri**: pada setiap `connection === 'open'` ia menulis
jejak `{terhubung, jid, nama, waktu, mode, uptime}` dan memperbaruinya tiap 2 menit.
`npm run status:sesi` membacanya dan memberi kesimpulan + exit code.

Uji: `npm run uji:jejak` → **9 lulus · 0 gagal**
- jejak ditulis & dibaca utuh, dan **kunci rahasia tidak ikut tersimpan**
- penilaian jejak: segar → TERHUBUNG; basi 20 menit → TIDAK PASTI; terputus; tanpa jejak
- mode folder: `jejak.json` benar-benar dibuat dan dibersihkan `hapusSesi`
- CLI: exit 0 + "TERHUBUNG" saat segar; exit 1 saat basi; exit 1 saat tanpa bukti
- CLI tidak mencetak kunci privat (`noiseKey` dll.) — diuji dengan menyisipkan kunci
  asli lalu memastikan potongan base64-nya tidak muncul

Ditambah di uji MongoDB sungguhan (`uji:mongo-nyata`, sekarang **7 lulus · 0 gagal**):
creds + jejak benar-benar tersimpan di database, lalu `status:sesi` membaca keduanya
dan menyebut nomor + nama akun yang tertaut.

### 7f. Skrip pasang Hermes untuk Ubuntu + label perangkat

- **`hermes-pack/pasang-hermes-ubuntu.sh`** (baru): pemasangan satu perintah — venv,
  `hermes-agent` terpin, verifikasi `hermes --version` (bukan percaya "pip selesai"),
  `HERMES_HOME`, PATH ke `~/.bashrc` dengan penanda anti-duplikat, opsi
  `TANPA_APT`/`TANPA_RC`/`HERMES_DIR`/`HERMES_VERSION`.
- `npm run uji:hermes-ubuntu` → **9 lulus · 0 gagal**; dengan `--penuh` → **10 lulus ·
  0 gagal**, termasuk pemasangan **sungguhan** ke folder sementara lalu diulang
  (`~/.bashrc` tetap satu blok, `hermes --version` benar-benar dijalankan).
- Bukti perilaku gagal: `HERMES_VERSION=99.99.99` → skrip berhenti dengan pesan jelas
  dan **tidak** mencetak "SELESAI"; saat disk sandbox penuh → berhenti dengan
  `pip gagal memasang…`, bukan mengaku berhasil.
- **Label perangkat** kini diatur `DEVICE_APP`/`DEVICE_OS` → tampil "Hermes (Ubuntu)"
  di WhatsApp → Perangkat tertaut. **Bawaan sekarang `Hermes (Ubuntu)`** (sebelumnya
  mengikuti `BOT_NAME`). Diuji: default tanpa env = "Hermes", `DEVICE_APP` bisa
  diganti, platform asing ("Kali Linux") dikembalikan ke Ubuntu, nama >24 karakter
  dipotong, dan `index.js` tidak lagi memakai hard-code `Browsers.ubuntu('Chrome')`.
  Jujur: label baru terlihat saat **pairing berikutnya**; sesi lama tetap label lama.

### 7g. Panel pairing (`lib/statuspage.js`)

Halaman untuk **minta kode pairing** ada di `PORT` (default 8080) dan dibuat bot
sendiri. Ditambahkan pengaman `STATUS_TOKEN`: tanpa token, siapa pun yang bisa
membuka port tersebut bisa melihat nomor bot dan meminta kode pairing — kode itu
bisa dipakai menautkan perangkat lain ke akun WhatsApp bot.

Uji `npm run uji:panel` → **9 lulus · 0 gagal** (server sungguhan di port acak,
permintaan HTTP sungguhan):
- `GET /` memuat tombol **Minta kode** + instruksi "Tautkan dengan nomor telepon"
- `GET /api/status` mengembalikan nomor & keadaan bot
- `POST /api/request-code` benar-benar memanggil fungsi peminta kode
- `/health` ok
- dengan token: tanpa token → **401**; token salah → 401 **dan kode tidak diminta**;
  token benar → 200; `?token=` juga diterima untuk dibuka di browser
- halaman utama tetap tampil saat terkunci supaya kotak token bisa diisi

Ada juga `npm run demo:panel` (panel contoh, kode `DEMO-1234`) untuk melihat
tampilannya tanpa bot sungguhan.

### 7h. Diagnosa "bot tidak menjawab" (`tools/diagnosa-bot.js`)

Alat baca-saja: menyambung tidak ke WhatsApp, hanya membaca sesi, `database/db.json`,
env kunci model, keberadaan `hermes`, dan jumlah perintah. Menyimpulkan
BLOCKER/PERHATIAN + langkah perbaikan.

Temuan nyata saat membuatnya (dari kode, bukan dugaan): di `index.js` ada aturan
```js
if (!settings.public && !ownerMode && m.prefix) return;   // tanpa balasan apa pun
```
Artinya kalau `settings.public = false` dan pengirim bukan `OWNER_NUMBER`, semua
perintah **diabaikan diam-diam** — penyebab paling sering "chat tidak direspon".
Selain itu `isOwner` hanya membandingkan dengan `cfg.ownerNumber` (env
`OWNER_NUMBER`), jadi kalau nomor Anda bukan itu, Anda bukan owner dan `.hidup`
tidak bisa dijalankan.

Uji `npm run uji:diagnosa` → **6 lulus · 0 gagal**: sesi kosong → "TIDAK ADA creds"
(exit 1), `botMati` → BLOCKER, `public=false` → BLOCKER yang menyebut "diabaikan
TANPA balasan", jejak segar → "TERHUBUNG", dan **kunci privat tidak ikut tercetak**
(diuji dengan menyisipkan kunci asli lalu memeriksa potongan base64-nya).

### 7i. Mode agent + kolektif AI (rombak sesuai pilihan 1A / 2A / 3A)

Keputusan yang dipakai: **agent penuh di japri**, **grup tetap prefix**, **banyak model
menjawab lalu digabung**, dan **tampilan menu diubah**. Prefix lama tidak dihapus.

Berkas baru: `lib/agent.js`, `lib/kolektif.js`, `AGENT-MODE.md`; patch `index.js`
(satu blok sebelum dispatch), `config.js` (`agent.*`), `lib/ai.js` (ekspor `penyedia`),
`commands/menu.js` (judul "AGENT", sapaan & target diubah).

Uji `npm run uji:agent` → **15 lulus · 0 gagal** (tanpa internet, tanpa kunci API):
perintah tanpa prefix dijalankan tanpa memanggil AI; kalimat biasa dijawab AI dan
menyebut model yang menjawab; `JALANKAN: menu game` dari AI → perintah `menu` dengan
argumen `game` dijalankan dan baris aksinya **tidak** terkirim; perintah karangan
diabaikan; semua model gagal → balasan jelas berisi arahan `menu`; kolektif paralel
dengan batas waktu (penyedia lambat dipotong, yang error dicatat); juri dipakai bila
ada, heuristik bila juri gagal; hanya penyedia berkunci yang dipakai.

Batas yang saya akui: penggabungan jawaban adalah **juri praktis**, bukan konsensus
riset — kalau semua model salah, hasilnya tetap salah. Di grup jawaban otomatis bisa
dianggap spam karena itu `AGENT_GRUP` default `0`.

### 7j. Panel web agent + memori percakapan (opsi 3C)

Berkas baru: `lib/panel-agent.js` (halaman + API), `lib/ingatan.js` (memori per chat),
`tools/uji-panel-agent.js`. Dipasang di **dua tempat**: `web/server.js` (dashboard,
di balik `DASHBOARD_USER/PASS`) dan `lib/statuspage.js` (panel pairing, di balik
`STATUS_TOKEN`) — jadi selalu bisa dibuka, baik di Railway maupun di VPS.

Isi panel `/agent`: keadaan agent, daftar penyedia (kunci ada/tidak, hasil terakhir,
durasi), tombol **Uji** per penyedia (permintaan sungguhan), dan pengelola memori.

Uji `npm run uji:panel-agent` → **15 lulus · 0 gagal** (server HTTP sungguhan):
- halaman `/agent` tampil; `/api/agent/status` mengembalikan penyedia + keadaan agent
- tombol uji benar-benar memanggil penyedia (dihitung), durasi dicatat
- uji gagal (`429`) dan jawaban kosong dilaporkan **gagal**, bukan selalu "ok"
- penyedia tak dikenal → `400`, bukan crash
- hasil uji tercatat sebagai "hasil terakhir" di status
- memori: tambah/lihat/hapus satu chat/kosongkan; **tersimpan ke berkas** (dimuat ulang
  tetap ada); dibatasi 6 giliran walau ditambah 20 kali
- token: tanpa token `401`, dan penyedia **tidak** dipanggil saat token salah; halaman
  tetap terbuka supaya token bisa diisi
- agent benar-benar mengirim **riwayat** percakapan ke model dan menyimpan giliran baru

Integrasi nyata (bukan hanya uji): `node web/server.js` dijalankan, lalu
`curl /agent` → 200, `/api/agent/status` → JSON berisi penyedia (groq/gemini/openrouter),
`/health` → `{"ok":true}`.

### 7k. Koreksi jumlah model AI (pertanyaan pemilik bot)

Pemilik bot merasa "tadi model AI-nya banyak yang gratis, kok sekarang diambil sedikit".
Penyebabnya dua, dan keduanya sudah saya perbaiki/dokumentasikan:

1. **Hanya 4 model dipanggil per pertanyaan** — dulu angka `4` ditulis langsung di
   `lib/kolektif.js` (`slice(0, 4)`) tanpa bisa diubah, dan tidak ditampilkan di mana
   pun. Sekarang: `AGENT_MAKS_MODEL` (1–10, default tetap 4) dan panel `/agent`
   menampilkan `Model per permintaan: N dari M siap · 10 terdaftar`.
2. **Penyedia yang "banyak" itu ternyata baru rencana** — `nvidia` (NVIDIA NIM) dan
   `ollama` (model lokal) hanya ada di `ALTERNATIF.md`, belum ada di kode. Sekarang
   keduanya benar-benar diimplementasikan di `lib/ai.js` dan terdaftar di kolektif
   (dengan syarat kunci: `NVIDIA_API_KEY`, `OLLAMA_URL`). Total penyedia: **10**.

Kenapa tidak semua 10 dipakai sekaligus: setiap model = kuota terpakai. Groq gratis
8.000 token/menit; mengirim ke 10 model membuat `429` muncul cepat dan jawaban kosong.
4 model sudah cukup beragam; naikkan bila kuota Anda longgar.

Uji: `npm run uji:agent` → **18 lulus · 0 gagal** (3 cek baru: batas default/ubah/dibatasi,
`tanyaParalel` benar-benar memotong jumlah model, dan `nvidia`/`ollama` terdaftar dengan
syarat kuncinya). `npm run uji:panel-agent` → **15 lulus · 0 gagal** (status memuat
`maksModel` dan jumlah penyedia).

### 7l. Semua alternatif dimasukkan ke kode

Pemilik bot bertanya kenapa alternatif di `ALTERNATIF.md` tidak dimasukkan. Sekarang
semua yang API-nya nyata sudah masuk:

**AI — 15 penyedia** (`lib/ai.js` + `lib/kolektif.js`): `hermes, gemini, groq,
openrouter, nvidia, cerebras, cloudflare, mistral, together, deepseek, azure,
pollinations, kilo, ollama, arena`. Tambahan baru: `cerebras`, `together`, `deepseek`
(lewat satu pembuat `openaiKompatibel`), `azure` (endpoint+deployment, kunci `api-key`),
`cloudflare` (Workers AI). Syarat kunci bisa berupa **daftar** — Azure wajib punya
key + endpoint + deployment sekaligus.

**Pencarian — 5 sumber** (`lib/cari-alternatif.js`, baru): Tavily, Brave resmi,
SearXNG, Firecrawl, Jina Reader. Disambungkan ke `cari-web.js` sebagai sumber
tambahan yang dibungkus try/catch, jadi kalau tidak ada kunci pencarian lama tetap
jalan seperti sebelumnya.

**Yang jujur TIDAK bisa dimasukkan:** Copilot Student (tidak ada API chat publik) dan
GitHub Models (dihentikan 30 Jul 2026).

Uji:
- `npm run uji:agent` → **22 lulus · 0 gagal** (4 cek baru: ke-15 penyedia terdaftar,
  syarat daftar untuk azure/cloudflare, pembuat OpenAI-kompatibel membentuk URL+header+
  model dengan benar, dan tanpa kunci penyedia **tidak dipanggil sama sekali**)
- `npm run uji:cari-alternatif` → **10 lulus · 0 gagal** (bentuk permintaan tiap sumber,
  satu sumber gagal tidak menggagalkan lainnya, Jina menolak URL tidak sah, hasil seragam)

### 7m. Halaman web penautan WhatsApp (`/pair`)

Permintaan: "saya butuh web untuk menghubungkan kode pairing-nya". Dashboard lama
memang punya kartu pairing, tapi penuh setelan `.env` — berat dibuka dari HP.

**Yang dibuat:** `lib/panel-pairing.js` (baru) + rute `/pair` (juga `/tautkan`) di
`web/server.js`.

- Halaman **publik tanpa Basic Auth** (dibuka dari HP), 3 langkah bernomor, kotak kode
  besar (monospace 33px) + tombol salin, panduan "Perangkat tertaut → Tautkan dengan
  nomor telepon", pemantau status tiap **3 detik**, tombol reset sesi, dan peringatan
  keamanan.
- API tetap dijaga: `POST /api/pair`, `GET /api/pair/status`, `POST /api/reset-session`
  menerima **Basic Auth ATAU `x-pair-token`/`?token=`** = `PAIR_TOKEN` → `STATUS_TOKEN`
  → `DASHBOARD_PASS`.
- Token di URL langsung disimpan ke `localStorage` lalu **dihapus dari address bar**
  (`history.replaceState`) supaya tidak tertinggal di riwayat/tangkapan layar.
- Nomor di-escape sebelum masuk HTML (anti-XSS).

**Bug hosting yang sekalian diperbaiki:** `parseEnv()` dulu `readFileSync('.env')`
tanpa try/catch — di Railway/Render/Fly yang `.env`-nya tidak ada, seluruh dashboard
mati. Sekarang jatuh ke `process.env`. `saveEnv()` juga tidak lagi melempar saat
`.env` read-only (nilai tetap berlaku lewat `process.env`).

Uji **nyata** (server dijalankan di port acak, diakses lewat HTTP, `PAIR_UJI=1` supaya
tidak menyentuh nomor sungguhan): `npm run uji:panel-pairing` → **14 lulus · 0 gagal**
— termasuk `/pair` 200 tanpa auth, `/` dan `/api/config` tetap 401, API 401 tanpa token
dan 200 dengan token (header maupun `?token=`), nomor invalid 400, kode kembali
`XXXX-XXXX`, reset sesi, `/health` publik, anti-XSS, dan urutan token.

`npm run cek:deploy` → **42 lulus · 0 gagal** (4 cek baru: panel terpasang di titik
masuk hosting, API dijaga token, `parseEnv` tahan `.env` hilang, panduan menyebut
`PAIR_TOKEN`).
