# Sesi WhatsApp yang tahan restart (tidak perlu pairing ulang)

Masalahnya sederhana: Baileys menyimpan kredensial login di folder. Di hosting
seperti **Heroku**, folder itu **hilang setiap dyno restart** (Heroku me-restart
≥1×/hari), jadi bot minta pairing ulang terus.

Sekarang bot punya tiga mode penyimpanan, dipilih otomatis:

| Mode | Kapan dipakai | Sesi awet? | Butuh apa |
|---|---|---|---|
| **mongo** | `MONGODB_URI` diisi (dan paket `mongodb` ada) | ✅ ya, walau server diganti | MongoDB (Atlas gratis M0 / kredit edu $50) |
| **volume** | folder `/data` ada (Railway volume, `docker -v`) | ✅ ya | volume permanen |
| **berkas** | selain itu (folder `./sessions`) | ❌ hilang saat restart | – |

Bisa dipaksa: `SESI_MODE=mongo|volume|berkas`.

Kalau MongoDB tidak bisa dihubungi, bot **tidak mati** — ia kembali ke folder,
mencetak peringatan, dan tetap bisa pairing manual.

## Cara 1 (disarankan): MongoDB Atlas

Kredit **$50 dari Student Pack** cukup untuk sesi bot ini bertahun-tahun
(1 dokumen creds + beberapa ratus dokumen kunci, ukuran < 1 MB).

1. Buat cluster gratis **M0** di https://cloud.mongodb.com
2. **Database Access** → buat user khusus bot (jangan pakai user admin):
   mis. `bot-eyanvers` dengan password panjang
3. **Network Access** → `0.0.0.0/0` (hosting seperti Heroku punya IP dinamis;
   kalau mau lebih rapat, pakai IP tetap host Anda)
4. **Connect → Drivers** → salin connection string
5. Isi di tempat rahasia (jangan di repo):
   ```bash
   # Heroku
   heroku config:set MONGODB_URI='mongodb+srv://bot-eyanvers:PASSWORD@cluster0.xxxx.mongodb.net/?retryWrites=true&w=majority'
   heroku config:set MONGODB_DB=eyanvers
   ```
6. Uji sebelum jalan:
   ```bash
   MONGODB_URI='mongodb+srv://…' npm run cek:sesi
   ```

Contoh keluaran yang benar:

```
 mode terpilih   : MONGO
 tersambung · db eyanvers · 0 dokumen sesi · driver 6.22.0
 tulis→baca→hapus: BERHASIL
 SESI PERSISTEN SIAP: bot akan menyimpan login WhatsApp di MongoDB.
```

Setelah bot pairing sekali, restart tidak akan meminta pairing lagi. Cek dengan
`heroku ps:restart` lalu lihat log: tidak ada kode pairing baru.

## Cara 2: volume

- **Railway**: tambahkan volume, mount di `/data`. `config.js` otomatis memakai
  `/data/sessions` (tidak perlu env apa pun).
- **Docker/VPS**: `docker run -v /srv/eyanvers:/data …`
- **Heroku**: tidak punya volume — pakai MongoDB (Cara 1).

## Variabel lingkungan

| Variabel | Arti |
|---|---|
| `MONGODB_URI` | connection string. Kosong = mode folder. |
| `MONGODB_DB` | nama database (default `eyanvers`) |
| `MONGODB_TIMEOUT_MS` | batas waktu sambung (default `8000`) |
| `SESI_MODE` | paksa `mongo` / `volume` / `berkas` |
| `SESSION_DIR` | folder sesi untuk mode folder |

## Keamanan — ini penting

- Dokumen `creds` + kunci di MongoDB **setara kendali penuh atas akun WhatsApp**
  yang tertaut. Perlakukan connection string seperti password akun.
- Pakai user database khusus bot dengan hak hanya pada satu database.
- Jangan pernah menaruh `MONGODB_URI` di repo, screenshot, atau chat. Repo ini
  punya uji yang menolak kunci/PAT ikut ter-commit.
- Kalau HP hilang / ingin memutus semua: WhatsApp → **Perangkat tertaut** →
  keluarkan perangkat, lalu `sesi.hapusSemua()` terjadi otomatis saat bot
  menerima `loggedOut` (`index.js` memanggil `hapusSesi`).

## Yang diuji (bukan klaim)

`npm run uji:sesi` → **18 pemeriksaan**, memakai `BufferJSON` & `initAuthCreds`
**asli dari Baileys** yang terpasang, dengan adapter memori (tanpa jaringan):

- creds tersimpan & terbaca utuh, termasuk Buffer
- `keys.get` roundtrip; id yang tidak ada → objek kosong; nilai `null` menghapus
- simulasi restart: state baru tetap melihat creds + kunci lama
- pemilih mode: URI+paket → mongo; tanpa paket → folder; `SESI_MODE` memaksa
- mode folder: `saveCreds()` benar-benar menulis `creds.json`, `hapusSesi()` membersihkan
- mode mongo gagal sambung → jatuh ke folder tanpa crash

Yang **belum** diuji: sambungan ke MongoDB sungguhan (butuh connection string
Anda) — itulah gunanya `npm run cek:sesi`, yang menulis, membaca, lalu menghapus
satu dokumen uji.
