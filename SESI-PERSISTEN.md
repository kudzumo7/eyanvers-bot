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


## Memindahkan sesi lama tanpa pairing ulang (`tools/migrasi-sesi-mongo.js`)

Kalau bot lama masih punya folder `sessions/` yang sah, **jangan logout** — pindahkan
sesinya. Bot baru akan memakai perangkat tertaut yang sama.

```bash
# 1. lihat dulu apa isinya (tidak menulis apa pun, tidak butuh database)
node tools/migrasi-sesi-mongo.js --dari ./sessions --dry-run

# 2. salin ke MongoDB
MONGODB_URI='mongodb+srv://…' node tools/migrasi-sesi-mongo.js --dari ./sessions

# 3. matikan bot lama, lalu jalankan bot ini dengan MONGODB_URI yang sama
```

Opsi: `--timpa` (timpa `creds` yang sudah ada di database), `--dari <folder>`
(default `./sessions`, atau `SESSION_DIR`).

### Kenapa aman, dan batas jujurnya

- Isi berkas sesi Baileys **sudah** berbentuk `JSON.stringify(data, BufferJSON.replacer)`
  — persis bentuk yang disimpan di MongoDB. Alat ini **menyalin teks apa adanya**,
  tidak mengurai lalu menyusun ulang.
- Nama berkas Baileys bersifat **lossy**: `:` → `-` dan `/` → `__`. Id asli tidak
  selalu bisa dipulihkan secara unik. Karena itu tiap kunci ditulis ke **semua bentuk
  id yang masuk akal** (mis. `6281234-12@…` **dan** `6281234:12@…`), dan Baileys
  akan meminta salah satunya. Akibatnya jumlah dokumen bisa 2–3× jumlah berkas —
  ratusan dokumen kecil, tidak masalah.
- Setelah menulis, alat **membaca balik** dari database dan membandingkan dengan
  berkas asli (`creds cocok: YA`, `kunci contoh cocok: 11/11`).
- Yang **belum** diuji: migrasi ke MongoDB sungguhan (butuh connection string Anda).
  Yang sudah diuji otomatis (`npm run uji:migrasi`, 11 cek): folder yang ditulis
  `useMultiFileAuthState` **asli** Baileys → migrasi → dibaca lewat `buatStateMongo`,
  hasil `keys.get()` dan `creds` **sama persis** dengan pembacaan dari folder,
  termasuk id ber-`:` dan ber-`/`.
- Kalau bot lama sudah mati dan foldernya hilang, migrasi tidak mungkin — pairing
  sekali di bot baru, lalu sesi permanen.

### Bug yang ketangkap saat membuat alat ini

Versi pertama `lib/sesi-mongo.js` mengembalikan `app-state-sync-key` sebagai objek
biasa, padahal Baileys versi folder mengubahnya jadi objek protobuf
(`AppStateSyncKeyData.fromObject`). Uji lama tidak menangkapnya karena hanya menguji
nilai umum. Sudah diperbaiki di `lib/sesi-mongo.js`, dan sekarang ada uji yang
sengaja dibuat begitu — terbukti gagal kalau perbaikan dicabut.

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
- (`uji:mongo-nyata`, 6 cek) server MongoDB sungguhan: creds + kunci tertulis lalu
  terbaca oleh proses "baru" (restart), migrasi folder → database isinya sama
  persis, `hapusSesi` mengosongkan database, Mongo mati → jatuh ke folder

Yang **belum** diuji di berkas uji itu: sambungan ke MongoDB sungguhan — itulah
gunanya `npm run cek:sesi`, yang menulis, membaca, lalu menghapus satu dokumen uji.
Ada juga uji khusus server nyata: `npm run uji:mongo-nyata` (6 cek, memakai mongod
lokal dari paket dev `mongodb-memory-server`).

### Contoh keluaran yang benar & daftar kegagalan umum

Lihat **`CONTOH-KELUARAN.md`** — isinya keluaran asli yang saya jalankan terhadap
server MongoDB sungguhan (berhasil, ditolak, gagal sambung, dry-run), plus tabel
"kalau keluaran Anda berbeda artinya apa".
