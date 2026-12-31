# Desain di dalam bot — dan batas nyata Canva & Figma

> Diperiksa 31 Desember 2026. Semua yang tertulis di sini adalah hasil panggilan
> API sungguhan, bukan asumsi.

## Kenapa botnya sendiri yang menggambar

| Layanan | Yang benar-benar bisa | Yang TIDAK bisa |
|---|---|---|
| **Figma REST** | membaca berkas, node, style, export PNG/SVG/PDF, menulis komentar & webhook | **membuat** berkas atau desain baru |
| **Canva Connect** | membuat desain KOSONG dari preset, impor berkas, isi brand template (Enterprise), export PNG/PDF/PPTX/MP4, upload aset | menyusun poster dari teks bebas |

Jadi "suruh Canva yang bikin desainnya" tidak mungkin lewat API. Yang benar:
bot menggambar sendiri, lalu (kalau perlu) hasilnya diimpor ke Canva sebagai
aset/desain — itu justru jalur yang didukung.

Selain itu, koneksi Canva/Figma adalah alat di sesi ini, bukan milik bot di
hosting: bot tidak punya kredensial itu dan tidak boleh diberi kredensial akun
desain pribadi.

## Mesin desain bot (`lib/agen/desain.js`)

Digambar dengan `@napi-rs/canvas` (sudah jadi dependensi bot). Teks **diukur
sungguhan** lewat `measureText`, bukan ditebak dari jumlah huruf.

Sistem, bukan tempelan:
- grid 8 px, margin aman ±6,5% sisi terpendek, radius sudut = 1,5 × grid
- satu warna aksen; latar gradien gelap + cahaya aksen (bukan warna datar)
- **huruf mengecil otomatis dan tidak pernah memotong kata** — judul panjang
  kehilangan ekornya adalah bug yang sudah diuji (uji 53)
- blok isi ditata dengan anggaran ruang: baris brand & tombol dipesan lebih dulu,
  jadi poin terakhir tidak mungkin menabrak baris bawah

| Jenis | Ukuran bawaan | Isi |
|---|---|---|
| `poster` | 1080×1350 (`post`) | kicker, judul, subjudul, poin, CTA, brand |
| `kutipan` | 1080×1080 (`persegi`) | kutipan besar + atribusi |
| `promo` | 1080×1920 (`story`) | angka besar, subjudul, tombol |
| `thumbnail` | 1280×720 (`thumb`) | judul tebal + badge |
| `kartu` | 1080×600 (`kartu`) | kartu pengumuman di atas latar |
| `ui` | 390×844 (`ui`, skala 2×) | mockup layar HP: status bar, app bar, pencarian, kartu daftar, kartu statistik, nav bawah, FAB, home indicator |

Ukuran lain: `story` 1080×1920, `sampul` 1200×630.

## Memakai

Dari WhatsApp, cukup minta seperti biasa (alat `buat_desain`), atau:

```
buat_desain jenis=poster judul="Jualan Tanpa Ribet" subjudul="Template siap pakai"
            poin="Edit 30 detik;Tanpa aplikasi;Semua ukuran" cta="Coba gratis"
```

Ganti warna aksen tanpa mengubah kode:

```
DESAIN_AKSEN=#FF6B3D
DESAIN_LATAR=#0B0F14
DESAIN_FONT=DejaVu Sans
DESAIN_UI_SKALA=2
```

## Contoh hasil

Ada di `contoh-desain/` (poster, mockup UI, thumbnail, promo, kutipan) — semuanya
dibuat oleh mesin ini, tanpa Canva dan tanpa kunci API.

## Langkah berikutnya yang masuk akal

1. Impor hasil bot ke Canva sebagai aset/desain (`create_url_import_job`),
   lalu rapikan manual di sana kalau perlu.
2. Kalau punya brand template Canva (Enterprise), isi otomatis lewat
   `create_autofill_job` — ini satu-satunya cara Canva "membuat desain" dari data.
3. Warna brand dari Figma: ambil dari *published styles* (`get_team_styles`),
   lalu tulis ke `DESAIN_AKSEN`/`DESAIN_LATAR`. Pada akun ini Figma menjawab
   "style library tidak ditemukan", jadi palet bawaan yang dipakai.
