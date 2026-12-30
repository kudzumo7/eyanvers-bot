# Deploy ke Heroku (memakai kredit Student Pack $13/bulan × 24 bulan)

Heroku cocok karena bot ini **worker** (tidak butuh domain untuk jalan) dan
kredit edu menutup satu dyno kecil. Yang perlu Anda tahu lebih dulu:

> ✅ **Sesi WhatsApp bisa permanen di Heroku.** Filesystem dyno memang sementara,
> jadi isi `MONGODB_URI` — kredensial login disimpan di MongoDB dan bot tidak
> minta pairing ulang saat dyno restart. Panduan: **`SESI-PERSISTEN.md`**.
> Tanpa MongoDB, bot kembali ke folder `./sessions` dan pairing hilang tiap restart.

## Yang sudah disiapkan di repo

| Berkas | Isi |
|---|---|
| `Procfile` | `worker: node index.js` — proses utama bot (bukan `web`, jadi tidak butuh port) |
| `Aptfile` | `imagemagick`, `fontconfig`, `fonts-dejavu-core`, `fonts-liberation`, `fonts-noto-core`, `fonts-noto-color-emoji` (wajib untuk semua stiker teks — tanpa font, huruf tidak muncul) |
| `app.json` | definisi app: 2 buildpack (nodejs + apt), formation `worker` size `mini`, daftar env |
| `.slugignore` | membuang `dokumen-lama`, `ref-video`, `uploads`, `tools/uji-*.js` dari slug |
| `package.json` | `engines.node >= 20`, `start: node index.js` |

## Langkah (CLI)

```bash
# 1. pasang CLI + login (akun Heroku yang sama dengan email edu)
brew install heroku/brew/heroku      # atau: npm i -g heroku
heroku login

# 2. buat app (nama bebas, harus unik)
heroku create eyanvers-bot-kudzu

# 3. buildpack: nodejs dulu, lalu apt (urutan penting)
heroku buildpacks:add --index 1 heroku/nodejs
heroku buildpacks:add --index 2 https://github.com/heroku/heroku-buildpack-apt

# 4. isi variabel wajib
heroku config:set OWNER_NUMBER=62xxxxxxxxxx PAIRING_NUMBER=62xxxxxxxxxx
heroku config:set BOT_NAME=EYANVERS OWNER_NAME=Eyan
heroku config:set SESSION_DIR=/tmp/sesi
# sesi permanen (disarankan):
heroku config:set MONGODB_URI='mongodb+srv://...' MONGODB_DB=eyanvers
# opsional kalau sudah punya domain edu:
# heroku config:set PUBLIC_URL=https://eyanvers.xyz

# 5. bentuk proses: satu worker kecil
heroku ps:scale worker=1:mini web=0

# 6. kirim kode
git push heroku main

# 7. lihat log & kode pairing
heroku logs --tail
```

Kode pairing muncul di log (`heroku logs --tail`) dalam 10–30 detik setelah dyno
hidup: masukkan ke WhatsApp → Perangkat tertaut → Tautkan dengan nomor telepon.

## Ukuran dyno vs kredit

| Dyno | Harga | Sisa kredit $13/bln |
|---|---|---|
| `mini` | $5/bln | cukup, plus sisa untuk 1× `basic` sesekali |
| `basic` | $7/bln | cukup untuk 1 worker |

Kredit $13 **tidak** menumpuk — kalau bulan ini tidak dipakai, hangus. Jadi
sebaiknya langsung `mini`.

## Batasan yang harus Anda terima (jujur)

1. **Sesi hilang** kalau `MONGODB_URI` tidak diisi → pakai MongoDB (lihat atas).
   Dengan `MONGODB_URI`, sesi bertahan walau dyno restart.
2. **Slug besar**: repo ~34 MB aset; build pertama bisa 3–6 menit.
3. **Tidak ada dashboard publik** kecuali `PUBLIC_URL` diisi dan `web/server.js`
   dijalankan sebagai dyno `web` (bisa, tapi makan dyno kedua; pakai domain edu
   + Cloudflare Tunnel kalau hanya untuk sesekali).
4. **FFmpeg**: paket `ffmpeg-static` dari npm yang dipakai, tidak dipasang di Aptfile
   — di Heroku-24 ini jalan, tapi kalau error `spawn ffmpeg ENOENT`, tambahkan
   `ffmpeg` ke `Aptfile`.

## Alternatif yang lebih cocok untuk sesi persisten

| Host | Kenapa | Catatan |
|---|---|---|
| **Railway** (config `railpack.json`/`nixpacks.toml` sudah ada) | punya **volume** → mount `/data`, sesi awet | bayar per pemakaian |
| **Camber Student** (40 jam CPU + 5 jam GPU/bln) | gratis dari Student Pack | perlu container |
| **VPS kecil** (mis. dari Azure $100) | kontrol penuh, bisa pasang PM2 | paling stabil untuk bot WA |

## Cek sebelum push

```bash
npm run cek:deploy      # memeriksa Procfile, Aptfile, app.json, engines, slugignore
```
