# Hosting di Railway — panduan lengkap (Des 2026)

Railway dipilih karena **punya volume permanen**, jadi sesi WhatsApp tidak hilang saat
redeploy. Repo ini sudah siap: `railway.json`, `nixpacks.toml` (font + ImageMagick untuk
stiker), dan `npm run hosting` yang menjalankan **panel + bot dalam satu layanan**
(`tools/hosting.js` → `web/server.js` menyalakan `index.js` sebagai proses anak).

> **Aturan nomor satu: satu replika saja.** Jangan `numReplicas: 2`, dan jangan
> menjalankan bot yang sama di Railway **dan** Heroku sekaligus dengan nomor yang sama —
> dua instance akan saling tendang (`440 connectionReplaced`).

---

## 0. Biaya dulu, biar tidak kaget

| Paket | Harga | Isi | Cocok untuk |
|---|---|---|---|
| Trial (akun baru) | $0 | kredit **$5 sekali**, 30 hari, 2 vCPU / 1 GB | mencoba dulu |
| Free | $0 | kredit bulanan kecil, 1 vCPU / **0,5 GB RAM**, volume 0,5 GB, **service tidur** bila 5–10 menit tanpa trafik keluar | bot yang jarang dipakai |
| Hobby | **$5/bln** (tidak gratis; $5 itu sudah termasuk pemakaian $5) | selalu hidup, volume 5 GB, 2 domain | bot 24 jam yang serius |

Yang perlu Anda tahu jujur: bot WhatsApp memegang **WebSocket** ke WhatsApp, dan Railway
menghitung "ada trafik keluar" sebagai tanda bangun — jadi bot **tidak akan tidur** dan
kreditnya terus terpakai. Untuk bot yang dipakai tiap hari, artinya Anda praktis butuh
Hobby ($5/bln ≈ Rp80 rb). Kalau ingin **benar-benar gratis 24 jam**, lihat bagian 8.

Referensi harga: <https://railway.com/pricing> (FAQ "What does the Free plan include?").

---

## 1. Cara A — lewat dashboard (tanpa terminal)

**Langkah 1 — buat proyek**
1. Buka <https://railway.app> → login dengan GitHub.
2. **New Project** → **Deploy from GitHub repo**.
3. Pilih `kudzumo7/eyanvers-bot` (branch `main`).
   Repo tidak muncul? Klik **Configure GitHub App** → beri akses ke repo itu.

Railway otomatis membaca `railway.json`:
- builder **NIXPACKS**, paket sistem dari `nixpacks.toml` (imagemagick, fontconfig, font dejavu/liberation/noto) — ini yang bikin stiker teks tidak jadi kotak-kotak
- start command **`npm run hosting`** — panel DAN bot. Sejak perbaikan terakhir
  launcher ini menyalakan keduanya; kalau kamu memakai start command lain
  (`npm run dashboard`, `node web/server.js`), yang hidup hanya panel dan
  WhatsApp tidak pernah tersambung (gejala: halaman terbuka, bot diam)
- healthcheck **`/health`**

**Langkah 2 — pasang volume (wajib)**
Service → **Settings → Volumes → Add Volume** → mount path `/data`.
Tanpa ini, setiap redeploy meminta pairing ulang. `config.js` otomatis memakai
`/data/sessions` bila folder `/data` ada.

**Langkah 2b — periksa dulu dari laptop**

```bash
npm run siap:hosting -- --url https://nama-service.up.railway.app
```

Skrip ini memeriksa `PAIR_TOKEN`, `DASHBOARD_PASS`, `SESSION_DIR`, `PORT` yang
salah isi, dan kunci AI — lalu mencetak daftar variabel + perintah
`railway variables --set` siap salin. Rahasia ditampilkan tersamar.

**Langkah 3 — isi variabel**
Service → **Variables** → **Raw Editor** → tempel:

```env
BOT_NAME=EYANVERS
OWNER_NUMBER=6285xxxxxxxx
PAIRING_NUMBER=6283xxxxxxxx
DEVICE_APP=Hermes
TZ=Asia/Jakarta

DASHBOARD_USER=admin
DASHBOARD_PASS=ganti-sandi-panjang-ini
PAIR_TOKEN=ganti-token-acak-ini
STATUS_TOKEN=ganti-token-acak-ini-juga

SESSION_DIR=/data/sessions
BOT_AUTOSTART=1
```

Buat token acak (jalan di laptop, bukan di Railway):

```bash
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

| Variabel | Kenapa penting |
|---|---|
| `OWNER_NUMBER` | satu-satunya nomor yang dianggap owner (`.hidup`, `.public on`). Tanpa ini tidak ada yang bisa jadi owner |
| `PAIRING_NUMBER` | nomor bot yang ditautkan (boleh dikosongkan, diisi di halaman `/pair`) |
| `DASHBOARD_USER` / `DASHBOARD_PASS` | Basic Auth dashboard setup |
| `PAIR_TOKEN` | token halaman `/pair`. **Wajib** — tanpa ini kode pairing bisa diminta orang lain |
| `STATUS_TOKEN` | token panel `/status` dan `/agent` |
| `SESSION_DIR` | arahkan ke volume `/data/sessions` supaya sesi awet |
| `BOT_AUTOSTART` | `1` = setelah sesi ada, bot langsung jalan / setelah redeploy hidup sendiri |
| `PORT` | **jangan diisi.** Railway memberi sendiri, `web/server.js` sudah memakainya |
| `WEB_PORT` | jangan dipakai lagi — dulu bug: hanya `WEB_PORT` yang dibaca sehingga domain 502 |
| `MONGODB_URI` | opsional; kalau diisi, sesi disimpan di Mongo (bisa pindah server tanpa pairing ulang) |

**Langkah 4 — domain**
Service → **Settings → Networking → Generate Domain** → dapat
`https://nama-service.up.railway.app`.

**Langkah 5 — tunggu deploy hijau**
Tab **Deployments** → lihat **Deploy Logs** sampai muncul:

```
✨ EYANVERS Setup Dashboard → http://0.0.0.0:8080
```

Cek dari HP/laptop:

```bash
curl -s https://nama-service.up.railway.app/health
# {"ok":true,"uptime":42}
```

**Langkah 6 — pairing (dari HP, tanpa terminal)**

Buka:

```
https://nama-service.up.railway.app/pair?token=<PAIR_TOKEN>
```

1. Isi nomor bot `62…` → **Buat Kode Pairing**
2. Kode `XXXX-XXXX` muncul besar di layar
3. Di HP nomor itu: **WhatsApp → ⋮ → Perangkat tertaut → Tautkan perangkat →
   Tautkan dengan nomor telepon** → ketik kode
4. Halaman memantau status tiap 3 detik → berubah hijau **BERHASIL DITAUTKAN**

Selesai. Restart/redeploy berikutnya **tidak** minta pairing lagi (sesi di volume).

**Langkah 7 — pakai bot**
Kirim pesan ke nomor bot: `menu`. Chat pribadi tanpa prefix, grup tetap pakai prefix.

---

## 2. Cara B — lewat CLI (kalau suka terminal)

```bash
npm i -g @railway/cli
railway login                       # buka peramban, sekali saja
cd eyanvers-bot
railway init                        # buat proyek baru
railway up                          # build & deploy dari folder ini

railway variables --set "BOT_NAME=EYANVERS" --set "OWNER_NUMBER=6285xxxx"
railway variables --set "DASHBOARD_USER=admin" --set "DASHBOARD_PASS=sandi-panjang"
railway variables --set "PAIR_TOKEN=token-acak" --set "SESSION_DIR=/data/sessions"

railway domain                      # buat domain publik
railway logs -f                     # lihat log langsung
```

Volume lewat CLI ditambahkan di dashboard (Settings → Volumes), bukan perintah CLI.

---

## 3. Perintah operasional (dari laptop Anda)

`railway run` menjalankan perintah di **mesin Anda** tetapi memakai variabel Railway.
Kalau ingin di dalam container: `railway ssh`, lalu jalankan perintahnya.

```bash
railway logs -f                  # log bot & web
railway run npm run status:sesi  # bukti heartbeat koneksi (bukan klaim)
railway run npm run diagnosa     # kenapa bot diam
railway run npm run cek:sesi     # uji sambungan MongoDB (kalau dipakai)
railway run npm run cek:deploy   # 42 pemeriksaan kesiapan hosting
```

---

## 4. Kalau bermasalah

| Gejala | Sebab & perbaikan |
|---|---|
| Deploy "crashed" | buka **Deploy Logs**. Paling sering: start command salah, atau `PORT` diisi manual |
| Domain balas **502** | healthcheck gagal → pastikan `/health` membalas `{"ok":true}`, jangan pakai replika > 1 |
| `/pair` balas 401 terus | `PAIR_TOKEN` belum diisi, atau token di URL beda. Salin ulang dari Variables |
| Kode pairing tidak muncul | container tidak bisa internet keluar ke `web.whatsapp.com:443`, atau jam server melenceng. Trial yang GitHub-nya belum terverifikasi punya akses jaringan terbatas |
| Minta pairing tiap redeploy | volume `/data` belum dipasang, atau `SESSION_DIR` menunjuk folder sementara |
| Bot diam padahal "deployed" | `railway run npm run diagnosa` — biasanya `settings.public = false`, bot `.mati`, atau `OWNER_NUMBER` kosong |
| `440 connectionReplaced` | ada instance lain hidup dengan sesi sama. Matikan yang lain, sisakan satu |
| Stiker teks kosong / huruf kotak | `nixpacks.toml` tidak ikut ter-deploy → pastikan berkas itu ada di repo |
| Pairing gagal terus setelah berkali-kali minta kode | WhatsApp membatasi permintaan kode. Tunggu 30–60 menit, klik **Reset sesi**, coba lagi |

---

## 5. Sesi yang bisa pindah server

Kalau nanti pindah dari Railway ke tempat lain **tanpa pairing ulang**, isi
`MONGODB_URI` (MongoDB Atlas gratis 512 MB). Sesi disimpan ke Mongo dan dipulihkan di
server mana pun. Langkahnya: `SESI-PERSISTEN.md`.

---

## 6. Yang diuji otomatis

`npm run cek:deploy` → **42 lulus · 0 gagal**, memeriksa antara lain:
`railway.json` valid (builder NIXPACKS, start command ada di `package.json`, healthcheck
`/health`), `nixpacks.toml` masih memasang paket font, panel `/pair` terpasang di titik
masuk hosting, API pairing dijaga token, dan `parseEnv()` tahan `.env` yang tidak ada
(Railway hanya memberi env var, bukan berkas `.env`).

---

## 7. Alternatif kalau tidak mau bayar $5

| Pilihan | Gratisnya | Catatan |
|---|---|---|
| **Oracle Cloud Always Free** | 2 VM ARM + 24 GB, **selalu hidup** | paling murah untuk 24/7, tapi pendaftaran butuh kartu untuk verifikasi |
| **Heroku akun edu** | $13/bln selama 24 bulan | tanpa volume → sesi hilang saat restart, akali dengan `MONGODB_URI` |
| **Koyeb / Render free** | 1 service kecil | service tidur saat idle — bot WA ikut terputus |
| **HP Android (Termux)** | gratis total | pakai skrip `hermes-pack/`, harus tetap menyala & ada internet |

Langkah pendaftaran tiap layanan ada di `hermes-pack/ALTERNATIF.md`.


---

## Kenapa dulu "halaman terbuka tapi bot diam"

Dua bug yang sudah ditutup:

1. **Start command hanya menyalakan panel.** `npm run hosting` dulu =
   `node web/server.js` (dashboard). Bot (`index.js`) hanya dinyalakan kalau
   `BOT_AUTOSTART=1` — dan variabel itu tidak pernah diisi. Dashboard terbuka,
   `/health` membalas `ok`, tapi tidak ada yang tersambung ke WhatsApp.
   Sekarang `npm run hosting` menjalankan `tools/hosting.js`: panel naik, lalu
   bot dinyalakan otomatis begitu sesi WhatsApp tersedia.
2. **Bot mati di detik pertama.** `index.js` masih `require('./commands/menu')`
   padahal folder `commands/` sudah dihapus saat rombakan bot→agen. Di komputer
   yang masih menyimpan berkas lama tidak kelihatan; di hosting (isi repo saja)
   proses langsung berhenti dengan `Cannot find module` sehingga bot tidak
   pernah online. Sekarang menu dibaca dari registry kosong dan `npm run uji:kode`
   menolak require yang menunjuk berkas tidak ada.

Cek cepat setelah deploy: buka `/health`, harus ada `"bot":"hidup"`.

| Variabel | Arti |
|---|---|
| `BOT_AUTOSTART` | `1` (default saat `npm run hosting`) panel menyalakan bot; `0` panel saja |
| `STATUS_PANEL` | `0` (default saat hosting) bot tidak menyalakan panel sendiri — port sudah dipakai dashboard |
| `DASHBOARD_USER` / `DASHBOARD_PASS` | login dashboard; tanpa ini dashboard terbuka untuk umum |

## Bot hidup tapi diam — cek dari luar (tanpa masuk dashboard)

Jalankan dari komputermu, bukan dari server:

```bash
node tools/cek-jauh.js https://botmu.up.railway.app --token STATUS_TOKEN
# atau: npm run cek:jauh -- https://botmu.up.railway.app
```

Yang dilaporkan: proses hidup atau tidak, WhatsApp sudah tersambung atau belum
(beserta kode pairing yang sedang aktif), dan berapa model AI yang siap.

Cara membaca hasilnya:

| Hasil | Artinya | Tindakan |
|---|---|---|
| `PROSES: TIDAK MENJAWAB` | service mati / tidur (Railway Free mengistirahatkan service tanpa trafik) | buka dashboard → log; untuk 24 jam pakai paket Hobby |
| `WHATSAPP: BELUM TERHUBUNG` | bot jalan tapi belum menautkan perangkat | buka `/pair` → "Minta kode" → tautkan dari WhatsApp nomor bot |
| `AI: 0/15 model siap` | kunci API tidak masuk ke env hosting | isi `GROQ_API_KEY` (paling cepat), lalu redeploy |
| Semua ✓ tapi tetap diam | bukan koneksi/AI | `.mati` pernah dikirim (kirim `.hidup` dari nomor owner), nomor masuk daftar blokir, atau pesan dikirim di grup tanpa men-tag bot (di grup bot hanya menjawab kalau di-tag atau dibalas; `AGENT_GRUP_SEMUA=1` untuk menjawab semua) |

Kalau perlu memeriksa dari dalam server (sesi, setelan, blokir, uji jawab AI):

```bash
npm run diagnosa -- --jawab
```
