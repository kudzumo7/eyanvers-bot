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
| — | `npm run status:sesi` membaca jejak koneksi (bukti bot benar-benar tersambung) |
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


## Membuktikan bot benar-benar terhubung (`npm run status:sesi`)

Saya tidak bisa "melihat" server Anda dari sini — jadi buktinya harus datang dari
bot Anda sendiri. Karena itu bot sekarang **menulis jejak koneksi** ke tempat sesi
disimpan (MongoDB atau folder), dan ada alat untuk membacanya:

```bash
npm run status:sesi        # di Heroku: heroku run npm run status:sesi
```

Keluaran saat benar-benar terhubung:

```
 mode sesi      : MONGO
 akun tertaut   : 6281234567890:12@s.whatsapp.net (Eyan)   ← dari creds.me
 keadaan        : TERHUBUNG — heartbeat 34 dtk lalu
 jejak terakhir : terhubung · 2026-12-30T12:40:11.000Z
 dicatat oleh   : mode mongo · bot hidup 3 jam 12 menit
 ✅ BUKTI: bot menulis heartbeat baru-baru ini memakai sesi ini.
```

Cara kerjanya: setiap `connection === 'open'` bot menulis `{terhubung, jid, nama,
waktu, mode, uptime}` lalu memperbaruinya **tiap 2 menit** (heartbeat). Kalau bot
mati, heartbeat berhenti dan status berubah jadi **TIDAK PASTI** — bukan terus
mengaku terhubung. Jejak **tidak** berisi kunci rahasia (ada uji khusus untuk itu).

Empat kemungkinan hasil:

| Keadaan | Arti |
|---|---|
| `TERHUBUNG` (exit 0) | bukti kuat: bot hidup dan menulis heartbeat baru |
| `TIDAK PASTI` (exit 1) | ada sesi, heartbeat basi → bot mati, atau kode lama belum punya fitur jejak |
| `TERPUTUS` (exit 1) | bot mencatat putus terakhir kali (kode ditampilkan) |
| `TIDAK ADA BUKTI` (exit 1) | belum ada jejak; kalau creds ada berarti bot belum jalan dengan kode ini |

### Tiga bukti yang saling menguatkan

1. **Heartbeat** di atas (dari bot sendiri).
2. **Log**: `heroku logs -n 200 | grep -E "\[SESI\]|\[CONNECTED\]"` → harus ada
   `[CONNECTED] 🌸 EYANVERS terhubung ke WhatsApp!`.
3. **WhatsApp di HP**: Pengaturan → **Perangkat tertaut** → ada perangkat bot
   dengan waktu aktif baru.

Kalau ketiganya cocok, itu bukti — bukan klaim saya.


## Label perangkat: sekarang "Hermes (Ubuntu)" (bawaan)

Di HP, WhatsApp → **Perangkat tertaut** menampilkan `<app> (<platform>)`. Dulu bot
memakai hard-code `Browsers.ubuntu('Chrome')` sehingga tertulis **"Chrome (Ubuntu)"**
— itu cuma nama tampilan, bukan sistem yang dipakai bot.

**Bawaannya sekarang `Hermes (Ubuntu)`** (tanpa set variabel apa pun). Bisa diganti:

```bash
DEVICE_APP=EYANVERS     # nama yang tampil
DEVICE_OS=Ubuntu        # hanya: Ubuntu | Mac OS | Windows | Baileys
```

Platform di luar empat itu otomatis dikembalikan ke Ubuntu, karena platform asing
membuat WhatsApp menolak/menahan pairing. Nama >24 karakter dipotong.

### Kenapa di HP Anda mungkin masih "Chrome (Ubuntu)"

Nama perangkat **dikunci saat pairing** dan tidak bisa diubah dari sesi lama — tidak
ada API WhatsApp untuk mengganti nama perangkat tertaut. Jadi perubahan ini baru
terlihat setelah bot **pairing ulang sekali**:

1. Pastikan kode terbaru yang jalan: log memuat `[SESI]` dan `[CONNECTED]`.
2. HP → WhatsApp → **Pengaturan → Perangkat tertaut** → pilih perangkat bot → **Log keluar**.
3. Bot akan mencetak `[LOGGED OUT]` lalu menghapus sesi dan siap pairing baru.
4. Buka **halaman status bot** (`http://server-anda:PORT`) → klik **Minta kode**.
5. Di HP: **Tautkan perangkat → Tautkan dengan nomor telepon** → masukkan kode.
6. Setelah `[CONNECTED]`, daftar perangkat tertaut akan menampilkan **"Hermes (Ubuntu)"**.

Kalau Anda tidak mau pairing ulang sekarang: biarkan saja. Label lama **tidak**
memengaruhi fungsi apa pun — pesan, grup, status, semua tetap sama.


## Panel untuk minta kode pairing — di mana?

Halaman itu **dibuat oleh bot itu sendiri**, dari `lib/statuspage.js`, di
`PORT` (default **8080**). Bukan situs di internet — alamatnya tergantung tempat
bot dijalankan:

| Bot dijalankan di | Alamat panel |
|---|---|
| Ubuntu VPS / server sendiri | `http://IP-SERVER:8080` (atau `http://localhost:8080` kalau dari server itu) |
| Termux (bot di HP Android) | `http://127.0.0.1:8080` di browser HP yang sama |
| Heroku | `https://nama-app-anda.herokuapp.com` (Heroku memberi `PORT` sendiri; jangan pakai :8080) |
| Railway / Render | alamat publik yang diberikan, biasanya `https://xxx.up.railway.app` |
| Docker | `http://IP-SERVER:8080` (pastikan `-p 8080:8080`) |

Kalau halaman tidak terbuka di VPS: buka portnya —
```bash
sudo ufw allow 8080/tcp
```
dan kalau di belakang router, teruskan port 8080 ke IP server.

### Langkah pairing (di HP)

1. Buka panel di atas **dari HP atau PC**.
2. Klik **Minta kode** → muncul kode 8 digit (mis. `ABCD-1234`).
3. WhatsApp nomor bot → **Perangkat Tertaut → Tautkan Perangkat** →
   pilih **"Tautkan dengan nomor telepon"**.
4. Masukkan kode itu (tanpa tanda hubung).
5. Panel berubah jadi "Bot sudah terhubung"; log mencetak `[CONNECTED]`.

Aturan penting: **jangan minta kode berulang kali**. Kode baru membatalkan kode
lama, dan WhatsApp membatasi permintaan per nomor (bisa terkunci 30–60 menit).

### KEAMANAN — tolong dibaca

Tanpa pengaman, siapa pun yang bisa membuka port itu bisa melihat **nomor bot**
dan **meminta kode pairing**. Kode itu bisa dipakai menautkan perangkat lain ke
akun WhatsApp bot Anda. Karena itu sekarang ada `STATUS_TOKEN`:

```bash
STATUS_TOKEN=kata-sandi-panjang-anda
```

Kalau diisi, panel meminta token sebelum menampilkan nomor/kode; permintaan API
tanpa token dijawab `401`. Kalau port hanya diakses dari localhost (Termux), token
tidak wajib. Diuji di `npm run uji:panel` (9 cek, termasuk token salah → 401 dan
kode **tidak** ikut diminta).


## Bot tidak menjawab chat pribadi? Jalankan `npm run diagnosa`

Perintah ini **hanya membaca** keadaan yang dipakai bot (tidak menyambung ke
WhatsApp, tidak mengubah apa pun), lalu menyebut penyebab yang paling mungkin:

```bash
npm run diagnosa
```

Yang diperiksa: sesi/creds dan heartbeat koneksi, `botMati`, `public`, ban,
prefix, kunci model AI, ada/tidaknya Hermes, dan jumlah perintah di `commands/`.

### Empat sebab paling sering "chat pribadi tidak direspon"

| Sebab | Tanda | Perbaikan |
|---|---|---|
| Bot belum tersambung | `npm run status:sesi` → TIDAK ADA BUKTI / TIDAK PASTI | jalankan bot, pairing lewat panel |
| `settings.public = false` | semua perintah dari nomor selain `OWNER_NUMBER` **diabaikan tanpa balasan** | kirim `.public on` dari nomor owner, atau ubah `settings.public` |
| Bot sedang `.mati` | `botMati: true` di database | kirim `.hidup` **dari nomor owner** |
| Chat tanpa prefix | bot hanya menjawab perintah berprefix (`.` `!` `#` `/`); chat biasa baru dijawab AI kalau kunci model ada | kirim `.menu`, bukan "halo" |

Aturan `public` itu nyata di kode, `index.js`:
```js
if (!settings.public && !ownerMode && m.prefix) return;   // diabaikan TANPA balasan
```
Jadi kalau Anda chat dari nomor yang bukan `OWNER_NUMBER` dan bot sedang tidak
public, bot **diam total** — bukan rusak, hanya tidak melayani.

### Soal menu: apakah "agent/Hermes" ada di menu?

Isi menu di WhatsApp berasal dari **kode yang sedang berjalan di server**, bukan
dari repo ini. Cara memastikan dari HP:

- `.menu` → cari kategori yang memuat perintah agent/AI
- `.hermes` → status Hermes (khusus owner): aktif, url, model, sehat
- `.hermes tes` → satu permintaan **sungguhan** ke Hermes + waktu respons

Kalau `.hermes` menjawab bahwa Hermes mati, itu bukan masalah WhatsApp — bot tetap
tersambung; yang belum siap hanya otak AI-nya (lihat `hermes-pack/pasang-hermes-ubuntu.sh`).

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

Lihat keluaran `npm run uji:sesi` di mesinmu — skrip itu mencetak angka asli terhadap
server MongoDB sungguhan (berhasil, ditolak, gagal sambung, dry-run), plus tabel
"kalau keluaran Anda berbeda artinya apa".
