# Contoh keluaran nyata (dijalankan di sandbox, bukan karangan)

Dijalankan dengan **server MongoDB sungguhan** (mongod lokal) pada 2026-12-30 12:04 UTC.
Tujuannya: Anda bisa membandingkan keluaran di komputer/Heroku Anda dengan acuan ini.

## 1. `npm run cek:sesi` — berhasil

```
 mode terpilih   : MONGO
 folder sesi     : /home/user/eyanvers-bot/sessions

 menyambung ke MongoDB…
 tersambung · db eyanvers · 7 dokumen sesi · driver 6.22.0
 tulis→baca→hapus: BERHASIL
==================================================================
 SESI PERSISTEN SIAP: bot akan menyimpan login WhatsApp di MongoDB.
 LULUS 1 · GAGAL 0
```

Yang penting: `mode terpilih : MONGO` dan `tulis→baca→hapus: BERHASIL`.

## 2. `npm run migrasi:sesi` — berhasil

```
 database    : eyanvers
 berkas dibaca: 5
   app-state-sync-key     1 berkas
   pre-key                2 berkas
   session                1 berkas
 creds       : ditulis
 dokumen tulis: 6 (berisi bentuk id alternatif — lihat catatan di berkas ini)

 VERIFIKASI BACA-BALIK
 creds cocok        : YA
 kunci contoh cocok : 6/6
 total dokumen di db: 7
==================================================================
 ✅ MIGRASI BERHASIL.
    Langkah berikutnya: matikan bot lama, nyalakan bot dengan MONGODB_URI.
    Bot harus langsung tersambung TANPA pairing baru.
```

Yang penting: `creds cocok : YA` dan `kunci contoh cocok : N/N` (angkanya sama).

## 3. `migrasi:sesi` tanpa `MONGODB_URI` — ditolak

```

❌ MONGODB_URI belum diisi.
   Set variabel itu dulu (jangan ditulis ke berkas repo), contoh:
   MONGODB_URI='mongodb+srv://…' node tools/migrasi-sesi-mongo.js --dari ./sessions
```

## 4. `cek:sesi` dengan alamat database salah — gagal rapi, bot tetap bisa jalan

```

 menyambung ke MongoDB…
 GAGAL: querySrv ENOTFOUND _mongodb._tcp.cluster0.contoh.mongodb.net
 Bot tetap jalan memakai folder sesi, tapi akan minta pairing setelah restart.
 LULUS 0 · GAGAL 1
==================================================================
```

## 5. `migrasi:sesi` — lihat dulu tanpa menulis (dry-run)

```
 database    : eyanvers
 berkas dibaca: 5
   app-state-sync-key     1 berkas
   pre-key                2 berkas
   session                1 berkas
 creds       : akan ditulis
 dokumen tulis: 6 (berisi bentuk id alternatif — lihat catatan di berkas ini)

 (dry-run: tidak ada yang ditulis)
==================================================================
```

## 6. Uji otomatis di MongoDB sungguhan

```
 UJI SESI DI MONGODB SUNGGUHAN (mongod lokal)
======================================================================
 mongod: mongodb://127.0.0.1:<port>/ · db uji_sesi
✅ tersambung ke server MongoDB sungguhan
✅ siapkanSesi memilih mode mongo saat MONGODB_URI diisi
✅ creds + kunci tertulis, lalu terbaca oleh proses "baru" (restart)
✅ migrasi folder Baileys → MongoDB nyata: isi sama persis
✅ hapusSesi (logged out) mengosongkan database
✅ Mongo mati → bot tetap jalan pakai folder (tidak crash)
=================================================
 LULUS 6 · GAGAL 0
=================================================
```

## Kalau keluaran Anda berbeda

| Yang Anda lihat | Artinya | Yang perlu dilakukan |
|---|---|---|
| `gagal menyambung ke MongoDB: querySrv ENOTFOUND` | nama cluster salah / DNS | salin ulang connection string dari Atlas |
| `Server selection timeout` | IP belum diizinkan | Atlas → Network Access → `0.0.0.0/0` |
| `Authentication failed` | user/password salah | buat user database baru, ganti di URI (URL-encode karakter khusus) |
| `creds cocok: TIDAK` | berkas creds rusak / folder salah | pastikan `--dari` menunjuk folder berisi `creds.json` |
| `kunci contoh cocok: 4/6` | id berkas tidak terpulihkan | kirim keluarannya ke saya — aturan pemulihan id bisa ditambah |
| `folder sesi tidak ditemukan` | jalur folder salah | pakai `--dari` dengan jalur absolut |
