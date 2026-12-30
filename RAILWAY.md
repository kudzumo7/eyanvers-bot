# Hosting di Railway — langkah demi langkah

Railway dipilih karena **punya volume permanen** (Heroku tidak), jadi sesi WhatsApp
tidak hilang saat restart. Repo ini sudah punya berkas yang dibutuhkan:
`railway.json`, `nixpacks.toml` (font + ImageMagick untuk stiker), dan
`npm run hosting` (dashboard web + bot dalam satu proses).

> **Satu replika saja.** Jangan pernah `numReplicas: 2` atau menjalankan bot yang sama
> di Railway **dan** Heroku bersamaan dengan nomor yang sama — dua instance dengan
> sesi sama akan saling tendang (`440 connectionReplaced`).

## 1. Deploy dari GitHub

1. Buka https://railway.app → **New Project** → **Deploy from GitHub repo**
2. Pilih repo **`kudzumo7/eyanvers-bot`** (branch `main`)
3. Railway membaca `railway.json`:
   - builder **NIXPACKS** (paket sistem dari `nixpacks.toml`: imagemagick, fontconfig, font dejavu/liberation/noto)
   - start command **`npm run hosting`**
   - healthcheck **`/health`**

Kalau repo belum muncul, klik **Configure GitHub App** dan beri akses ke repo itu.

## 2. Tambahkan volume (WAJIB untuk sesi awet)

Service → **Settings → Volumes → Add Volume** → mount path:

```
/data
```

`config.js` otomatis memakai `/data/sessions` kalau folder `/data` ada — jadi setelah
volume dipasang, sesi WhatsApp bertahan saat redeploy/restart, **tanpa** MongoDB.

Kalau Anda ingin sesi ikut pindah server (Railway → Heroku → VPS) tanpa pairing ulang,
pakai MongoDB: isi `MONGODB_URI` (lihat `SESI-PERSISTEN.md`).

## 3. Variabel lingkungan

Service → **Variables** → *Raw Editor*, tempel:

```env
OWNER_NUMBER=6285xxxxxxxx
BOT_NAME=EYANVERS
PAIRING_NUMBER=6283xxxxxxxx
DEVICE_APP=Hermes
STATUS_TOKEN=ganti-dengan-kata-sandi-panjang
DASHBOARD_USER=admin
DASHBOARD_PASS=ganti-juga-ini
TZ=Asia/Jakarta
```

| Variabel | Kenapa penting |
|---|---|
| `OWNER_NUMBER` | satu-satunya nomor yang dianggap owner (`isOwner` membandingkan ke angka ini). Tanpa ini, `.hidup` / `.public on` tidak bisa dijalankan siapa pun |
| `PAIRING_NUMBER` | nomor bot yang akan ditautkan |
| `STATUS_TOKEN` | panel pairing (`/`) tanpa token = siapa pun bisa melihat nomor & meminta kode |
| `DASHBOARD_USER/PASS` | Basic Auth untuk dashboard setup |
| `DEVICE_APP` | nama perangkat di WhatsApp → "Hermes (Ubuntu)" |
| `PORT` | **jangan diisi** — Railway memberi sendiri, dan `web/server.js` memakainya |

## 4. Domain publik

Service → **Settings → Networking → Generate Domain**. Hasilnya
`https://nama-service.up.railway.app`. Railway meneruskan `PORT` ke container, dan
`web/server.js` sudah memakai `process.env.PORT` (dulu hanya `WEB_PORT` sehingga domain
tidak pernah nyambung — sudah diperbaiki).

Panel agent (model aktif, hasil terakhir, memori): `https://nama-service.up.railway.app/agent`

Cek cepat:

```bash
curl -s https://nama-service.up.railway.app/health
# {"ok":true,"uptime":12}
```

## 5. Pairing WhatsApp

1. Buka `https://nama-service.up.railway.app` → login Basic Auth (DASHBOARD_USER/PASS)
2. Isi nomor bot, simpan
3. Klik **Minta kode pairing** → kode 8 digit muncul
4. HP (nomor bot): **WhatsApp → Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon** → masukkan kode
5. Dashboard menunjukkan **terhubung**, log mencetak `[CONNECTED]`

Setelah pairing sekali: restart/redeploy **tidak** akan meminta pairing lagi (sesi ada
di volume `/data` atau MongoDB).

## 6. Melihat keadaan

```bash
railway logs -f                 # log langsung
railway run npm run status:sesi # bukti heartbeat koneksi
railway run npm run diagnosa    # kenapa bot tidak menjawab
railway run npm run cek:sesi    # uji sambungan MongoDB (kalau dipakai)
```

`railway run` menjalankan perintah **di mesin Anda** tetapi memakai variabel dari
Railway. Kalau ingin di dalam container: `railway ssh` lalu jalankan perintahnya.

## 7. Kalau bermasalah

| Gejala | Sebab & perbaikan |
|---|---|
| Deploy "crashed" | buka **Deploy Logs**. Paling sering: start command salah atau `PORT` diisi manual |
| Domain balas 502 | healthcheck gagal. Pastikan `/health` balas `{"ok":true}`; jangan pakai `numReplicas > 1` |
| Stiker teks kosong / huruf kotak | paket font tidak terpasang → pastikan `nixpacks.toml` ikut ter-commit (sudah ada) |
| Minta pairing tiap redeploy | volume `/data` belum dipasang **atau** `SESSION_DIR` diarahkan ke folder sementara |
| Bot diam saja | jalankan `railway run npm run diagnosa` — biasanya `settings.public = false` atau bot sedang `.mati` |
| Sesi hilang dan pairing gagal terus | tunggu 30–60 menit (WhatsApp membatasi permintaan kode), pastikan tidak ada instance lain yang hidup dengan nomor sama |

## 8. Biaya

- Railway memberi **trial $5** (bukan gratis permanen). Volume kecil + bot ringan biasanya
  bertahan beberapa minggu.
- Alternatif gratis: akun edu Heroku ($13/bln selama 24 bulan), Oracle Always Free
  (2 VM), atau VPS/HP sendiri. Semua langkahnya ada di `hermes-pack/ALTERNATIF.md`.

## Yang diuji otomatis

`npm run cek:deploy` memeriksa `railway.json` (JSON valid, builder NIXPACKS, start
command ada di `package.json`, healthcheck `/health`) dan `nixpacks.toml` (paket font
tidak terhapus). Uji tambahan: `PORT` dari Railway dipakai `web/server.js` dan `/health`
benar-benar membalas `{ok:true}`.

---

## 7. Tautkan WhatsApp lewat web (`/pair`)

Setelah web hidup di domain Railway, penautan **tidak perlu terminal**:

1. Buat token sekali:
   ```bash
   node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
   ```
2. Isi di Railway → **Variables**:
   - `PAIR_TOKEN` = hasil perintah di atas
   - `DASHBOARD_USER` + `DASHBOARD_PASS` (password dashboard admin)
   - `SESSION_DIR=/data/sessions` (volume `/data` — supaya sesi tidak hilang saat redeploy)
3. Buka:
   ```
   https://<domain-railway>/pair?token=<PAIR_TOKEN>
   ```
4. Isi nomor bot (format `62…`) → **Buat Kode Pairing** → kode `XXXX-XXXX` muncul di layar.
5. Di HP: **WhatsApp → ⋮ → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon** → ketik kode.
6. Halaman memantau status tiap 3 detik; kalau hijau, bot aktif.

**Kenapa `/pair` boleh dibuka tanpa password dashboard, tapi tetap aman:**
halaman itu publik (enak dibuka dari HP), tetapi **API-nya wajib token** — tanpa
`x-pair-token` yang benar, permintaan membuat kode ditolak `401`. Kode pairing
tidak pernah dikirim ke pemanggil tanpa token, dan nomor yang diketik di-escape
sebelum masuk HTML.

Kalau lupa token: buka `https://<domain>/` (dashboard, pakai `DASHBOARD_USER`/`DASHBOARD_PASS`)
lalu klik **Halaman pairing khusus HP**. Atau set `PAIR_TOKEN` baru dan redeploy.

Kode tidak muncul / gagal terus:
- pastikan container bisa **internet keluar** ke `web.whatsapp.com:443`
- **1 replika saja** — dua replika = dua sesi saling tendang
- klik **Reset sesi** di halaman `/pair`, lalu buat kode baru
- pastikan jam server benar (kode pairing tergantung waktu)
