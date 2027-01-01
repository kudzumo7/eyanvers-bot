# AGEN-TOTAL.md — bot ini sekarang AGEN, bukan bot perintah

Rombakan Desember 2026 atas permintaan pemilik bot: *"saya ingin bot saya jadi agent
bukan bot biasa"*. Mulai sekarang **semua pesan teks masuk ke agen**, dan alur
perintah/menu tidak pernah dijalankan.

---

## 1. Apa yang berubah

| Dulu | Sekarang |
|---|---|
| Pesan harus diawali prefix (`.menu`, `.stiker`) | Tidak perlu prefix — tulis kalimat biasa |
| Bot menjawab dari daftar perintah tetap | Agen **memilih sendiri** alat yang perlu dipakai |
| Satu balasan = satu jawaban model | Agen **bekerja bertahap**: panggil alat → lihat hasil → lanjut → baru menjawab |
| Tidak ada jejak apa yang dilakukan bot | Setiap pemakaian alat dicatat ke `database/agen-log.jsonl` |
| Ingat 6 giliran terakhir saja | Ditambah **memori jangka panjang** (fakta) & **tugas terjadwal** yang tahan restart |

Kalau ingin kembali ke alur lama: `AGEN_SAJA=0` di `.env`.

## 2. Alur satu pesan

```
pesan masuk
   │
   ├─ susun prompt: protokol + daftar alat + memori fakta + waktu + 6 giliran terakhir
   │
   ├─ model memilih: {"alat":"cari_web","argumen":{...}}     ← bertindak
   │        └─ alat dijalankan, hasilnya dikirim balik ke model sebagai [HASIL ALAT]
   │
   ├─ ulangi (maks AGEN_MAKS_LANGKAH = 8)
   │
   ├─ model menjawab: {"jawaban":"..."}                       ← selesai
   │
   ├─ peninjau memeriksa jawaban vs hasil alat (1 putaran perbaikan)
   │
   └─ kirim ke WhatsApp + simpan giliran ke memori
```

Model **tidak boleh mengarang** hasil alat: setiap angka/tanggal/kutipan harus berasal
dari pengamatan yang benar-benar dijalankan. Kalau alat gagal, agen diminta bilang gagal.

## 3. Alat yang tersedia (semuanya nyata)

| Alat | Kegunaan |
|---|---|
| `waktu_sekarang` | tanggal & jam server (Asia/Jakarta) |
| `cari_web` | cari internet (Google News / Bing / Brave + Tavily/Brave/SearXNG/Firecrawl bila kuncinya ada) |
| `baca_halaman` | ambil isi halaman web (Jina Reader, cadangan: fetch + bersihkan HTML) |
| `jalankan_kode` | jalankan `node` / `python3` / `sh` di folder kerja terpisah, batas waktu 20 dtk |
| `tulis_berkas` / `baca_berkas` / `daftar_berkas` | olah berkas di folder kerja |
| `kirim_berkas` | kirim berkas hasil kerja ke chat sebagai dokumen |
| `ingat` / `lupa` | tulis/hapus fakta memori jangka panjang |
| `jadwalkan` / `daftar_jadwal` / `batal_jadwal` | pengingat & tugas terjadwal ("10 menit", "besok 07:00") |
| `buat_pdf` | bikin PDF sungguhan (penulis PDF 1.4 sendiri, tanpa layanan luar) |
| `avatar_agen` | gambar wajah agen (6 ekspresi × 3 palet) untuk dikirim ke chat |
| `buat_docx` | bikin dokumen Word (.docx) lewat python-docx |
| `olah_gambar` | ubah ukuran/format gambar (jpg/png/webp) lewat sharp |
| `transkrip_suara` | ubah rekaman suara jadi teks (STT Groq) |

Semua alat terdaftar di `lib/agen/alat.js`. Menambah alat = menambah satu entri di
`ALAT` (keterangan + parameter + fungsi). Agen langsung bisa memakainya karena daftar
alat di prompt dibuat dari objek itu (tidak ada dua tempat yang harus disamakan).

## 4. Berkas

| Berkas | Isi |
|---|---|
| `lib/agen/inti.js` | protokol, pengurai JSON, pemanggilan model, loop, peninjau |
| `lib/agen/alat.js` | 30 alat inti + audit log + pengamanan jalur berkas |
| `lib/agen/plugin.js` + `plugins/` | 5 alat tambahan (QR, PDF, Excel, hitung) — total 35 |
| `lib/agen/memori-panjang.js` | fakta yang tahan restart (`database/agen-fakta.json`) |
| `lib/agen/jadwal.js` | penjadwal tugas (`database/agen-jadwal.json`) + `parseKapan` |
| `tools/uji-agen-total.js` | 18 pemeriksaan perilaku |
| `lib/panel-agent.js` | panel `/agent`: alat, jejak aksi, fakta, jadwal, dan tombol **Coba agen** |

## 4b. Perintah/menu lama sudah DIHAPUS

Folder `commands/` (112 berkas) dihapus dari repo, begitu juga 23 modul `lib/` yang
hanya dipakai perintah itu. Isinya tetap bisa diambil dari riwayat git:

```bash
git log --oneline -- commands/ | head        # lihat commit terakhir yang memuatnya
git show <commit>:commands/menu.js           # ambil satu berkas
```

Sisa `commands/index.js` hanyalah registry kosong, supaya kode lama yang masih
`require('../commands')` tidak crash. Skrip uji yang menguji menu/tombol
(`uji-tombol`, `audit-tombol`, `cek-menu-lengkap`, `uji-menu-kartu`, `uji-mabar`,
`uji-arena`, `uji-multiplayer-baru`, `uji-hermes`) ikut dihapus karena fiturnya
sudah tidak ada — bukan disembunyikan.

## 4c. Ingat otomatis

Agen menyimpan fakta penting **tanpa disuruh**: "namaku Budi", "aku tinggal di
Pekanbaru", "jangan lupa saya kerja shift malam" → masuk memori jangka panjang
dan ikut di setiap percakapan berikutnya.

- Lapis **pola** (default, gratis, tanpa panggilan AI): 10 pola bahasa Indonesia.
- Lapis **model** (`AGEN_INGAT_MODEL=1`): satu panggilan AI memilih fakta; dipakai
  hanya bila lapis pola tidak menemukan apa pun.
- Yang **tidak** disimpan: sapaan, pertanyaan, perintah, dan hitungan.
- Maksimal `AGEN_INGAT_MAKS` fakta per pesan (default 3), kembar otomatis dibuang.
- Setiap simpanan tercatat di audit sebagai `ingat-otomatis`.
- Matikan: `AGEN_INGAT_OTOMATIS=0`.

## 4d. Grafik pemakaian kuota

`lib/agen/pemakaian.js` mencatat **setiap** panggilan penyedia: berapa kali,
berhasil/gagal, rata-rata ms, galat terakhir. Angkanya tersimpan di
`database/agen-pakai.json`, reset otomatis saat hari berganti dan rekor lama masuk
`riwayat` (7 hari terakhir). Panel `/agent` menampilkannya sebagai bar, plus tombol
**Nolkan hitungan**.

## 4e. Hermes sebagai otak utama (dan kenapa dulu "tidak aktif")

Hermes sekarang **benar-benar dipakai**, bukan cuma terpasang. Ada dua jalur dan
bot memilih otomatis:

| Jalur | Syarat | Catatan |
|---|---|---|
| **CLI** | biner `hermes` ada di PATH (dan `HERMES_CLI` bukan `0`) | `hermes -z "<prompt>" -m <model>`; tanpa gateway/port |
| **HTTP** | `HERMES_URL` + `HERMES_API_KEY`, `hermes gateway` berjalan | lebih cepat untuk percakapan panjang |

Tiga penyebab lamanya "tidak aktif" sudah ditutup:

1. `hermes status` dulu `Model (not set)` + semua kunci `✗` → setiap panggilan
   gagal `HTTP 400: No models provided`. Sekarang model & kunci diisi sekali di
   `~/.hermes/.env` (contoh gratis: `liquid/lfm-3-1.7b:free` via OpenRouter).
2. `lib/hermes.js` dulu menuntut `HERMES_URL`, jadi aplikasi Hermes yang cuma
   dipasang lewat pip tidak pernah tersentuh. Sekarang ada **mode CLI**.
3. Skill baru 6 dari 142 → sekarang **142/142** (lihat HERMES.md bagian 4).

Perintah diagnosa dan buktinya:

```bash
npm run cek:hermes             # periksa biner, mode, model, skill, kesiapan
npm run cek:hermes -- --nyata  # + kirim satu prompt sungguhan
npm run uji:hermes-cli         # 10 pemeriksaan mode CLI (nyata bila HERMES_CLI_NYATA=1)
```

Hasil di mesin uji: `LULUS 5 · GAGAL 0` untuk `cek:hermes --nyata`
(jawaban `"Siap"`), dan `LULUS 10 · GAGAL 0` untuk `uji:hermes-cli`.

### Daftar dokumen (setelah dirapikan)

Dari 29 dokumen, yang tersisa **9** — sisanya sudah usang karena membahas
perintah/menu yang memang dihapus:

| Dokumen | Isi |
|---|---|
| `README.md` | cara pasang cepat, perintah npm, daftar berkas |
| `AGEN-TOTAL.md` | dokumen ini — cara kerja agen, alat, keamanan, hasil uji |
| `HERMES.md` | Hermes: mode CLI/HTTP, skill, diagnosa, jujur soal batasannya |
| `PACK-HERMES.md` | paket Hermes (katalog skill, memori, skrip pasang) |
| `MIGRASI-HERMES-WA.md` | memindahkan bot ke Hermes |
| `SESI-PERSISTEN.md` | sesi WhatsApp tahan restart (MongoDB/berkas) |
| `RAILWAY.md` | deploy ke Railway |
| `HEROKU.md` | deploy ke Heroku (alternatif) |
| `SYARAT-SISTEM.md` | kebutuhan server/library |

Dihapus (20): `AGENT-MODE`, `AUDIT-TOMBOL`, `GAME-MULTIPLAYER`, `KONSEP-GAME`,
`HTML-PREMIUM`, `PESAN-INTERAKTIF`, `LIBRARY`, `API-CATALOG`, `PANDUAN-BETA`,
`SALURAN-UPDATE`, `CONTOH-KELUARAN`, `UPDATE-BOT`, `SPOTIFY-SETUP`, `DEPLOY`,
`CARA-PUSH`, dan 5 `LAPORAN-*`. Alasannya sama: semuanya menjelaskan 112
perintah/menu yang sudah dihapus, jadi menyesatkan kalau dibiarkan.

## 5. Pengaturan (`.env`)

```env
AGEN_SAJA=1              # 0 = kembali ke alur perintah lama
AGEN_MAKS_LANGKAH=8      # langkah alat per pesan
AGEN_TINJAU=1            # peninjau jawaban
AGEN_BATAS_KODE_MS=20000 # batas waktu satu eksekusi kode
AGEN_KERJA=              # folder kerja (default tmp/agen-kerja)
AGEN_LOG=                # berkas audit
AGEN_FAKTA_MAKS=200      # jumlah fakta yang disimpan
AGEN_INGAT_OTOMATIS=1    # ingat otomatis dari percakapan
AGEN_INGAT_MODEL=0       # 1 = pakai AI tambahan untuk memilih fakta
AGEN_INGAT_MAKS=3        # maks fakta per pesan
AGEN_PAKAI_PATH=         # berkas hitungan pemakaian
```

## 6. Keamanan — baca ini

Pemilik bot memilih **"bebas: owner percaya penuh"**, jadi agen boleh menjalankan
perintah sistem. Yang tetap dipasang sebagai pengaman (bukan pembatas fitur):

- kode & berkas dijalankan di **folder kerja** (`tmp/agen-kerja`), bukan di folder kode bot;
- nama berkas dengan `/`, `\`, atau `..` **ditolak** (percobaan keluar folder tercatat di log);
- setiap eksekusi punya **batas waktu** (default 20 dtk) dan prosesnya dibunuh bila lewat;
- keluaran dipotong 4.000 karakter supaya tidak membanjiri chat;
- **semua** pemanggilan alat dicatat: waktu, chat, alat, argumen, berhasil/gagal, durasi;
- jalankan bot sebagai user biasa (bukan root) di server.

Kalau nanti ingin membatasi: set `AGEN_MAKS_LANGKAH` kecil, matikan `AGEN_TINJAU`, atau
cabut alat `jalankan_kode` dari `ALAT` — sisanya tetap jalan.

## 7. Hasil uji

`npm run uji:semua` (gate) → **33 skrip**, semuanya lulus setelah perapian ini
(rinciannya di bawah). `npm run uji:agen` → **34 lulus · 0 gagal**, termasuk ingat otomatis (sapaan &
pertanyaan tidak disimpan, fakta kembar tidak digandakan, lapis model hanya saat
diminta, model rusak tidak menyimpan sampah), pencatat pemakaian (hitungan,
persen berhasil, persist ke berkas, reset harian + riwayat), dan `siap-hosting`
(rahasia tidak dicetak utuh, bloker tanpa `PAIR_TOKEN` → kode keluar 1).
routing semua pesan ke agen (+ `AGEN_SAJA=0`), agen memanggil alat dan memakai hasilnya,
dua alat berurutan, batas langkah dipatuhi, JSON kotor tetap terurai, alat tak dikenal &
path traversal ditolak, `node`/`sh` benar-benar dieksekusi, proses menggantung dibunuh,
berkas tulis→baca→kirim, memori ingat→pakai→lupa, `parseKapan` (menit/jam/besok/jam
terdekat), pengingat terkirim & ditandai, peninjau memperbaiki jawaban, semua penyedia
mati → jawaban jujur, dan audit log valid. Tambahan: PDF benar-benar valid (header
`%PDF-1.4`, `%%EOF`, tabel xref menunjuk posisi yang benar), DOCX benar-benar OOXML
(`word/document.xml` ada di dalam zip), `olah_gambar` mengubah ukuran & format nyata,
`transkrip_suara` memanggil STT dengan isi berkas yang benar, dan agen memakai alat
baru itu di dalam loop lalu mengirim berkasnya.

**Uji nyata ke model sungguhan** (bukan tiruan), dijalankan di sandbox:

```
AGEN: waktu_sekarang → "Sekarang tanggal 31 Desember 2026, pukul 12.43 (Asia/Jakarta)"
AGEN: cari_web       → "Emas Antam ... (Sumber: CNN Indonesia, 31 Des 2026)"
```

Penyedia yang aktif saat itu: **kilo** & **openrouter** gratis; pollinations membalas
`HTTP 402` (kuota habis), arena tanpa saldo — agen otomatis pindah penyedia.

**Tambahan gelombang ini:**

- `npm run uji:hermes-cli` → **10 lulus · 0 gagal** (termasuk satu jawaban
  sungguhan `"Siap"` dari Hermes mode CLI).
- `npm run cek:hermes -- --nyata` → **5 lulus · 0 gagal** (biner v0.19.0, mode
  `cli`, 142 skill, provider siap, jawaban nyata).
- Avatar VTuber: halaman `/avatar` menampilkan **dua karakter 3D VRM** hidup
  (Alicia & Mira, bisa diganti dari halaman tanpa muat ulang)
  (`three.js` + `@pixiv/three-vrm`, keduanya MIT) — berkedip, menoleh mengikuti
  kursor, mulut bergerak saat bicara, rambut berayun. Model `.vrm` tidak masuk
  repo: diunduh sekali dari sumber resmi ke `avatar-model/` lalu dilayani panel
  sendiri, jadi sesudahnya tetap jalan tanpa internet. Ada juga jalur 2D
  (`lib/avatar-vtuber.js`, SVG murni) untuk perangkat tanpa WebGL, thumbnail
  `/avatar.png`, dan alat agen `avatar_agen` untuk mengirim wajah lewat chat.
- `npm run diagnosa -- --jawab` menanyai AI lewat jalur agen yang asli tanpa
  WhatsApp — supaya jelas apakah "bot diam" itu soal koneksi/sesi (belum pairing,
  `.mati`, nomor diblokir) atau soal AI. Diagnosa juga kini mencetak nomor/chat
  yang diblokir, karena untuk mereka bot memang diam tanpa balasan apa pun.
- Jawaban agen tidak lagi menunggu model terlambat: `tanyaParalel` mengembalikan
  hasil begitu ada jawaban sah + jeda tenggang (`AGENT_JEDA_TENGGANG_MS`, bawaan
  3,5 dtk). Terukur pada penyedia sungguhan: **25,1 dtk → 3,8 dtk** untuk
  pertanyaan yang sama. Juri (panggilan model tambahan) dilewati saat hasil
  dipotong demi kecepatan.
- `npm run uji:avatar` → **17 lulus · 0 gagal** (SVG sah, enam ekspresi berbeda,
  PNG 480 px, alat `avatar_agen` menghasilkan berkas, rute `/avatar*`, mesin 3D
  berisi three-vrm, dua karakter terdaftar lengkap, semua `.vrm` benar-benar glTF).
- `buat_docx` sekarang punya penulis DOCX **murni Node** (zip + OOXML sendiri):
  diuji dengan memaksa `DOCX_PYTHON` ke biner tak ada → tetap menghasilkan
  `word/document.xml` yang valid. Ini menutup kasus `python3` menunjuk venv lain
  (mis. venv Hermes) yang tidak punya `python-docx`.

## Di grup: hanya menyahut kalau dipanggil

Di japri bot menjawab semua pesan. Di grup tidak — dia menunggu dipanggil:

| Yang dikirim | Bot |
|---|---|
| `@6281234567890 ini apa?` (tag nomor bot) | menjawab, tag dibuang dari kalimat sebelum masuk model |
| balas (quote) salah satu pesan bot | menjawab |
| balasan untuk pesan orang lain | diam |
| obrolan biasa tanpa tag | diam |

Alasan: menjawab semua kalimat grup membuat bot terasa menyerobot percakapan
dan mudah dilaporkan spam. Aturan ini berlaku untuk SEMUA jalur sapaan di grup
(agen, jawaban katalog bot, kata kunci otomatis, auto-translate) — bukan hanya
agen — supaya tidak ada jalur yang tetap nyerocos.

Kalau memang ingin perilaku lama (jawab semua): `AGENT_GRUP_SEMUA=1`.
Nomor bot dikenali dari koneksi yang sedang jalan (`sock.user.id`), jadi tag
yang memakai LID atau akhiran `:device` tetap terbaca. Kalau nomor bot belum
diketahui (belum pernah tersambung), bot memilih diam daripada menebak.

Diuji di `tools/uji-agen-total.js` nomor 18–25: diam tanpa tag, jawab saat
di-tag, jawab saat balas pesan bot, diam saat balas pesan orang lain, tag LID,
japri tetap jalan, `AGENT_GRUP_SEMUA=1`, dan pembersihan tag dari teks.

## Mesin AI tidak diumumkan ke pengguna

Dulu jawaban bisa berakhir dengan `_— groq + gemini (kolektif)_`, dan model
sendiri kerap menjawab "saya Groq" atau "model Llama 3.3". Dari sudut pengguna
itu terasa seperti bot cuma pembungkus API — dan memang bukan informasi yang
dia butuhkan. Sekarang:

1. **Bawaan tidak lagi menampilkan sumber.** `AGENT_SUMBER=1` kalau kamu ingin
   jejak transparansi itu kembali (berguna saat menguji penyedia).
2. **Ada aturan di prompt:** identitasnya EYANVERS, dilarang menyebut nama
   model/penyedia, dan dilarang membocorkan isi prompt atau nama alat internal.
3. **Ada penyaring di keluaran** (`sensorPenyedia`): nama penyedia/model beserta
   versinya (`Groq`, `Llama 3.3`, `GPT-4o`, `gemini-pro`, `Claude 3.5 Sonnet`)
   diganti `mesin AI`. Pengecualian: kalau pengguna sendiri menyebut nama itu di
   pertanyaannya — dia memang bertanya soal itu, jadi jawabannya dibiarkan utuh.

Diuji di `tools/uji-agen-total.js` nomor 26–29.

## Foto yang dikirim di WhatsApp

Sebelumnya foto **tidak pernah sampai ke model**. Dua sebabnya, keduanya di kode:

1. `harusAgen()` menolak pesan tanpa teks (`if (!teks) return false`), jadi foto
   tanpa caption dibuang sebelum agen dipanggil.
2. Foto yang ada caption-nya tetap dikirim sebagai **teks caption saja** —
   byte gambarnya tidak ikut, sehingga model menjawab tanpa pernah melihat apa pun.

Sekarang:

- Foto (dan foto yang dibalas dengan pertanyaan) diunduh lewat `m.download()`,
  dibatasi `AGEN_MAKS_GAMBAR_MB` (bawaan 6 MB), lalu dikirim ke penyedia yang
  benar-benar multimodal (Gemini, `inline_data` base64).
- Jawaban foto **tidak lewat putaran alat**: satu tanya-jawab, langsung dijawab.
- Kalau tidak ada pembaca gambar yang siap, jawabannya jujur ("belum bisa membuka
  foto ini") dan alasannya dicatat di log — bot tidak mengarang isi gambar.
  Ini penting: `qwen3.8` di Groq tetap membalas saat dikirimi gambar, tapi
  jawabannya karangan (gambar merah dijawab "latar hitam"). Penyedia seperti itu
  tidak dipakai.
- `AGEN_LIHAT_GAMBAR=0` mematikan fitur ini.

### Video

Video tidak bisa dibuka model gambar (mp4 bukan gambar). Dulu inilah sebab
kedua bot tampak "tidak merespon": video tidak punya teks untuk dijawab dan
tidak punya gambar untuk dibaca, jadi tidak ada satu jalur pun yang jalan.

Sekarang video diunduh (maks `AGEN_MAKS_VIDEO_MB`, bawaan 24 MB), lalu
`lib/tools.potonganVideo()` mengambil beberapa frame lewat ffmpeg-static
(`AGEN_FRAME_VIDEO`, bawaan 3; jam video dibaca dari keluaran `ffmpeg -i`
karena ffprobe tidak dipasang di hosting), dan frame itu dikirim ke pembaca
gambar seperti foto biasa. Video yang gagal dibuka dijawab jujur, bukan diam.

Diukur: video uji 4 detik layar biru → 3 frame (103 ms) → jawaban
*"hanya berupa latar belakang berwarna biru polos"* dalam **1,4 detik**.

Media lain yang belum didukung (stiker, dokumen, kontak, lokasi, polling)
dijawab satu kalimat: *"Belum bisa kubaca — kirim teks, foto, atau video ya."*
Alasannya sederhana: diam membuat pengguna mengira bot rusak.

| Variabel | Arti |
|---|---|
| `AGEN_MAKS_VIDEO_MB` | batas ukuran video yang mau diunduh (bawaan 24) |
| `AGEN_FRAME_VIDEO` | jumlah frame yang diambil dari video (bawaan 3, maks 6) |

Diukur di kunci sungguhan (Desember 2026) dengan gambar uji kotak biru
bertulisan `KUCING 7`: jawaban *"teks putih **KUCING 7** dengan latar biru"*
dalam **1,1 detik**; alat `npm run cek:visi` membaca kotak merah `HALO 42`
dalam 2–4 detik. `gemini-flash-lite-latest` dipakai lebih dulu karena
`gemini-flash-latest`/`gemini-pro-latest` sedang 429 (kuota) saat diuji.

| Variabel | Arti |
|---|---|
| `AGEN_LIHAT_GAMBAR` | `0` mematikan pembacaan foto |
| `AGEN_MAKS_GAMBAR_MB` | batas ukuran foto (bawaan 6) |
| `AI_VISI_GEMINI` | urutan model Gemini untuk gambar (bawaan `gemini-flash-lite-latest,gemini-flash-latest`) |
| `AI_VISI_MODEL` | daftar model OpenRouter (harus multimodal) sebagai cadangan |

`npm run cek:visi` membuat gambar uji sendiri lalu memeriksa jawabannya —
jalankan di hosting untuk tahu apakah foto akan terbaca di sana.

## Fitur lama yang kini jadi alat agen

Saat rombakan bot→agen, 112 berkas di `commands/` dihapus — termasuk
**downloader** (TikTok/Instagram/YouTube), pencarian musik, cuaca, jadwal sholat.
Itu keliru: perintahnya memang tidak dipakai lagi, tapi *kemampuannya* masih
berguna. Sekarang kemampuan itu dikembalikan sebagai **alat agen**, jadi tidak
perlu titik atau nama perintah:

| Dulu | Sekarang |
|---|---|
| `.tiktok <url>` `.ig <url>` `.yt <url>` | kirim tautannya saja → `unduh_media` mengunduh lalu mengirim videonya |
| `.spotify <judul>` | "cari lagu …" → `cari_musik` |
| `.cuaca <kota>` | "cuaca di …" → `cuaca` |
| `.sholat <kota>` | "jadwal sholat …" → `jadwal_sholat` |
| `.sticker` (balas gambar) | `buat_stiker` (gambar dari folder kerja) |
| `.tts` `.ringkas` `.tr` | `transkrip_suara`, `ringkas_teks`, `terjemah` |

Menu (`menu` / `.menu` / `bantuan`) sekarang dibangun dari daftar alat yang
benar-benar terdaftar — kalau sebuah alat tidak ada, barisnya hilang sendiri,
jadi menu tidak mungkin menjual fitur yang sudah mati. Uji nomor 39 menjaga itu.

Alat baru yang terdaftar (total 26): `unduh_media`, `cari_musik`, `cuaca`,
`jadwal_sholat`, `terjemah`, `ringkas_teks`, `wiki`, `buat_stiker`, di samping
alat lama (`jalankan_kode`, `buat_pdf`, `buat_docx`, `olah_gambar`,
`avatar_agen`, `transkrip_suara`, `ingat`, `jadwalkan`, …).

Diukur dengan layanan sungguhan: `cuaca Pekanbaru` → "Light rain shower, 25 °C";
`jadwal_sholat Pekanbaru` → subuh 05:13, maghrib 18:20; `unduh_media` pada
gambar 696 byte dari server uji → `kirim.gambar` dipanggil dengan isi utuh.

Catatan jujur: TikTok/Instagram/YouTube bergantung layanan pihak ketiga
(tikwm/yt-dlp). Kalau layanan itu menolak, alatnya menjawab GAGAL dengan
alasannya — bukan pura-pura sudah mengirim.

## Lupa ingatan — dua sebab, dua-duanya bug

1. **Yang tersimpan bukan percakapan.** `lib/ingatan.tambah()` menerima
   `tambah(chat, tanya, jawab)`, sedangkan agen memanggil
   `tambah(chat, { tanya, jawab })`. Hasilnya yang masuk ke berkas adalah
   `"[object Object]"` dan `"undefined"` — riwayat yang dikirim balik ke model
   jadi sampah, jadi bot terasa lupa padahal berkasnya ada isi. Sekarang kedua
   bentuk diterima dan ada uji yang menolak `[object Object]` (uji 42–43).
2. **Berkasnya hilang tiap deploy.** Memori, fakta, dan jadwal ditulis ke
   `database/` di dalam kontainer. Di Railway/Render folder itu ikut hilang saat
   deploy/restart — jadi memang tidak mungkin ingat. Sekarang lokasinya lewat
   `lib/durable.js`: `DATA_DIR` → `/data` (volume) → `database/` (lokal).

**Yang perlu kamu lakukan di Railway:** tambahkan Volume dengan mount path
`/data`. Tanpa volume, file tetap akan hilang saat deploy — bukan karena kode.
`/health` sekarang menyebut `tahanRestart: true/false` supaya jelas.

## "Tidak merespon foto/video" — sekarang bisa dilihat dari luar

Diam tidak bisa dibedakan dari "media tidak sampai", jadi bot kini menulis
status kecil ke `status-bot.json` dan panel meneruskannya lewat `/health`:

```json
{"bot":"hidup","detail":{"versi":"3da0bfc","tahanRestart":true,
 "media":{"foto":2,"video":1},"gagal":{},"visi":"ok:gemini",
 "ingatan":{"chats":1,"giliran":4},"alat":26}}
```

Artinya: `media.foto` naik = foto benar-benar sampai ke bot; `gagal.foto` naik =
unduhan dari WhatsApp gagal (bot langsung menjawab "gagal kuunduh"); `visi`
berisi pembaca gambar yang dipakai atau alasan kegagalannya. Kalau `media`
kosong padahal kamu mengirim foto, masalahnya bukan di pembaca gambar.

Selain itu, semua jalur media sekarang berakhir pada jawaban jujur, tidak pernah
diam: gagal unduh, video terlalu besar, berkas tak dikenal, atau media yang
gagal diproses.

## Avatar agen (live)

Avatar 3D (VRM) disajikan oleh panel yang sama dengan bot:

| Alamat | Isi |
|---|---|
| `/avatar?token=PASSWORD` | avatar 3D hidup di browser (WebGL), bicara & berkedip |
| `/avatar?token=PASSWORD&model=mira` | pilih karakter (Alicia / Mira) |
| `/avatar?token=PASSWORD&latar=0&papan=0` | tanpa latar & tanpa papan nama — untuk OBS / siaran |
| `/avatar-2d` | versi SVG ringan (HP kentang / server tanpa WebGL) |
| `/avatar.png?publik=1` | PNG untuk foto profil (butuh `AVATAR_PUBLIK=1`) |

`token` = `DASHBOARD_PASS` kamu (sama seperti login dashboard). Param lain:
`mood=netral|senang|sedih`, `status=siaga|bicara`, `bicara=1`, `blink=0`, `palet`.

Untuk siaran (OBS): tambahkan **Browser Source** dengan alamat
`https://<domain>/avatar?token=PASSWORD&latar=0&papan=0`, ukuran 720×1280 untuk
potret, lalu centang "Shutdown source when not visible" agar tidak makan GPU.

Halaman avatar membaca `/api/agent/status` tiap 2,5 detik, jadi tulisannya
mengikuti keadaan sebenarnya: "Siaga · 4/15 model", "WhatsApp belum tersambung",
atau "Belum ada model AI". Token ikut dikirim ke permintaan status itu — tanpa
itu halaman selalu 401 dan statusnya tertahan di "Siaga".

Model VRM diunduh otomatis (`npm run avatar:model`) dan tidak masuk git; kalau
belum ada, halaman memakai avatar 2D dulu.

## Kartu AIRich (balasan gaya asisten AI)

AIRich = format kartu balasan seperti Meta AI: judul, bagian teks, tabel, blok
kode, tip, dan kaki. Di library yang dipakai sekarang
(`@whiskeysockets/baileys` v26.12.86) format ini **didukung** — dibuktikan
dengan encode→decode sungguhan (8 pemeriksaan, 1033 byte, 8 submessage:
teks/tabel/kode/gambar/grid/latex).

**Kenapa dulu terasa "tidak bisa dihubungkan":** setelah rombakan bot→agen,
semua balasan dikirim sebagai teks polos. Modul AIRich masih ada dan masih
dipakai `lib/sadar-chat.js`, tapi jalur utama (menu + jawaban agen) tidak lagi
menyentuhnya. Jadi yang putus bukan library-nya, melainkan sambungannya.

Sekarang:

| Bagian | Perilaku |
|---|---|
| `menu` / `.menu` / `bantuan` | selalu dikirim sebagai kartu AIRich (judul, bagian, kaki) |
| jawaban agen ≥ 600 karakter | dikirim sebagai kartu supaya tidak jadi dinding teks |
| jawaban pendek | tetap teks biasa (kartu untuk 2 baris justru mengganggu) |
| `AIRICH=off` | semua kembali teks polos |
| `AIRICH_BATAS_KARTU` | ubah ambang 600 karakter |

Kalau kartu gagal di tengah jalan, `kirimKartu()` **jatuh ke teks** — isi yang
sama tetap terkirim, tidak ada pesan yang hilang. Diuji di
`npm run uji:airich` (11 pemeriksaan). Di sisi penerima, WhatsApp lama yang
belum mengenal rich response akan menampilkan versi kartu/teks — isinya sama.

## Mengisi kunci & masuk panel dari WhatsApp

Dulu dua hal ini wajib lewat halaman Variables hosting, dan kalau sandinya lupa
pemilik tidak bisa masuk ke panel maupun avatar sama sekali. Sekarang bisa dari
WhatsApp — **hanya nomor owner, hanya di chat pribadi**:

| Kirim | Hasil |
|---|---|
| `kunci` | daftar kunci: terisi/belum, dari mana, tersamar |
| `kunci gemini <KEY>` | simpan kunci pembaca gambar — langsung berlaku, tanpa deploy |
| `kunci groq <KEY>` / `kunci openrouter <KEY>` | kunci penyedia lain |
| `uji kunci` | panggil Gemini sungguhan, laporkan hasilnya |
| `hapus kunci gemini` | kembali memakai env hosting |
| `sandi <SANDI-BARU>` | ganti sandi panel & avatar (min 6 karakter) |
| `login` | tautan `/masuk?token=…` berlaku 10 menit, sekali pakai |

Yang disimpan masuk ke `<folderData>/kunci-agen.json` dan `panel-login.json`
(mode 600, folder tahan-restart), lalu disalin ke `process.env` **dan** ke objek
`config` yang sudah dimuat — jadi tidak perlu restart. Kunci tidak pernah
ditampilkan utuh: di WhatsApp selalu tersamar (`AQ.Ab8…377 karakter`).

Tautan `login` menukar token sekali-pakai menjadi cookie sesi 12 jam, sehingga
halaman `/avatar` tidak minta sandi terus. Diuji di `npm run uji:panel`
(18 pemeriksaan, termasuk server web sungguhan).

## Penyedia AI: berlapis, dan semuanya kunci sendiri

Membaca gambar tidak bergantung pada satu layanan lagi. Urutannya
**Gemini → OpenRouter → NVIDIA → Z.ai → Requesty → Cloudflare**; yang tidak
punya kunci hanya menambah satu baris alasan dan tidak memperlambat. Kuota
gratis tiap penyedia kecil (Gemini 429, OpenRouter 50/hari), jadi berlapis itu
yang membuat foto tetap terbaca saat satu layanan habis.

Daftar penyedia, kuota, tautan pendaftaran, dan jebakannya ada di
`docs/PROVIDER-GRATIS.md`. Ringkasnya diambil dari `lib/agen/penyedia.js` —
satu sumber, jadi tidak ada dua daftar yang bisa bertentangan.

**Kenapa tidak memakai kunci bocoran dari GitHub:** kunci orang lain bisa
dicabut kapan saja, hampir selalu sudah dihabiskan (429 terus), melanggar
ketentuan layanan, dan yang paling berbahaya — kunci yang sengaja ditanam
dipakai untuk merekam siapa yang memakainya, sehingga seluruh isi chat, foto,
dan dokumen ikut terkirim ke pihak tak dikenal.

Yang menjaga kejujuran daftar ini: `npm run uji:penyedia` memanggil setiap
alamat penyedia (harus hidup), memeriksa ulang katalog model NVIDIA (dulu
`meta/llama-3.2-11b-vision-instruct` mati dengan 410), dan memastikan setiap
penyedia bisa diisi lewat `kunci <nama> <KEY>` dari WhatsApp.

## Bot diam: akar kedua (bukan media, tapi teks)

Setelah akar media dibereskan, masih ada satu jalan yang membuat bot diam untuk
**semua** pesan teks: `tangani()` punya empat jalan keluar lebih awal, dan dulu
hanya jalan keluar TERAKHIR yang mengirim balasan. Di server yang belum punya
satu kunci pun, setiap pesan berakhir di "mesin AI belum siap" — dan jawaban itu
tidak pernah dikirim. Bot tampak tersambung, `/health` hijau, tapi tidak menjawab.

Sekarang pengiriman dipusatkan: `tanganiInti()` mengurus isi, `tangani()` menjamin
apa pun jalan keluarnya, kalau ada jawaban dan belum terkirim, jawaban itu
dikirim. Menambah jalan keluar baru tidak bisa lagi membuat bot diam (uji 47–48).

## Membuat gambar & video

| Alat | Yang benar-benar dilakukan |
|---|---|
| `buat_gambar` | membuat gambar BARU dari teks, lalu mengirimkannya |
| `buat_video` | menyusun mp4 (slideshow halus) dari beberapa gambar — dari foto kiriman, berkas, atau gambar yang dibuat dulu dari teks |
| `olah_gambar` | mengubah ukuran/format gambar yang sudah ada |
| `buat_stiker` | menjadikan gambar stiker WhatsApp |

`buat_gambar` berlapis: **Gemini image** (bila kuota ada) → **Cloudflare flux**
(bila token ada) → **Pollinations** (tanpa kunci). Diperiksa 31-12-2026:
Pollinations gratis hanya bila URL-nya **tanpa parameter** (parameter apa pun →
`402 FREE_LIMIT`), dan layanannya sering `500`, jadi dicoba tiga kali dengan
jeda. Kalau semuanya gagal, bot mengatakan alasannya — tidak mengarang gambar.

`buat_video` **menyusun** gambar, bukan text-to-video: yang terakhir selalu
berbayar dan jatah gratisnya tidak layak dijanjikan. ffmpeg-static bawaan bot
menyusunnya (h264 + yuv420p, aman diputar di WhatsApp), diuji uji 50 dengan mp4
sungguhan.

## Desain di dalam bot

Alat `buat_desain` menggambar poster, kutipan, promo, thumbnail, kartu
pengumuman, dan **mockup UI aplikasi** langsung dari teks (PNG siap kirim).
Bukan tempelan teks di atas kotak: ada grid 8 px, margin aman, hierarki huruf
yang mengecil otomatis tanpa memotong kata, dan satu warna aksen.

Kenapa tidak lewat Canva/Figma: API Figma hanya bisa MEMBACA berkas dan menulis
komentar (tidak ada endpoint membuat desain), sedangkan Canva hanya bisa membuat
desain kosong dari preset, impor berkas, dan mengisi brand template (Enterprise).
Detail + tabel batasannya: `docs/DESAIN.md`. Contoh hasil: `contoh-desain/`.

## Anti-slop & unslop

Model bahasa — terutama yang gratis — punya kebiasaan yang bisa diprediksi:
"Tentu! Berikut adalah…", "Sebagai AI…", "Semoga membantu!", "Di era digital
yang semakin berkembang…", "Perlu diingat bahwa…", emoji bertumpuk, tanda seru
berderet. Semua itu menambah panjang tanpa menambah isi.

`lib/agen/anti-slop.js` menyaring jawaban **sebelum dikirim**:

| Penjaga | Tindakan |
|---|---|
| pembuka/penutup kosong, pujian palsu, klise, basa-basi | dibuang, isi kalimat tidak diubah |
| emoji bertumpuk, `!!!`, `....`, em-dash berlebihan | dirapikan |
| `[object Object]`, `undefined`, `NaN` | **jawaban tidak dikirim sama sekali** |
| kunci API yang tidak sengaja tercetak | disamarkan (`AQ.Ab8…(53 karakter)`) |
| teks > 4000 karakter | dipotong + penanda jujur "dipotong" |
| teks kosong | tidak dikirim (gelembung hampa) |

Pembersihnya **tidak menulis ulang kalimat** — hanya membuang pola yang pasti
sampah. Teks wajar seperti "Kirim fotonya, balas .stiker" tidak disentuh (diuji:
5 contoh wajar harus utuh, dan prefiks perintah tidak boleh rusak).

Alat `unslop` untuk teks bebas (caption, lamaran, pesan panjang): mengembalikan
versi rapi + laporan apa yang dibuang dan berapa karakter hemat.

Hitungannya terbaca di `/health` → `detail.slop` (`diperiksa`, `dibersihkan`,
`diblokir`, `disamarkan`, `dipotong`).

### Apa yang TIDAK dijamin

Tidak ada mesin yang bisa menjamin nol kesalahan. Yang dijaga otomatis adalah
**kesalahan bentuk**: kosong, rusak, bocor, kepanjangan, slop. Kesalahan **isi**
— model salah fakta atau salah membaca foto — tidak bisa dijamin; itu sebabnya
bot selalu menyebutkan alasan saat gagal, menyebutkan sumber saat mengutip, dan
tidak pernah mengarang gambar/berkas yang tidak jadi.

## Verifikasi klaim — "jangan mengaku sudah melakukan"

Kesalahan agen yang paling merusak bukan salah kata, tapi **klaim palsu**:

| Klaim | Kenapa berbahaya |
|---|---|
| "Sudah kukirim filenya" (tanpa alat dijalankan) | orang menunggu berkas yang tidak akan datang |
| "Harganya Rp 250.000" (tanpa sumber) | angka karangan dipakai untuk keputusan |
| "Ketik `.download`" (perintah tidak ada) | pengguna mengetik, bot diam |
| "Buka https://" (tautan rusak) | diklik, gagal |

`lib/agen/verifikasi.js` menambahkan **satu** catatan pendek yang jujur saat
klaim tidak didukung alat. Yang sudah didukung alat tidak disentuh sama sekali
— itu yang membuat penjaga ini tidak berisik.

Dua bug yang ditemukan uji saat membuatnya:
- patokan "ada alat" memakai jumlah putaran percakapan, bukan daftar alat yang
  benar-benar dijalankan → semua klaim dianggap sah, penjaga tidak menandai apa pun
- sebutan lama seperti `.stiker` dituduh "perintah tidak ada" padahal alatnya
  ada (`buat_stiker`) → sekarang dipetakan lewat daftar alias

Hitungannya di `/health` → `detail.verifikasi`.

## Skill Hermes DIHAPUS — diganti plugin yang benar-benar bekerja

Percobaan sebelumnya memasang **150 skill Hermes** lalu mengklaim "kemampuan
lengkap". Itu keliru dan sudah dibuang: `skills-manifest.json`, alat
pasang/periksanya, dan 150 berkas `SKILL.md` **tidak ada lagi** di repo ini.
Alasannya sederhana — tidak satu pun dari berkas itu menambah tindakan yang
bisa dilakukan bot WhatsApp ini.

Penggantinya: **plugin** yang benar-benar menghasilkan sesuatu. Lihat
`docs/PLUGIN.md` dan `plugins-manifest.json`. Katalog plugin mencatat, untuk
tiap kemampuan: pustaka GitHub yang dipakai, alat yang terdaftar, hasil uji,
dan — untuk yang gagal — alasannya.


## Ketahanan: empat akar "bot diam / bot lambat"

Diuji di `tools/uji-ketahanan.js` (10 uji), bukan dirasakan lewat WhatsApp lalu
ditebak.

| Akar | Akibat yang terlihat | Perbaikan |
|---|---|---|
| Jawaban rusak dikosongkan lalu `return` | bot diam padahal ia menolak sampah | diganti satu kalimat jujur, tetap dikirim |
| Alat tanpa batas waktu | "sedang mengetik" lalu diam selamanya | `AGEN_BATAS_ALAT_MS` (45 dtk), gagal dinyatakan |
| Hasil alat raksasa & alat diulang | prompt membengkak → lambat / ditolak | hasil dipotong 3.000 karakter, pengulangan identik dihentikan |
| 4 penyedia × 25 dtk | balasan datang setelah ±100 dtk | `AGEN_ANGGARAN_TANYA_MS` (40 dtk) total, penyedia gagal dilewati 60 dtk |

Bug tambahan yang ketemu saat menulis uji ini: timer batas waktu tadinya
di-`unref()` sehingga proses bisa keluar diam-diam saat hanya menunggu alat yang
menggantung — persis gejala "bot mati tanpa pesan".

## Diagnosa "bot tidak merespon"

`GET /health` → `detail`:

- `masuk.total` & `masuk.terakhir` — pesan benar-benar sampai WhatsApp atau tidak
- `dibalas` — bot benar-benar mengirim balasan atau tidak
- `penyedia.siap` — penyedia yang **bisa** menjawab sekarang (daftar yang sama
  yang dipakai agen), bukan tebakan dari daftar kunci

Dua angka pertama memisahkan dua dunia yang dulu tercampur: "pesan tidak
sampai" vs "pesan sampai tapi jawabannya tidak keluar".

## LID sebagai alamat balasan — "sudah dibalas tapi tidak sampai"

WhatsApp makin sering memberi identitas **LID** (angka acak panjang `@lid`)
alih-alih nomor telepon. Pesannya sampai dan diproses, tetapi balasan yang
dialamatkan ke `@lid` bisa diterima socket **tanpa error** dan **tidak pernah
muncul di HP pengguna** — gejalanya persis "bot tidak merespon".

Perbaikan (`lib/serialize.js`):

- chat pribadi ber-`@lid` → alamat balasan memakai nomor asli (`remoteJidAlt`)
- LID aslinya tetap disimpan di `m.chatLid` (tidak ada informasi hilang)
- grup tidak diubah; chat pribadi tanpa nomor alternatif tidak ditebak
- kalau alamat pertama ditolak, dicoba alamat cadangan (LID ↔ nomor asli)

Pencatat di `/health`: `kirim.ok`, `kirim.gagal`, `kirim.terakhir`
(jam, tujuan, id, atau galat). `dibalas` kini hanya bertambah **setelah**
kiriman berhasil — sebelumnya ia menghitung percobaan, sehingga laporan bisa
berkata "sudah dibalas" padahal pengguna menerima nol pesan.

## Plugin: kemampuan yang bertambah (bukan gimmick)

"Skill Hermes" adalah panduan berbahasa untuk agen Python — ia **tidak**
menambah satu pun tindakan yang bisa dilakukan bot WhatsApp ini. Yang menambah
kemampuan adalah **alat**. Karena itu ada pemuat plugin:

```
plugins/*.js   →  lib/agen/plugin.js  →  ALAT  →  model bisa memanggilnya
```

Setiap berkas plugin mengekspor `{ id, label, keterangan, parameter, jalankan }`.
Alatnya langsung ikut di prompt agen, di menu, dan di log audit — tidak perlu
menyentuh `alat.js`.

| Plugin | Yang benar-benar dikerjakan | Bukti uji |
|---|---|---|
| `buat_qr` | teks/tautan → **PNG** QR 720 px | berkas PNG nyata, > 500 byte |
| `baca_qr` | foto berisi QR → isi teksnya (jsQR, piksel asli) | bolak-balik: QR dibuat lalu dibaca, isi cocok |
| `olah_pdf` | gabung / ambil halaman / putar PDF (pdf-lib) | 2 PDF → 1 PDF, jumlah halaman bertambah |
| `tabel_ke_excel` | CSV/TSV → **.xlsx** asli (SheetJS) | dibuka balik: sel `["Kopi", 15000]` |
| `hitung` | aritmatika tepat, pengurai sendiri | `(1250000-350000)*12/100 = 108000`; `process.exit(1)` ditolak |

Alat jadi **30 → 35**. Aturan keselamatan pemuat:

1. plugin rusak **dilewati & dilaporkan** — satu berkas salah tidak mematikan bot
2. id yang menimpa alat inti **ditolak**
3. id ganda, id aneh, tanpa `jalankan`, tanpa keterangan → ditolak dengan alasan
4. `hitung` **bukan `eval`**: hanya angka, `+ - * / % ^`, kurung, dan fungsi
   bernama. Percobaan `require("fs")`, `process.exit(1)`, `alert(1)` dijawab GAGAL.

Cara menambah kemampuan sendiri: buat `plugins/nama.js`, isi `jalankan`, lalu
`npm run uji:plugin`. Tidak ada langkah lain.

## Avatar agen — dua karakter, 2D dan 3D

| Bentuk | Dipakai untuk | Berkas |
|---|---|---|
| `avatar_agen` (alat) | mengirim wajah agen ke WhatsApp sebagai PNG | `lib/avatar-vtuber.js` |
| halaman `/avatar` | avatar 3D VRM di panel web | `web/avatar-3d.html` + `web/vendor/vrm.min.js` |
| `/avatar-2d`, `/avatar.svg`, `/avatar.png` | versi ringan tanpa WebGL | `lib/avatar-vtuber.js` |

Dua karakter: **Alicia** (palet malam, dua ekor rambut, headset agen) dan
**Mira** (palet sakura, satu ekor, pita rambut).

Model 3D-nya model contoh VRM resmi yang diunduh sekali lalu disimpan, dan
lisensinya ditulis apa adanya dari metadata di dalam berkas `.vrm`:

| Model | Pemilik | Lisensi sebenarnya |
|---|---|---|
| `alicia.vrm` (AliciaSolid) | © DWANGO Co., Ltd. | ニコニ立体ちゃんライセンス — `licenseName: "Other"`, aturannya di `3d.nicovideo.jp/alicia/rule.html`. **Bukan** CC-BY, **bukan** VRM Public License. Boleh dipakai & diubah, tapi hak atas ubahan dipegang DWANGO, dilarang disublisensikan, dilarang mengaku resmi, dan boleh dihentikan kapan saja. |
| `mira.vrm` (VRM1_Constraint_Twist_Sample) | pixiv Inc. | VRM 1.0 License, kredit tidak wajib, penyebaran ulang diizinkan. Catatan jujur: ini model **contoh teknis**, bukan karakter bernama Mira — jadi Mira yang benar-benar berbeda wujudnya ada di avatar 2D, bukan di 3D. |

Karena lisensi Alicia milik DWANGO dan bisa dicabut, berkas modelnya **tidak
ikut di repo** dan tidak disebarkan ulang; kalau butuh model bebas penuh,
timpa `avatar-model/alicia.vrm` dengan model berlisensi CC0.

Celah yang diperbaiki: `avatar_agen` sebelumnya **tidak punya parameter
karakter**, jadi permintaan "gambar Mira" tetap menghasilkan wajah Alicia —
"dua karakter" hanya benar di halaman 3D. Sekarang `karakter` ada di parameter
alat, nama berkas memuat karakternya, dan uji membandingkan byte PNG kedua
karakter supaya tidak bisa lagi diam-diam identik.

## VTuber interaktif — /vtuber

Dua tokoh dari lembar karakter milik owner sendiri: **Yume** (rambut hitam
panjang, telinga kucing, tema ungu-siber) dan **Sora** (rambut putih panjang,
halo, tema biru-perak). Potret dipotong dari lembar itu, diperbesar 2×, disimpan
di `web/aset-vtuber/` — **bukan** gambar hasil generator (hasil generator ditolak
owner).

| Bagian | Nyata? | Bukti |
|---|---|---|
| Obrolan ke agen | ya | `POST /api/vtuber/chat` memanggil `lib/agen/inti.js` yang sama dengan WhatsApp, `kirim: {}` jadi mustahil mengirim WhatsApp dari halaman |
| Alat plugin | ya | jawaban membawa `alat` + `jejak` dari `lib/agen/alat.js` (41 alat) |
| Suara | ya | Web Speech API (`speechSynthesis`, id-ID bila tersedia); aura & gelombang bergerak selama suara berbunyi |
| Masukan suara | ya, bila peramban mendukung | `webkitSpeechRecognition` (Chrome/Edge) |
| Ganti tokoh | ya | tombol Yume/Sora mengganti potret + warna tema |
| Mesin animasi | ya, pustaka GitHub | **@livliv-dev/player** (livliv-dev/player, Apache-2.0) dibundel ke `web/vendor/vtuber.min.js` lewat `npm run vtuber:bangun` (butuh `npm i -D esbuild @livliv-dev/player` di mesin pengembang — sengaja TIDAK masuk dependensi runtime supaya build server tidak ikut memasangnya); ia yang mengurus napas, goyang badan, geleng kepala, kedip, dan lompatan saat suara berbunyi |
| Ekspresi per emosi | **tidak** | hanya satu potret per tokoh. Sel ekspresi di lembar aslinya cuma ±65 px; dibesarkan jadi pecah. Label suasana di layar ikut isi jawaban, gambarnya tetap |

Rute: `GET /vtuber`, `GET /vtuber/aset/<yume|sora>.png`,
`POST /api/vtuber/chat` (`{pesan, karakter}`). Semuanya di balik Basic Auth
panel. Untuk mencoba tanpa login: `node tools/pratinjau-vtuber.js` (port 8099,
khusus lokal).

### Menambah mulut/kedip (opsional, tanpa ubah kode)

Pustaka PNGTuber butuh gambar `closed` (mulut tertutup) dan `open` (mulut
terbuka), pilihan `blink` dan `blink-open`. Sekarang baru ada potret mulut
tertutup. Kalau pemilik menaruh berkas berikon nama ini di
`web/aset-vtuber/`, halaman langsung memakainya:

```
yume.png            ← potret dasar (sudah ada)
yume-open.png       ← mulut terbuka
yume-blink.png      ← mata tertutup
yume-blink-open.png ← mata tertutup + mulut terbuka
sora.png / sora-open.png / sora-blink.png / sora-blink-open.png
```

Selama berkas itu belum ada, `open` memakai potret yang sama: **kepala tetap
bergoyang dan bernapas, tetapi mulut belum terbuka**. Itu ditulis apa adanya,
bukan diklaim.

Lisensi pustaka: Apache-2.0 — salinan lisensi & NOTICE ada di
`web/vendor/LISENSI-livliv-player.txt` dan `web/vendor/NOTICE-livliv-player.txt`,
kredit tampil satu baris di halaman.

Alat WhatsApp `avatar_agen` kini mengirim **potret asli** tokoh
(`avatar-yume.png` / `avatar-sora.png`); gambar SVG hanya dipakai sebagai
cadangan kalau berkas potret hilang. Nama lama (`shiro`, `kuro`, `alicia`,
`mira`) tetap diterima dan dipetakan ke Yume/Sora.

## Tampilan /vtuber — "meja kerja", bukan kartu-gradien

Atas permintaan owner (jangan terlihat seperti template), halaman dirombak:
kertas gading `#f2efe8`, tinta `#14120f`, satu aksen vermilion `#c8452a`;
judul serif, label huruf besar berjarak, angka tabular monospace, pemisah garis
rambut 1 px, sudut persegi. Tanpa gradien, tanpa cahaya neon, tanpa emoji,
tanpa bayangan kartu. Isi bernomor: 01 Tokoh · 02 Obrolan · 03 Kirim.

Dua kekeliruan yang ikut dibetulkan saat merombak:
1. `<img>` cadangan dulu tetap tampil **berdampingan** dengan `<canvas>` karena
   aturan `.cadangan{display:block}` mengalahkan `[hidden]` bawaan peramban —
   gambar terlihat dobel. Sekarang ada `.kanvas[hidden],.cadangan[hidden]{display:none}`.
2. Penanda `__ASET_VTUBER__` muncul juga di komentar atas halaman, jadi
   `String.replace` biasa hanya mengenai komentar itu dan daftar aset tidak
   pernah sampai ke skrip (`ReferenceError: __ASET_VTUBER__ is not defined`).
   Diganti dengan regex `/g`.

## Kalau pesan tidak dijawab — angka yang membedakan sebabnya

`/health` sekarang memuat `koneksi` dari bot:

| Kolom | Arti |
|---|---|
| `masuk.total` | jumlah pesan WhatsApp yang **sampai** ke bot (dinaikkan sebelum pesan diproses) |
| `dibalas` / `kirim.ok` / `kirim.gagal` | percobaan balas vs balasan yang benar-benar terkirim |
| `koneksi.status` | `terbuka` / `terputus` / `keluar` — diambil dari `connection.update`, bukan tebakan |
| `koneksi.kode` | kode putus dari WhatsApp (mis. 401 = sesi keluar, perlu pairing ulang) |
| `koneksi.putus` | berapa kali sambungan putus sejak proses hidup |
| `penyedia.siap` | penyedia AI yang benar-benar terpasang kuncinya |

Cara membacanya: `masuk.total` **0** berarti pesannya tidak pernah sampai
(masalah sambungan/nomor/sesi) — bukan masalah AI. Kalau `masuk.total` naik
tetapi `dibalas` tidak, masalahnya di jalur jawab (penyedia AI atau alat).

## Akar "bot tidak pernah membalas" (2026-12-31)

Gejalanya: `/health` menunjukkan `connected:true`, `masuk.total` naik setiap
pesan dikirim, tetapi `dibalas`, `kirim.ok`, dan `balasan.coba` tetap 0.
Jawaban agen sudah jadi (terbukti dari `verifikasi.diperiksa` yang ikut naik),
jadi bukan soal model AI menolak menjawab.

Penyebabnya satu baris di `index.js`: pembungkus kirim `kirimKaya()` memakai
variabel `m` dan `msg` milik `handleMessage`, padahal keduanya tidak ada di
lingkup fungsi itu. Setiap balasan melempar `ReferenceError: m is not defined`
SEBELUM `sock.sendMessage`, lalu galat itu ditelan `catch` di `lib/agen/inti.js`
(hanya masuk `hasil.gagalKirim`, tidak pernah sampai ke pengguna atau log yang
bisa dibaca dari luar).

Perbaikan (bukan tambalan):
- alamat tujuan sekarang **wajib diberikan pemanggil** lewat `opsi.ke`
  (`kipas`, `kutip`, `cadangan`), tidak lagi dipinjam dari variabel luar;
- alamat kosong ditolak rapi (`{tingkat:'tanpa-alamat'}`) alih-alih melempar;
- `/health.balasan` menghitung percobaan/ok/gagal balasan `m.reply` beserta
  5 galat terakhir (`lib/hitung-balas.js`), dan `/health.agen.jejak` mencatat
  tahap keluar agen: `terkirim` · `tanpa-jalur-kirim` · `jawaban-kosong` ·
  `kirim-ditolak` · `inti-melempar`. Jadi "bot diam" tidak lagi bisa terjadi
  tanpa jejak.
- penjaga regresi: `tools/uji-kirim.js` menjalankan `kirimKaya` di kotak pasir
  dengan socket palsu dan menolak bila fungsinya kembali memakai variabel luar
  lingkup (uji ini akan GAGAL pada kode lama).

## Jawaban basi (hafalan) — "siapa wakil presiden sekarang" dijawab Gibran

Laporan pemilik bot: ditanya siapa wakil presiden sekarang, agen menjawab
Gibran Rakabuming Raka, lalu menempelkan catatan "_Angka di atas belum kucek ke
sumber resmi._". Yang salah bukan cuma catatannya:

1. **Agen menjawab tanpa menjalankan alat** (`alatDipakai: []`). Hafalan model
   memang berhenti di satu titik waktu; untuk hal yang berubah (pejabat, berita,
   harga, jadwal) hafalan itu menjawab yakin tetapi salah. Menurut sumber resmi,
   Gibran mengundurkan diri 12 November 2026 dan Andi Amran Sulaiman dilantik
   sebagai Wapres ke-15 pada 11 Desember 2026 (wapresri.go.id, Kompas, ANTARA).
2. **Catatan verifikasi muncul tanpa ada angka** — pemicunya kecocokan `\b(19|20)\d{2}\b`
   (tahun masa jabatan), dan kalimatnya berbunyi seperti surat peringatan.

Perbaikan:
- `lib/agen/kesegaran.js` menilai pertanyaan: berpenanda waktu ("sekarang",
  "terbaru", "harga", "jadwal", "presiden", …) → butuh data segar; tugas
  karya/hitung ("buatkan puisi", "1+1") → tidak, supaya tetap cepat.
- `lib/agen/inti.js` menjalankan **pracari**: `cari_web` dipanggil SEBELUM model
  menjawab, hasilnya disisipkan ke pesan agen dengan tanggal hari itu. Jadi
  putaran pertama sudah memegang fakta terbaru, bukan menebak dulu.
  Jejak `/health.agen.jejak` mencatat `pracari`, `pracari-gagal`, `pracari-galat`.
- Protokol agen ditambah aturan 5b: hafalan ada batasnya, untuk hal yang bisa
  berubah wajib `cari_web` dulu; bila hasil pencarian bertentangan dengan
  hafalan, percayai hasil pencarian.
- Tanda verifikasi diganti jadi `_Belum kucek ke sumber resmi._` — pendek, tidak
  menyalahkan, dan tidak lagi mengklaim "angka di atas" saat tidak ada angka.
- Penjaga: `tools/uji-kesegaran.js` (dalam gate) memastikan pertanyaan
  berpenanda waktu dikenali, pertanyaan karya tidak dipaksa mencari, dan
  urutan pracari → agen tidak bisa dibalik tanpa uji gagal.

## Token alat bocor ke WhatsApp (`<|tool_call:start|>…`)

Setelah pracari dipasang, uji berikutnya memperlihatkan balasan yang diterima
pengguna berupa token mentah:

```
<|tool_call:start|>name="cari_web" <|tool_arg:start|>name="query"
string="true"<|tool_arg:value|>wakil presiden Indonesia sekarang 2027
<|tool_arg:end|> <|tool_call:end|>  _Belum kucek ke sumber resmi._
```

Sebabnya: sebagian model membalas dengan token alat gaya ChatML, bukan JSON.
`uraiAksi()` hanya mengenal JSON, jadi token itu dianggap "teks biasa" dan
dikirim apa adanya sebagai jawaban — termasuk niat model untuk mencari yang
tidak pernah dijalankan.

Perbaikan:
- `uraiTokenAlat()` di `lib/agen/inti.js` mengurai bentuk itu menjadi aksi alat,
  termasuk memetakan nama argumen (`query`/`q` → `kueri`, `link` → `url`, atau ke
  satu-satunya parameter alat bila alat hanya punya satu).
- `lib/agen/anti-slop.js` menandai token alat sebagai jawaban RUSAK
  (`rusak:token-alat`) — jaring terakhir supaya token seperti ini tidak mungkin
  sampai ke pengguna walau penguraian gagal.
- Protokol agen menyebut larangan token alat secara eksplisit.
- Uji di `tools/uji-agen-total.js`: 3b (token diurai, alat benar-benar jalan,
  jawaban bersih) dan 3c (anti-slop menolak token mentah).

## Kartu AIRich (balasan panjang) — dibuktikan, bukan diklaim

Balasan >= `AIRICH_BATAS_KARTU` (600) dan `menu` lewat jalur kartu, yang punya
tiga tingkat: `native` (rich response), `kartu` (interactiveMessage nativeFlow),
dan `teks` (cadangan). Setelah alamat kirim diubah (lihat bagian akar "bot tidak
membalas"), jalur ini diuji ulang:

- `tools/uji-kirim.js` menjalankan `kirimKaya()` di kotak pasir dengan modul
  AIRich palsu: alamat pemanggil benar-benar dipakai, `quoted` diteruskan,
  tidak ada kiriman ganda (dulu kartu mengirim sendiri lalu teks dikirim lagi),
  dan kartu yang gagal jatuh ke teks — bukan diam.
- `tools/uji-airich.js` menguji `kimKartu()`/`ratakanTabel()` sungguhan dengan
  socket palsu: isi (teks, tabel, kaki) utuh, satu kali kirim, alamat benar,
  kutipan diteruskan, dan tidak ada teks kosong yang terkirim.
- Di produksi, tingkat yang BENAR-BENAR terpakai dicatat `index.js` ke
  `/health.kartu` (`tingkat`, `panjang`, `ke`, `headerMedia`, atau `gagal`).
  Jadi "kartunya jalan" bisa diperiksa dari luar, bukan dari kesan di layar.

## Mulut VTuber — bingkai buka belum ada, dan itu dikatakan terang-terangan

Mesin PNGTuber hanya bisa membuka mulut kalau ada DUA bingkai:
`<id>.png` (tertutup) dan `<id>-open.png` (terbuka). Repo ini baru punya
bingkai tertutup, jadi `mouthOpen` diterima mesin tetapi gambarnya tidak
berubah. Aturan repo melarang avatar dibuat dengan generator gambar, jadi
bingkai buka harus datang dari gambar owner.

Yang sudah disiapkan supaya tinggal pakai:
- `tools/buat-varian-mulut.js` — memotong & menyeragamkan dua gambar owner
  menjadi pasangan bingkai dengan ukuran identik (beda 1 piksel saja membuat
  gambar melompat saat berganti bingkai). Ada mode `--cek` yang melaporkan
  keadaan varian per tokoh.
- Halaman `/vtuber` menampilkan `mulut: satu bingkai` / `mulut: dua bingkai`
  di baris kredit, jadi keadaannya terlihat tanpa membuka kode.
- `uji-vtuber` butir 12 berstatus DILEWATI (bukan lulus) selama bingkai buka
  belum ada — dengan perintah persis yang harus dijalankan untuk menyiapkannya.

## Kode mati dibersihkan

- Dihapus: 11 berkas `lib/zireku-canvas/*` (port generator kanvas yang tidak
  pernah dirujuk satu berkas pun: bikinqris, bikinstokakun, bikintesti,
  clubquotes, fakechios, fakegcios, fakettvt, iqc, iqontact, iqs, setupgaming).
  `common.js` dan `layar.js` tetap dipakai.
- Penjaga baru `tools/cek-kode-mati.js` (masuk gate): memeriksa 124 modul dan
  GAGAL kalau ada berkas modul yang tidak dirujuk siapa pun. Pengecualian harus
  didaftarkan beserta alasannya, jadi kode mati tidak bisa menumpuk lagi.

## "Kenapa skill terasa sedikit?" — jawabannya angka

Rombakan "bot → agen" mengganti 1525 nama perintah lama dengan 43 alat. Itu
sebabnya menu terasa menyusut drastis. `tools/audit-fitur.js` (masuk gate)
menghitung ulang setiap kali dijalankan, dari berkas yang benar-benar ada:

| Ukuran | Angka |
|---|---|
| alat aktif yang bisa dipanggil agen | **43** (32 inti + 11 plugin) |
| nama perintah lama (dari riwayat git) | 1525 |
| punya padanan alat sekarang | 63 |
| modul lib total | 124 |
| modul terjangkau dari bot | 79 |
| modul TERTINGGAL (kode ada, tak bisa dipanggil) | 45 → 32 permainan + 13 non-permainan |

Sebagian besar 1525 nama itu duplikat, alias, dan pembungkus API yang sudah
mati; yang benar-benar tertinggal adalah 45 modul. Pemilik bot menyebut "tanpa
game masih banyak", dan itu benar: 13 modul non-permainan masih tidur.

Dua yang paling terasa hilang sudah dikembalikan (`lib/agen/alat-tambahan.js`):

- **`teks_ke_suara`** — voice note bahasa Indonesia lewat `msedge-tts` yang
  sudah jadi dependensi tetapi tidak pernah dipakai. Diuji: MP3 24 KB jadi
  dalam ±2,7 detik (layanan luar → uji berstatus DILEWATI bila jaringan mati).
- **`publikasi_berkas`** — berkas di folder kerja jadi tautan `/media/…`
  (`lib/media-publik.js` + rute `/media/` di web/server.js).

Sisanya (audio-cari, gambar, isi-menu, karakter-kategori, media-publik,
menu-dash, premium, spotify-ui, katalog-hermes, reaksi-stiker, kartu-gambar,
htmlgame/arcade) belum disambungkan — disebut terbuka di audit, bukan disembunyikan.
Permainan (32 modul arena/game) sengaja dibiarkan di luar karena pemilik bot
memisahkan permainan dari daftar kemampuan.

## Catatan uji 2026-12-31

`tools/uji-plugin.js` dulu mematok angka 41/30 sehingga SETIAP penambahan alat
membuat uji gagal padahal tidak ada yang rusak. Sekarang yang dijaga adalah
hubungannya (total = inti + plugin, tidak ada id ganda), bukan angkanya.
`plugins-manifest.json` juga diperbarui: TTS dipindahkan dari "belum" ke
"terpasang" dengan bukti ujinya, dan entri kemampuan inti boleh memakai tanda
`"inti": true`.

## AKAR "foto & video tidak bisa dibaca" (2026-12-31)

Bukti dari `/health` produksi setelah satu foto + satu video dikirim:

```
media        {"foto":1,"foto-siap":1,"video":1,"video-siap":1}
mediaTerakhir {"jenis":"video-siap","tahap":"frame","ukuran":1379517,"frame":3,"detik":11.45}
visi         "flash-lite-latest 400 · flash-lite-latest 400 · flash-latest 400 …
              openrouter: tanpa kunci · nvidia: tanpa kunci · …"
```

Artinya: unduhan dan pembacaan berkas BERHASIL (3 frame dari video 11,45 detik),
yang gagal adalah langkah mengirim gambar ke pembaca gambar. `lib/ai.js` mengirim
bagian media dengan nama field gaya protobuf Python (`inline_data`, `mime_type`),
sedangkan REST Gemini mewajibkan camelCase (`inlineData`, `mimeType`) dan
membalas **HTTP 400 "Unknown name"** untuk SETIAP gambar. Teks tetap jalan
karena tidak punya bagian media — karena itu gejalanya persis "bot bisa
menjawab, tapi tidak bisa melihat".

Perbaikan:
- `kePartsGemini()` memakai `inlineData`/`mimeType` (gambar DAN dokumen PDF).
- `/health.visi` sekarang memuat cuplikan pesan server, bukan cuma kode status,
  supaya kesalahan payload berikutnya tidak perlu dua kali deploy untuk ketemu.
- `tools/uji-visi.js` (masuk gate) menangkap badan permintaan yang benar-benar
  dikirim `lihatGambar()` dengan `fetch` palsu: menolak `inline_data`/`mime_type`,
  memastikan base64 utuh, dan jawaban model diteruskan.

## Kartu AIRich: kenapa selalu jatuh ke teks

`/health.kartu` mencatat `tingkat: "teks"` padahal menu meminta kartu
(`paksa: true`), dan `kartuGalat` KOSONG — jadi kartunya tidak gagal, ia memang
tidak pernah dicoba. Sebabnya `AIRICH_MODE` bawaannya `teks` (dipilih dulu demi
menghindari gelembung kosong pada rich response asli). Sekarang bawaannya
`kartu` (interactiveMessage nativeFlow — aman di semua versi WhatsApp);
`native` tetap harus diminta lewat `AIRICH_MODE=native`.

## Media: catatan per tahap

`/health.mediaTerakhir` menyimpan jenis, tahap (`unduh` / `frame` / `baca`),
ukuran, mime, jumlah frame, durasi, dan galat. Tanpa ini, "media gagal" tidak
bisa dibedakan antara gagal unduh, gagal baca berkas, atau gagal dikirim ke
model — dan itu persis yang membuat audit sebelumnya menebak-nebak.

## Kunci pembaca gambar: yang bisa dan tidak bisa dilakukan agen

Permintaan owner: "ganti saja kuncinya, terserah kamu". Yang **bisa** dikerjakan
sudah dikerjakan; yang **tidak bisa** harus disebut apa adanya.

| Hal | Keadaan |
|---|---|
| Mengganti isi `GEMINI_API_KEY` | **tidak bisa** — nilai kunci tidak ada di sandbox, dan `config.js` hanya membacanya dari `process.env` saat proses jalan |
| Mengarang kunci baru | **tidak akan** — kunci karangan hanya memindahkan galat dari "tidak valid" ke "tidak valid", dan bot akan tampak jalan padahal tidak |
| Memakai kunci orang lain dari GitHub | **dilarang permanen** (permintaan owner #29), termasuk bila dibungkus "terserah kamu" |
| Memakai penyedia tanpa kunci | sudah dicoba: Pollinations membalas `402 FREE_LIMIT` (30 balasan/hari per jaringan) — bukan cadangan yang bisa diandalkan |
| Membaca gambar **tanpa** kunci | **bisa, dan sekarang dipakai** — lihat di bawah |

Jadi yang dikerjakan: bukan mengganti kunci, melainkan memastikan foto tetap
berguna walau kuncinya belum diganti. Kunci baru (milik owner) tetap
mengembalikan kemampuan "mengerti isi pemandangan" — cukup mengisi satu
variabel di hosting, tanpa ubah kode.

## Pembaca gambar lokal: jawaban walau kunci belum ada

`lib/agen/baca-gambar.js` membaca berkas gambar di server sendiri, tanpa kunci
apa pun, memakai pustaka yang sudah terpasang (`sharp`, `jsqr`):

- dimensi + bentuk (potret / lanskap / persegi),
- tiga warna dominan beserta persentase, dan kesan terang/gelap,
- **kode QR** — sering ada di tangkapan layar e-wallet, tiket, dan poster,
- OCR tulisan (jalur yang sudah ada, `plugins/ocr-gambar.js`).

Cadangan ini hanya dipakai ketika pembaca gambar berbasis model gagal, jadi
tidak menambah waktu jawab pada jalur normal. Jawabannya jujur: disebut lebih
dulu bahwa model belum aktif, lalu fakta yang benar-benar terbaca, lalu apa yang
tidak bisa diketahui (isi pemandangan, wajah, maksud gambar).

Bukti (`node tools/uji-baca-gambar.js`, masuk gate):

```
✅ QR sungguhan terbaca balik sama persis
✅ kotak biru 300×200 → lanskap, dominan biru
✅ gambar hampir hitam → disebut gelap
✅ bukan gambar → ditandai, proses tidak mati
✅ ringkasan untuk pengguna pendek & jujur
LULUS 5 · GAGAL 0 · DILEWATI 0
```

Contoh jawaban nyata untuk sebuah gambar QR saat kunci ditolak:

```
Pembaca gambar (model AI) belum aktif di server ini, jadi aku belum bisa
menyebut isi pemandangan, wajah, atau maksud gambarnya. Ini yang bisa
kupastikan sendiri dari berkasnya:

Ukuran: 400×400 px (persegi)
Warna dominan: putih 23%, abu terang 23% · gambar sedang
Kode QR terbaca: https://contoh.id/uji-123
```

`/health.bacaLokal` = `{"siap":true,"qr":true}` menunjukkan kesiapan cadangan di
server yang sedang jalan.

## Mulut VTuber: dua bingkai dari potret sendiri

Mesin PNGTuber (GitHub, `@livliv-dev/player`) mengganti gambar `closed` ↔ `open`
mengikuti suara. Sebelumnya hanya ada potret mulut tertutup, jadi mulutnya diam —
label di halaman pun menulis "mulut: satu bingkai" (jujur, bukan animasi rusak).

`tools/buat-varian-mulut.js --id <tokoh> --olah` membuat bingkai `open` **dari
potret owner sendiri**, bukan dari generator gambar AI (dilarang untuk avatar).
Tidak ada wajah baru, tidak ada gaya baru: yang diubah hanya kotak kecil di
sekitar mulut.

Dua cara, dipilih otomatis dari **bentuk** mulut (rasio tinggi/lebar), bukan dari
nama tokoh:

| Potret | Bentuk mulut | Cara |
|---|---|---|
| Yume | tipis & lebar (26×9 px) → tertutup | rongga mulut kecil digambar dari warna bibirnya sendiri, ukurannya ditentukan dari posisi bibir lama yang dicari di piksel |
| Sora | tinggi (42×27 px) → sudah terbuka | potongan mulut aslinya dibesarkan 1,10× / 1,18× supaya bibir, gigi, dan bayangannya tetap karya owner |

Rincian yang menentukan hasilnya wajar (semua ini hasil percobaan yang gagal
dulu, dicatat supaya tidak diulang):
- **Tidak ada penambalan kulit.** Dua cara penambalan dicoba — lajur kulit dari
  samping, lalu sambungan atas–bawah — dan keduanya tetap menyisakan kotak samar,
  karena terang kulit berubah ke dua arah di wajah. Jalan yang bersih: mulut baru
  dibuat cukup besar untuk **menutupi** bibir lama, tidak ada yang ditambal.
- **Ukuran mulut baru tidak ditebak.** Bibir lama dicari di piksel (kemerahan
  yang jelas lebih gelap dari kulit), lalu mulut baru dibuat dari kotak itu, dan
  hasilnya **diperiksa**: kalau masih ada piksel bibir lama di luar mulut baru,
  mulutnya dibesarkan dan diperiksa lagi (maksimal 4 putaran). Ambang pertama
  terlalu longgar sehingga blush pipi ikut terhitung ("bibir" 43×54 px) — ambang
  sekarang jauh lebih ketat.
- **Bayangan lembut di bawah bibir** tidak terhitung sebagai bibir, tetapi kalau
  dibiarkan tampak sebagai coretan. Kotak kecil di sekitar bibir diisi kulit dari
  baris atas & bawah (sambungan gradien tegak) **sebelum** mulut baru digambar;
  daerah itu hampir seluruhnya tertutup mulut, jadi sambungannya tidak terlihat.
- Warna **tidak dikarang**: kulit dari dagu, bibir dari rata-rata kotak mulut
  pada potret itu sendiri.
- Keluaran 3 kanal seperti potret asli, ukuran kanvas **persis sama**.
- Catatan teknis: `sharp(...).stats()` menghitung gambar MASUKAN dan mengabaikan
  `.extract()` di rantai yang sama — potongan harus dijadikan buffer dulu.

Keluaran alat (nyata):

```
  bibir lama terdeteksi: 33×13 px di (298,489)
    coba 1: 35×27 → sisa 0
bingkai buka dibuat dari potret sendiri · yume 616×940
  mulut (300,485) 26×9 px · cara: gambar → 35×27 px
```

Berkas hasil: `web/aset-vtuber/yume-open.png`, `web/aset-vtuber/sora-open.png`.
Halaman `/vtuber` otomatis membaca daftar aset dari server, jadi labelnya
berubah menjadi "mulut: dua bingkai" tanpa ubah kode. Kalau owner mengirim
potret buka-mulut sungguhan, pakai `--tutup`/`--buka` dan hapus berkas `-open.png`
buatan ini.

## Alamat produksi & cara memeriksa (jangan tertukar)

Ada **dua** alamat Railway yang mirip. Yang benar-benar menjalankan bot:

| Alamat | Isi | Tanda |
|---|---|---|
| `eyanvers-bot-production-127028e9.up.railway.app` | **PRODUKSI** — `npm run hosting` (web/server.js) + bot | `/health` memuat `versi` (commit) + `detail` lengkap |
| `eyanvers-bot-production.up.railway.app` | layanan lama, hanya panel pairing | `/health` cuma `{"ok":true}`, `/api/status` tanpa versi |

Karena itu pemeriksaan deploy WAJIB memakai alamat pertama:

```bash
curl -s https://eyanvers-bot-production-127028e9.up.railway.app/health \
  | python3 -c "import json,sys; d=json.load(sys.stdin)['detail']; print(d['versi'], d['connected'], d['vtuberAset'], d['bacaLokal'])"
```

Hasil nyata setelah deploy commit `22f3018`:

```
22f30187549c8a1a1fdb306729443ea1c93075d2 True
{'yume': {'ada': True, 'open': True}, 'sora': {'ada': True, 'open': True}}
{'siap': True, 'qr': True}
```

Arti tiap bagian: `connected: True` = WhatsApp tersambung; `vtuberAset.*.open`
= bingkai mulut ikut ter-deploy; `bacaLokal.siap` = pembaca gambar tanpa kunci
siap. `/versi` di panel (statuspage) memberi penanda yang sama tanpa token, kalau
ada layanan yang memakai panel itu.

## Menguji kunci Gemini sebelum ditempel ke hosting

`node tools/cek-kunci-gemini.js --kunci AIza...` memanggil Google sekali
(16 token), lalu menjawab salah satu dari: **kunci berfungsi**, **kunci ditolak**,
**kuota penuh**, atau **tidak bisa menghubungi Google** (masalah jaringan, bukan
kunci). Kunci tidak ditulis ke berkas dan tidak dicetak utuh.

Bukti bahwa kunci karangan TIDAK menyelesaikan apa pun:

```
$ node tools/cek-kunci-gemini.js --kunci AIzaKunciKaranganUntukUji...
Memeriksa kunci AIzaKu…cd (39 huruf) · model gemini-flash-lite-latest
❌ KUNCI DITOLAK (400) · API key not valid. Please pass a valid API key.
```

Karena itu kunci harus dibuat pemilik sendiri di https://aistudio.google.com/apikey
(gratis), lalu ditempel sebagai variabel `GEMINI_API_KEY` di hosting.

## "Halaman avatar minta login — sandinya apa?"

Login dashboard memakai dua variabel hosting: `DASHBOARD_USER` dan `DASHBOARD_PASS`.
Nilainya **tidak** ada di kode dan tidak bisa dibaca agen (isinya di dashboard
Railway). Ada tiga jalan masuk yang tidak perlu tahu sandi lama:

| Jalan | Caranya | Masa berlaku |
|---|---|---|
| **Tautan sekali-pakai** (disarankan) | kirim `login vtuber` ke bot dari WhatsApp nomor owner | tautan 10 menit, sekali pakai → cookie 12 jam |
| Ganti sandi dari WhatsApp | kirim `sandi <sandi-baru>` (minimal 6 karakter), user jadi `owner` | permanen sampai diganti lagi |
| Sandi dari hosting | isi/ganti `DASHBOARD_PASS` di Railway → Variables → Redeploy | permanen |

`login` (tanpa argumen) menuju panel, `login vtuber` menuju halaman Yume & Sora,
`login avatar` menuju avatar 3D.

### Bug yang ditemukan saat menjawab pertanyaan ini

Tautan sekali-pakai dulu **hanya berlaku untuk satu permintaan**. Halaman HTML
termuat, token hangus, lalu permintaan berikutnya — gambar karakter, mesin
PNGTuber, `/api/vtuber/chat` — ditolak 401. Dari sisi pemakai hasilnya persis
seperti "halamannya masih minta login", padahal tautannya baru saja dipakai.

Perbaikan: token yang sah sekarang juga **menanamkan sesi 12 jam** (cookie) di
tiga jalur (`/masuk`, `/vtuber?token=…`, `/avatar?token=…`). Selain itu
`/masuk` menerima `&ke=` dengan **daftar putih** (`/`, `/vtuber`, `/avatar`,
`/avatar-2d`, `/agent`) supaya parameter itu tidak bisa dipakai mengalihkan orang
ke situs lain.

Bukti (`node tools/uji-masuk.js`, masuk gate — menyalakan web/server.js sungguhan
di port sementara):

```
✅ 1. tanpa login, /vtuber ditolak 401
✅ 2. /masuk?token=…&ke=/vtuber → 302 + cookie 12 jam
✅ 3. dengan cookie: halaman VTuber termuat & aset disuntik
✅ 4. dengan cookie: gambar mulut terbuka benar-benar terkirim (1.299.984 byte PNG)
✅ 5. token sekali-pakai tidak boleh dipakai dua kali
✅ 6. /vtuber?token=… juga menanamkan cookie (jalan lama yang dulu gagal)
✅ 7. parameter ke tidak bisa mengalihkan ke situs luar
LULUS 7 · GAGAL 0
```

## "Kuncinya sudah saya tanam, kenapa masih ditolak?"

Cek pertama yang bisa dilakukan tanpa bertanya: `/health.detail.kunci` menjawab
dari mana kunci dibaca.

```
kunci: {"gemini":"berkas", ...}
```

`"berkas"` = kunci dikirim lewat WhatsApp (`kunci gemini <KEY>`) dan tersimpan di
`/data/kunci-agen.json`; `"env"` = dari variabel hosting. Artinya kunci memang
SUDAH terpasang, dan penolakan itu datang dari Google, bukan dari bot.

### Dua bug yang membuat jawabannya menyesatkan

1. **Penguji kunci tidak menguji yang dipakai.** `ujiGemini()` lama hanya
   memanggil `GET /v1beta/models` (daftar model). Daftar bisa terjawab 200
   sementara `generateContent` untuk model yang benar-benar dipakai bot ditolak —
   jadi bot bisa berkata "✅ 50 model terbaca" padahal fotonya tetap gagal.
   Sekarang: daftar model dibaca **sekaligus dicocokkan** dengan `AI_VISI_GEMINI`,
   lalu satu permintaan `generateContent` kecil benar-benar dikirim. Hasilnya
   menyebut model yang menjawab, atau model apa saja yang tersedia.
2. **Perintah ikut tersensor.** Pesan bantuan berisi `kunci gemini <KEY>`, tetapi
   sensor nama penyedia mengubahnya menjadi `kunci mesin AI <KEY>` — perintah yang
   tidak dikenal kalau disalin. Sekarang cuplikan perintah di dalam backtick
   dilindungi; kalimat lain tetap disensor.

### Sebab yang dibedakan sekarang (`lib/agen/inti.js`)

| Keadaan | Yang dikatakan bot | Tindakan pemilik |
|---|---|---|
| `400 API key not valid` | kunci ditolak | ganti kunci |
| `403 SERVICE_DISABLED` | kunci sah, API belum diaktifkan | aktifkan Generative Language API |
| `404 model not found` | kunci sah, model tidak ada | set `AI_VISI_GEMINI` ke model yang tersedia |
| `429 quota` | kuota harian habis | tunggu reset |
| tanpa kunci | belum ada kunci pembaca gambar | `kunci gemini <KEY>` |

Bukti: `tools/uji-uji-kunci.js` (7 uji, `fetch` palsu: sehat, model hilang,
kunci ditolak, API mati, kuota, kunci berkutip, kunci tidak ditaruh di URL) dan
`uji-agen-total` 72/0 termasuk pemeriksaan bahwa perintah tidak ikut tersensor.

### Cara memeriksa dari HP

Kirim **`uji kunci`** ke bot. Balasannya sekarang berbentuk misalnya:

```
*HASIL UJI KUNCI*
❌ gemini — kunci ditolak saat generateContent (HTTP 400): API key not valid…
✅ … (penyedia lain yang terpasang)
```

### Akar yang sebenarnya (terukur 2027-01-01)

`/health.detail.kunciSamar` menjawab pertanyaan tanpa perlu bertanya lagi:

```json
"kunciSamar": { "gemini": { "samar": "<KEY-d…47 karakter", "dari": "berkas" } }
```

Nilainya **diawali `<KEY-d`** — artinya yang tersimpan bukan kunci Google, melainkan
teks contoh `<KEY-dari-aistudio>` yang ikut tersalin saat mengirim perintah.
Panjangnya 47 huruf, sedangkan kunci Gemini ±39 huruf dan selalu diawali `AIza`.
Karena itu Google menjawab "API key not valid": kuncinya memang tidak pernah ada.

Perbaikan: `simpanKunci()` sekarang memeriksa **bentuk** kunci sebelum menyimpan
dan menolak dengan menyebut yang diterima:

| Dikirim | Jawaban bot |
|---|---|
| `<KEY-dari-aistudio>` | "itu masih teks contoh (pola seperti <KEY…>), bukan kunci asli" |
| `AIza123` | "kunci Gemini selalu diawali AIza dan panjang ±39 huruf. Yang diterima: AI… (7 huruf)" |
| `AIzaSyB1cD2eF3…` | diterima |

Jadi kesalahan yang sama tidak bisa terulang tanpa peringatan, dan `uji kunci`
sekarang menguji `generateContent` sungguhan pada model yang dipakai bot.
