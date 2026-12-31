# HERMES di bot EYANVERS

Hermes Agent (Nous Research) adalah **otak utama** bot ini. Dokumen ini menjawab
satu keluhan yang paling sering muncul: *"Hermes-nya kelihatan tidak aktif."*
Sekarang ada dua cara menyambungkannya, dan bot memilih otomatis.

| Cara | Kapan dipakai | Yang disiapkan |
|---|---|---|
| **CLI (paling mudah)** | `hermes` terpasang di server, tidak ingin menjalankan layanan tambahan | `pip install hermes-agent` + satu kunci API |
| **HTTP (API server)** | Hermes dijalankan sebagai layanan (`hermes gateway`) | `HERMES_URL` + `HERMES_API_KEY` |

> Ringkasnya: **kalau `hermes` ada di PATH, bot langsung memakainya** lewat
> `hermes -z "<prompt>" -m <model>`. Tidak perlu gateway, tidak perlu port,
> tidak perlu `HERMES_URL`. Mau mematikan? `HERMES_CLI=0`.

---

## 1. Kenapa dulu tampak "tidak aktif" (penyebab nyata, bukan tebakan)

Tiga hal ini yang dulu membuat Hermes tidak pernah kepakai:

1. **Tidak ada kunci & model di sisi Hermes.** `hermes status` menampilkan
   `Model (not set)` dan semua kunci API `✗`. Akibatnya setiap panggilan gagal
   dengan `HTTP 400: No models provided`.
2. **Bot hanya mengenal jalur HTTP.** `lib/hermes.js` versi lama menuntut
   `HERMES_URL` + `HERMES_API_KEY`; tanpa itu provider `hermes` **dilewati
   sepenuhnya** — jadi walau aplikasi Hermes terpasang, bot tidak pernah
   menyentuhnya.
3. **Skill belum lengkap.** Hanya 6 dari 142 skill opsional terpasang, dan
   `tools/lengkapi-skill.js` versi pertama lupa `--yes` sehingga semua
   pemasangan dibatalkan diam-diam (`Installation cancelled`) padahal skrip
   melaporkan "berhasil".

Ketiganya sudah diperbaiki. Bukti terakhir di mesin uji:

```
$ npm run cek:hermes -- --nyata
✅ biner `hermes` ada di PATH — Hermes Agent v0.19.0
✅ mode provider Hermes terdeteksi — CLI (`hermes -z`)
✅ skill Hermes terpasang — 142 skill opsional (katalog 185)
✅ provider `hermes` dianggap siap oleh bot
✅ Hermes menjawab prompt sungguhan — "Siap" · 6,1 detik
LULUS 5 · GAGAL 0
```

---

## 2. Cara A — mode CLI (disarankan)

```bash
# 1. pasang Hermes (Ubuntu/Debian)
bash hermes-pack/pasang-hermes-ubuntu.sh

# 2. beri satu kunci gratis (OpenRouter punya model :free)
echo 'OPENROUTER_API_KEY=sk-or-...' >> ~/.hermes/.env

# 3. pilih model bawaan supaya tidak perlu -m tiap kali
hermes config set model liquid/lfm-3-1.7b:free
hermes config set provider openrouter

# 4. buktikan dari sisi bot
npm run cek:hermes -- --nyata
```

Variabel yang dipakai bot (semua opsional, ada bawaannya):

| Variabel | Arti | Bawaan |
|---|---|---|
| `HERMES_CLI` | `0` = jangan pakai CLI | `1` (aktif kalau biner ada) |
| `HERMES_CLI_MODEL` | model yang dikirim lewat `-m` | `liquid/lfm-3-1.7b:free` |
| `HERMES_CLI_BATAS_MS` | batas waktu satu jawaban | `90000` |
| `HERMES_BIN` | jalur biner kalau tidak di PATH | `hermes` |

Catatan teknis: CLI menerima satu prompt, jadi `system` + riwayat percakapan
digabung (dipotong 12.000 karakter), keluaran dibersihkan dari kode ANSI, dan
kegagalan/timeout **tidak** melempar galat ke bot — provider hanya dimatikan
5 menit lalu rantai AI lain melanjutkan. Semua itu diuji di
`tools/uji-hermes-cli.js` (10 pemeriksaan, termasuk satu panggilan sungguhan).

---

## 3. Cara B — mode HTTP (`hermes gateway`)

Jalankan di server:

```bash
hermes config set api_server_enabled true
hermes config set api_server_key "$(openssl rand -hex 24)"
hermes gateway            # mendengarkan di 127.0.0.1:8642
curl -s http://127.0.0.1:8642/v1/health   # {"status":"ok"}
```

Lalu di `.env` bot:

```env
HERMES_URL=http://127.0.0.1:8642/v1
HERMES_API_KEY=<kunci yang sama dengan api_server_key>
# HERMES_MODEL=hermes-agent        (opsional)
# HERMES_SESI=wa-utama             (opsional: riwayat tersambung)
```

Bila `HERMES_URL` **dan** `HERMES_API_KEY` terisi, mode HTTP menang atas CLI.

---

## 4. Skill — 185 di katalog, 142 opsional

```bash
npm run lengkapi:skill -- --daftar        # lihat yang belum terpasang
npm run lengkapi:skill                    # pasang lewat `hermes skills install --yes`
npm run lengkapi:skill -- --tarball        # cara pasti: ambil tarball repo resmi
npm run lengkapi:skill -- --kategori research --batas 20
```

Kenapa ada `--tarball`: `hermes skills install` mengambil bundel per-skill dari
registry. Untuk 25 skill, registry membalas `Could not fetch` **walaupun id-nya
benar** (dibuktikan `hermes skills search`/`inspect` menemukannya). Karena itu
mode `--tarball` mengunduh tarball resmi sekali (±120 MB, tanpa GitHub API jadi
tidak kena batas 60/jam), menyalin seluruh 142 folder skill ke
`$HERMES_HOME/skills`, melewati symlink & berkas >3 MB, lalu tetap membuktikan
hasilnya lewat `hermes skills list`.

Hasil di mesin uji: **142/142 skill opsional terpasang** (118 lewat
`hermes skills install`, 23 dipasang manual karena isi repo resminya cacat —
symlink/berkas rujukan hilang, 1 lewat cadangan). Rekap otomatis:
`node tools/rekap-pasang-skill.js`, tercatat di
`hermes-pack/hasil-pasang-skill.json` (`gagal: 0`).

---

## 5. Periksa dari WhatsApp (owner)

Kirim ke bot: `!ai status` → menampilkan penyedia yang siap, termasuk Hermes
dan mode yang dipakai (`cli`/`http`). Panel `/agent` juga menandai Hermes ✓
begitu `lib/kolektif.js` menganggapnya siap.

---

## 6. Perilaku yang dijamin (dan diuji otomatis)

| Jaminan | Dibuktikan oleh |
|---|---|
| Tanpa biner & tanpa URL → provider dilewati, tanpa spawn | `uji-hermes-cli.js` #1 |
| `HERMES_CLI=0` benar-benar mematikan mode CLI | #2 |
| Prompt memuat `system` + riwayat, model diteruskan `-m` | #4 |
| ANSI dibersihkan, tepi dipangkas | #5 |
| Timeout/galat → `null` + alasan tercatat, bot tidak mati | #6 |
| Mode HTTP menang bila `HERMES_URL` terisi | #7 |
| `hermes` dianggap siap oleh `lib/kolektif.js` | #8 |
| Jawaban sungguhan dari LLM | #10 (`HERMES_CLI_NYATA=1`) |
| `buat_docx` tetap jalan walau `python-docx` tidak ada | `uji-agen-total.js` 15b |

---

## 7. Yang perlu kamu tahu (jujur)

- **Mode CLI lebih lambat dari HTTP** untuk percakapan panjang: tiap pesan
  menyalakan proses baru (±3–6 detik di mesin uji). Untuk pemakaian ramai,
  nyalakan `hermes gateway` dan pakai mode HTTP.
- **Kuota model gratis terbatas.** Kalau kena limit, bot otomatis pindah ke
  penyedia lain yang siap (lihat `hermes-pack/ALTERNATIF.md`).
- **24 skill pernah gagal dari registry** — sekarang sudah tertangani lewat
  `--tarball`; kalau nanti katalog bertambah, jalankan ulang perintah itu.
- **Kunci API tidak pernah dicetak utuh** oleh alat mana pun di repo ini
  (diuji di `cek-kode-bersih.js` dan `uji-agen-total.js`).

---

## 8. Berkas yang terlibat

| Berkas | Isi |
|---|---|
| `lib/hermes.js` | klien Hermes: mode `http` + mode `cli`, status, matikan-sementara |
| `lib/kolektif.js` | menentukan penyedia mana yang "siap" (termasuk Hermes) |
| `tools/cek-hermes.js` | diagnosa lengkap + `--nyata` untuk uji jawaban sungguhan |
| `tools/lengkapi-skill.js` | pemasang skill massal (`--tarball`, `--kategori`, `--batas`) |
| `tools/uji-hermes-cli.js` | 10 pemeriksaan mode CLI |
| `tools/rekap-pasang-skill.js` | rekap keadaan skill dari disk |
| `hermes-pack/pasang-hermes-ubuntu.sh` | pemasangan Hermes sekali jalan |

## 9. Soal "nyalakan bridge WhatsApp Hermes di nomor yang sama"

Jangan. Satu nomor hanya boleh dipegang satu proses WhatsApp — kalau dua
proses memakai nomor yang sama, keduanya saling memutus sesi. Pilihan yang
masuk akal:

### A. Bot ini pegang WhatsApp, Hermes jadi otak (disarankan, sudah jalan)
Tidak ada konflik; Hermes menerima teks dari `lib/hermes.js` dan mengembalikan
jawaban. Inilah mode yang dipakai sekarang.

### B. Hermes pegang nomor KEDUA
Aman kalau kamu memang mau dua agen terpisah:

```bash
# di sisi Hermes (~/.hermes/.env)
WHATSAPP_ENABLED=true
WHATSAPP_PROVIDER=baileys
```

### C. Hermes pegang nomor ini, bot ini dimatikan
Berarti kehilangan seluruh fitur bot (panel, pairing, memori, alat). Tidak
disarankan, dan hanya masuk akal kalau kamu memang pindah total ke Hermes.
