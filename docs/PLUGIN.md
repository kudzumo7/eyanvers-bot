# Plugin — cara bot ini benar-benar bertambah kemampuannya

## Bedanya "skill" dan "alat"

| | Skill Hermes (150 buah) | Plugin (`plugins/*.js`) |
|---|---|---|
| Bentuk | berkas panduan `SKILL.md` | kode yang dijalankan |
| Siapa yang memakai | agen Python (`hermes`) | **bot WhatsApp ini** |
| Menambah tindakan bot? | **tidak** | **ya** |
| Bisa dipanggil model? | tidak | ya, otomatis masuk prompt |
| Menghasilkan berkas nyata? | tidak | ya (PNG, PDF, XLSX) |

Skill tetap berguna sebagai panduan kerja, tapi kalau tujuannya "bot bisa
melakukan hal baru", jalurnya adalah plugin.

## Tambah satu kemampuan = satu berkas

```js
// plugins/ringkas-gambar.js
module.exports = {
  id: 'ringkas_gambar',                 // huruf kecil, garis bawah
  label: 'ringkas gambar',              // 1–4 kata, tampil di menu
  keterangan: 'Membuat versi kecil sebuah gambar agar hemat kuota.',
  parameter: { berkas: 'nama berkas di folder kerja', lebar: 'lebar baru (px)' },
  async jalankan(arg, konteks) {
    const alat = require('../lib/agen/alat');
    const jalur = alat.jalurKerja(arg.berkas);
    // ... kerja nyata di sini ...
    return { hasil: 'ringkasan untuk model', berkas: jalur };
  },
};
```

Setelah itu: `npm run uji:plugin`. Tidak ada langkah lain — alat langsung ikut
di prompt agen, di menu, dan di log audit.

## Yang sudah ada (5 plugin, alat 30 → 35)

| id | Kemampuan | Pustaka |
|---|---|---|
| `buat_qr` | teks/tautan → PNG QR 720 px | `qrcode` |
| `baca_qr` | foto berisi QR → isi teksnya | `jsqr` + `sharp` |
| `olah_pdf` | gabung / ambil halaman / putar PDF | `pdf-lib` |
| `tabel_ke_excel` | CSV/TSV → `.xlsx` asli, angka sebagai angka | `xlsx` |
| `hitung` | aritmatika tepat, pengurai sendiri (bukan `eval`) | — |

## Pengaman

1. Plugin rusak **dilewati dan dilaporkan** — bot tetap jalan dengan alat inti.
2. Id yang menimpa alat inti **ditolak**; id ganda ditolak.
3. Tanpa `jalankan()` atau tanpa `keterangan` → ditolak (model tidak akan tahu
   kapan memakainya).
4. `hitung` tidak memakai `eval`: hanya angka, `+ - * / % ^`, kurung, dan fungsi
   bernama. `require("fs")`, `process.exit(1)`, `alert(1)` → dijawab GAGAL.

## Bukti (dari `npm run uji:plugin` — 15 uji, 0 gagal)

- `buat_qr` menghasilkan PNG nyata (bukan teks "berhasil"), lalu `baca_qr`
  membacanya balik dan isinya cocok.
- `olah_pdf` menggabung 2 PDF dan jumlah halaman hasil bertambah.
- `tabel_ke_excel` menghasilkan `.xlsx` (zip/OOXML) yang dibuka balik memuat
  sel `["Kopi", 15000]`.
- Menu memuat kelima label; prompt agen memuat kelima id.
- Setiap panggilan tercatat di `database/agen-log.jsonl`.
