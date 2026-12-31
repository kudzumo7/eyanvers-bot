# EYANVERS — agen WhatsApp (bukan kumpulan perintah)

Satu nomor WhatsApp, satu agen. Kamu kirim pesan biasa (tanpa prefix), agen
memahaminya, memakai alat (cari web, baca halaman, jalankan kode, bikin PDF/DOCX,
ingat fakta, jadwalkan pengingat), lalu menjawab. **Hermes Agent** jadi otak
utamanya; 14 penyedia AI lain jadi cadangan otomatis.

- Tanpa `!menu`, tanpa `.perintah`, tanpa tombol menu. Semua kemampuan agen
  dipakai lewat bahasa biasa.
- Semua layanan yang dipakai **punya jalur gratis**, dan tiap layanan punya
  alternatif (lihat `hermes-pack/ALTERNATIF.md`).
- Semua tindakan agen dicatat (audit log) — bisa dibaca pemilik.

---

## 1. Jalankan (5 menit)

```bash
# Node 20+
npm install

# .env minimal
cat > .env <<'EOF'
OWNER_NUMBER=628xxxxxxxxxx
PREFIX=!
PAIRING_NUMBER=628xxxxxxxxxx
HERMES_CLI_MODEL=liquid/lfm-3-1.7b:free   # model gratis; bebas diganti
OPENROUTER_API_KEY=sk-or-...              # satu kunci cukup untuk mulai
EOF

npm start          # nyalakan bot
npm run pair       # tampilkan kode pairing (masukkan dari WhatsApp)
```

Panduan Hermes lengkap (termasuk kenapa dulu "tidak aktif"): **`HERMES.md`**.
Syarat server & library: **`SYARAT-SISTEM.md`**.

---

## 2. Otak: Hermes + 14 cadangan

Hermes dipakai lewat dua jalur, dipilih otomatis:

| Jalur | Syarat | Untuk |
|---|---|---|
| CLI | `hermes` ada di PATH (`HERMES_CLI=0` mematikan) | paling mudah, tanpa layanan tambahan |
| HTTP | `HERMES_URL` + `HERMES_API_KEY` + `hermes gateway` | percakapan ramai (lebih cepat) |

Kalau Hermes tidak menjawab, rantai penyedia lain langsung mengambil alih
(tidak ada pesan gagal ke pengguna):

`hermes · groq · gemini · openrouter · mistral · pollinations · kilo · nvidia · cerebras · together · deepseek · azure · cloudflare · ollama · arena`

Pencarian web: **brave · tavily · searxng · firecrawl · DDGS** (otomatis pilih
yang punya kunci; tanpa kunci tetap ada jalur gratis).

Perintah diagnosa:

```bash
npm run cek:hermes            # biner, mode, model, skill, kesiapan penyedia
npm run cek:hermes -- --nyata # + satu prompt sungguhan (bukti, bukan klaim)
npm run uji:cari-alternatif   # 10 pemeriksaan rantai alternatif
```

---

## 3. Alat yang dimiliki agen

| Alat | Gunanya |
|---|---|
| `waktu_sekarang` | tanggal/jam zona Asia/Jakarta |
| `cari_web` | pencarian + ringkasan sumber |
| `baca_halaman` | ambil isi URL jadi teks |
| `jalankan_kode` | jalankan JS/Python/shell di folder kerja (berbatas waktu) |
| `tulis_berkas` · `baca_berkas` · `daftar_berkas` · `kirim_berkas` | berkas di folder kerja |
| `buat_pdf` | PDF valid (penulis PDF sendiri, tanpa layanan luar) |
| `buat_docx` | DOCX valid (python-docx, atau penulis OOXML bawaan bila tidak ada) |
| `olah_gambar` | ubah ukuran/format gambar |
| `transkrip_suara` | ubah voice note jadi teks |
| `ingat` · `lupa` | memori fakta jangka panjang |
| `jadwalkan` · `daftar_jadwal` · `batal_jadwal` | pengingat ("besok jam 7", "2 jam lagi") |

Agen juga **mengingat otomatis** fakta penting dari percakapan (bisa dimatikan
dengan `AGEN_INGAT_OTOMATIS=0`) dan mencatat pemakaian kuota tiap penyedia
(grafik di panel).

---

## 4. Panel web

```bash
PORT=8080 PAIR_TOKEN=<rahasia> npm run dashboard
```

| Halaman | Isi |
|---|---|
| `/agent` | keadaan agen: penyedia siap, pemakaian kuota, audit tindakan, memori |
| `/pair` | kode pairing (hanya tampil bila `PAIR_TOKEN` benar) |

Binding `0.0.0.0` supaya bisa diakses dari luar container. Kode pairing adalah
kredensial akun WhatsApp — panel tidak pernah menampilkannya tanpa token sah.

---

## 5. Sesi & data

| Berkas/folder | Isi |
|---|---|
| `database/db.json` | pengaturan, memori, jadwal (runtime, tidak di-commit) |
| `database/agen-log.jsonl` | audit semua tindakan agen |
| `database/agen-pakai.json` | hitungan pemakaian penyedia (reset harian) |
| `tmp/agen-kerja/` | folder kerja agen (berkas sementara) |
| `sessions/` | sesi WhatsApp (bisa dipindah ke MongoDB) |

Sesi bisa dibuat tahan restart: **`SESI-PERSISTEN.md`**
(`npm run migrasi:sesi`, `npm run status:sesi`, `npm run uji:mongo-nyata`).

---

## 6. Perintah npm yang penting

| Perintah | Gunanya |
|---|---|
| `npm start` / `npm run pair` | jalankan bot / tampilkan kode pairing |
| `npm run uji:semua` | **gate**: semua uji sekaligus (33 skrip) |
| `npm run uji:agen` | uji agen menyeluruh (31 pemeriksaan) |
| `npm run uji:hermes-cli` | uji Hermes mode CLI (10 pemeriksaan) |
| `npm run cek:hermes` | diagnosa Hermes (`--nyata` untuk uji jawaban) |
| `npm run lengkapi:skill` | pasang skill Hermes yang belum ada (`--tarball` = cara pasti) |
| `npm run rekap:pasang` | rekap skill terpasang dari disk |
| `npm run cek:id-skill` | pastikan semua id skill di katalog dikenal Hermes |
| `npm run cek:plugin` | periksa katalog plugin Hermes (82 plugin) |
| `npm run siap:hosting` | periksa kesiapan hosting (bloker + rahasia tidak dicetak utuh) |
| `npm run diagnosa` | diagnosa bot: kunci, sesi, folder, jaringan |
| `npm run uji:kode` | 53 pemeriksaan kebersihan kode |
| `npm run uji:sfx` | 157 pemeriksaan efek suara game |
| `npm run push` | push aman (fetch + rebase, tanpa `--force`) |

---

## 7. Hasil uji terakhir (nyata)

```
npm run uji:semua            → 33 skrip: lulus semua
npm run uji:agen             → 31 lulus · 0 gagal
npm run uji:hermes-cli       → 10 lulus · 0 gagal (termasuk jawaban "Siap")
npm run cek:hermes -- --nyata → 5 lulus · 0 gagal
npm run uji:kode             → 52 lulus · 0 gagal
npm run uji:sfx              → 157 lulus · 0 gagal
npm run cek:deploy           → 42 lulus · 0 gagal
```

Uji yang butuh layanan luar (MongoDB, jaringan) **dilewati dengan jujur** dan
dilaporkan sebagai "DILEWATI", bukan dihitung lulus.

---

## 8. Struktur repo

```
index.js               masuk: pesan WhatsApp → agen → jawaban
pair.js                tampilkan kode pairing
lib/agen/              inti agen: alat, memori, jadwal, pemakaian, berkas office
lib/hermes.js          klien Hermes (mode cli + http)
lib/kolektif.js        siapa yang "siap" jadi otak (termasuk Hermes)
lib/ai.js              rantai 15 penyedia + pemilihan model gratis
lib/cari-web.js        pencarian + alternatif sumber
lib/panel-agent.js     halaman /agent
lib/panel-pairing.js   halaman /pair
lib/sesi-mongo.js      sesi tahan restart
web/server.js          server panel (PORT, PAIR_TOKEN)
tools/                 alat diagnosa & uji (gate, lengkapi-skill, cek-hermes, …)
hermes-pack/           katalog skill resmi, plugin, skrip pasang, alternatif
database/              data runtime (tidak di-commit)
```

---

## 9. Dokumen (9 berkas, sengaja sedikit)

| Dokumen | Isi |
|---|---|
| `README.md` | halaman ini |
| `AGEN-TOTAL.md` | cara kerja agen, alat, keamanan, hasil uji, daftar dokumen |
| `HERMES.md` | Hermes: CLI vs HTTP, skill 142, diagnosa, batasan yang jujur |
| `PACK-HERMES.md` | paket Hermes (katalog, memori, skrip) |
| `MIGRASI-HERMES-WA.md` | memindahkan sesi WhatsApp ke Hermes |
| `SESI-PERSISTEN.md` | sesi tahan restart (MongoDB/berkas) |
| `RAILWAY.md` | deploy Railway |
| `HEROKU.md` | deploy Heroku |
| `SYARAT-SISTEM.md` | kebutuhan server & library |

20 dokumen lama (panduan menu, laporan lama, katalog perintah) sudah dihapus
karena menjelaskan fitur yang tidak ada lagi — daftarnya di `AGEN-TOTAL.md`.

---

## 10. Batasan yang perlu kamu tahu (jujur)

- **Kuota gratis terbatas.** Kalau semua penyedia kena limit, agen menjawab
  jujur bahwa sedang tidak ada otak yang siap — bukan mengarang jawaban.
- **Mode CLI Hermes menyalakan proses per pesan** (±3–6 detik). Untuk beban
  ramai, nyalakan `hermes gateway` dan pakai mode HTTP.
- **`jalankan_kode` itu nyata.** Pemilik memilih "bebas", jadi agen boleh
  menjalankan perintah sistem. Jalankan bot sebagai user biasa, bukan root.
- **Panel butuh `PAIR_TOKEN`.** Tanpa itu kode pairing tidak pernah tampil.
