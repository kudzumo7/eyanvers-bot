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

### Kecepatan menjawab

Agen bertanya ke beberapa model sekaligus, tapi **balasan dikirim begitu ada satu
jawaban sah** (plus jeda tenggang 3,5 dtk supaya model lain yang hampir selesai
boleh ikut). Model yang menggantung tidak lagi menahan semuanya:

```
pertanyaan sama, penyedia sama:  25,1 dtk  →  3,8 dtk
```

Atur di `.env` kalau perlu: `AGENT_JEDA_TENGGANG_MS` (0 = langsung jawab,
3500 = bawaan, maks 15000), `AGENT_BATAS_MS`, `AGENT_MAKS_MODEL`.

## 4. Avatar VTuber (wajah agen)

Wajah agen berupa **karakter 3D (VRM)** yang hidup di peramban: berkedip, menoleh
mengikuti kursor, mulut bergerak saat bicara, rambut berayun. Digambar dengan
`three.js` + `@pixiv/three-vrm` (keduanya MIT) — tanpa layanan luar, tanpa
akun, dan mesinnya dilayani panel sendiri.

Ada **dua karakter** yang bisa diganti langsung dari halamannya:

| Karakter | Model | Asal · lisensi |
|---|---|---|
| **Alicia** (bawaan) | AliciaSolid_vrm-0.51 | Niconi Solid-chan · VRM Public License 1.0 |
| **Mira** | VRM1_Constraint_Twist_Sample | contoh resmi pixiv/three-vrm |

| Alamat | Isi |
|---|---|
| `/avatar` | wajah 3D hidup — pilih karakter, ekspresi, palet, tombol bicara |
| `/avatar?model=mira` | langsung membuka karakter tertentu |
| `/avatar/info` | JSON: model apa yang dipakai, ukuran, lisensi |
| `/avatar-2d` | versi 2D (SVG) — ringan, untuk perangkat tanpa WebGL |
| `/avatar.svg?mood=senang` | satu gambar SVG, bisa ditanam di mana saja |
| `/avatar.png?mood=fokus&lebar=1000&papan=0` | PNG lewat `sharp` — thumbnail & stiker WhatsApp |

**Model karakter.** Berkas `.vrm` (7,5 MB dan 10,3 MB) tidak disimpan di repo:
ukurannya besar dan lisensinya milik pembuatnya. Saat pertama diminta, panel
mengunduhnya dari sumber resmi ke `avatar-model/<id>.vrm` (masuk `.gitignore`),
lalu melayaninya sendiri — sesudah itu tidak butuh internet lagi.

```bash
npm run avatar:model              # unduh karakter yang belum ada
node tools/ambil-vrm.js mira      # unduh satu karakter saja
node tools/ambil-vrm.js --info    # lihat keadaan berkas & lisensi
```

Mau karakter sendiri? Bikin gratis di VRoid Studio, lalu timpa salah satu
berkas di atas (atau set `AVATAR_VRM=/jalur/karakter.vrm` untuk menggantikan
karakter pertama). Daftar karakter ada di `lib/avatar-vrm.js` (`DAFTAR`).

**Ekspresi & palet** — 6 ekspresi (`netral · senang · fokus · kaget · sedih ·
error`) dan 3 palet (`malam · sakura · siang`). Halaman mengikuti keadaan agen
tiap 2,5 dtk, jadi lencana statusnya data nyata dari `/api/agent/status`.

**Agen bisa mengirim wajahnya sendiri** lewat alat `avatar_agen`
(`ekspresi`, `warna`, `papan`) → lalu `kirim_berkas`. Alat ini memakai jalur
SVG + PNG, jadi tetap jalan di server tanpa GPU.

Kalau peramban tidak punya WebGL atau model gagal dimuat, halaman **jujur
turun** ke avatar 2D dan menuliskan alasannya — bukan layar kosong.

```bash
npm run uji:avatar        # 17 pemeriksaan (SVG, 6 ekspresi, PNG, alat, rute, mesin 3D, 2 karakter)
npm run avatar:bangun     # bangun ulang web/vendor/vrm.min.js (butuh esbuild)
```

## 5. Panel web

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

## 6. Sesi & data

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

## 7. Perintah npm yang penting

| Perintah | Gunanya |
|---|---|
| `npm start` / `npm run pair` | jalankan bot / tampilkan kode pairing |
| `npm run uji:semua` | **gate**: semua uji sekaligus (33 skrip) |
| `npm run uji:agen` | uji agen menyeluruh (34 pemeriksaan) |
| `npm run hosting` | panel + bot dalam satu layanan (Railway/Render): dashboard naik, bot menyala otomatis |
| `npm run cek:visi` | apakah bot benar-benar bisa membaca gambar (uji dengan gambar buatan) |
| `npm run cek:jauh -- <url>` | cek bot di hosting dari luar: proses hidup? WhatsApp tersambung? AI siap? |
| `npm run diagnosa -- --jawab` | tanya AI lewat jalur agen asli (tanpa WhatsApp): memisahkan masalah koneksi dari masalah AI |
| `npm run uji:hermes-cli` | uji Hermes mode CLI (10 pemeriksaan) |
| `npm run cek:hermes` | diagnosa Hermes (`--nyata` untuk uji jawaban) |
| `npm run lengkapi:skill` | pasang skill Hermes yang belum ada (`--tarball` = cara pasti) |
| `npm run rekap:pasang` | rekap skill terpasang dari disk |
| `npm run cek:id-skill` | pastikan semua id skill di katalog dikenal Hermes |
| `npm run cek:plugin` | periksa katalog plugin Hermes (82 plugin) |
| `npm run siap:hosting` | periksa kesiapan hosting (bloker + rahasia tidak dicetak utuh) |
| `npm run diagnosa` | diagnosa bot: kunci, sesi, folder, jaringan |
| `npm run uji:avatar` | 17 pemeriksaan avatar (3D + SVG + alat) |
| `npm run uji:kode` | 53 pemeriksaan kebersihan kode |
| `npm run uji:sfx` | 157 pemeriksaan efek suara game |
| `npm run push` | push aman (fetch + rebase, tanpa `--force`) |

---

## 8. Hasil uji terakhir (nyata)

```
npm run uji:semua            → 33 skrip: lulus semua
npm run uji:agen             → 34 lulus · 0 gagal
npm run uji:hermes-cli       → 10 lulus · 0 gagal (termasuk jawaban "Siap")
npm run cek:hermes -- --nyata → 5 lulus · 0 gagal
npm run uji:kode             → 52 lulus · 0 gagal
npm run uji:sfx              → 157 lulus · 0 gagal
npm run cek:deploy           → 42 lulus · 0 gagal
npm run uji:avatar           → 17 lulus · 0 gagal
```

Uji yang butuh layanan luar (MongoDB, jaringan) **dilewati dengan jujur** dan
dilaporkan sebagai "DILEWATI", bukan dihitung lulus.

---

## 9. Struktur repo

```
index.js               masuk: pesan WhatsApp → agen → jawaban
pair.js                tampilkan kode pairing
lib/agen/              inti agen: alat, memori, jadwal, pemakaian, berkas office
lib/hermes.js          klien Hermes (mode cli + http)
lib/kolektif.js        siapa yang "siap" jadi otak (termasuk Hermes)
lib/ai.js              rantai 15 penyedia + pemilihan model gratis
lib/cari-web.js        pencarian + alternatif sumber
lib/avatar-vtuber.js   wajah agen 2D: SVG + PNG + halaman /avatar-2d
lib/avatar-vrm.js      dua model 3D: unduh sekali, simpan, sajikan sendiri
web/avatar-3d.html     halaman /avatar (WebGL, three.js + three-vrm)
web/vendor/vrm.min.js  mesin 3D hasil bundel (dibangun ulang: npm run avatar:bangun)
lib/panel-agent.js     halaman /agent
lib/panel-pairing.js   halaman /pair
lib/sesi-mongo.js      sesi tahan restart
web/server.js          server panel (PORT, PAIR_TOKEN)
tools/                 alat diagnosa & uji (gate, lengkapi-skill, cek-hermes, …)
hermes-pack/           katalog skill resmi, plugin, skrip pasang, alternatif
database/              data runtime (tidak di-commit)
```

---

## 10. Dokumen (9 berkas, sengaja sedikit)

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

## 11. Batasan yang perlu kamu tahu (jujur)

- **Kuota gratis terbatas.** Kalau semua penyedia kena limit, agen menjawab
  jujur bahwa sedang tidak ada otak yang siap — bukan mengarang jawaban.
- **Mode CLI Hermes menyalakan proses per pesan** (±3–6 detik). Untuk beban
  ramai, nyalakan `hermes gateway` dan pakai mode HTTP.
- **`jalankan_kode` itu nyata.** Pemilik memilih "bebas", jadi agen boleh
  menjalankan perintah sistem. Jalankan bot sebagai user biasa, bukan root.
- **Panel butuh `PAIR_TOKEN`.** Tanpa itu kode pairing tidak pernah tampil.

## Bot di grup

Di grup bot **tidak** menjawab semua pesan: hanya kalau dia di-tag
(`@nomor bot`) atau pesannya membalas pesan bot. Di japri seperti biasa.
Ingin bot menyahut semua pesan grup? `AGENT_GRUP_SEMUA=1`.

## Identitas di chat

Bot tidak menyebut mesin di baliknya. Jawaban yang menyebut nama model/penyedia
(`Groq`, `Llama 3.3`, `GPT-4o`, …) disaring menjadi `mesin AI`, kecuali kalau
pengguna memang menanyakan nama itu. Jejak sumber `— groq + gemini` mati secara
bawaan; nyalakan dengan `AGENT_SUMBER=1`.

## Foto & video yang masuk

Video dibaca sebagai beberapa potongan frame (ffmpeg), foto dibaca langsung.
Media lain yang belum didukung dijawab singkat, bukan didiamkan.

Foto (dengan atau tanpa caption) dibaca: gambarnya diunduh lalu dikirim ke
pembaca gambar yang multimodal, maksimal `AGEN_MAKS_GAMBAR_MB` (6 MB). Di grup
tetap berlaku aturan yang sama — foto diproses kalau bot di-tag atau dibalas.
Kalau pembaca gambar sedang tidak tersedia, bot bilang jujur, bukan mengarang.
Cek dengan `npm run cek:visi`.

## Kemampuan, bukan daftar perintah

Tidak perlu titik atau nama perintah. Cukup tulis maksudmu — misalnya kirim
tautan TikTok ("unduh ini"), "cari lagu Sheila On 7", "cuaca di Pekanbaru",
"jadwal sholat hari ini", "ringkas teks ini", "buat PDF dari catatan ini".
Ketik `menu` untuk melihat daftar kemampuan yang **benar-benar ada** (menu
dibangun dari daftar alat agen, bukan dari teks statis).

## Data yang harus tahan deploy

Memori, fakta, jadwal, dan status bot disimpan lewat `lib/durable.js`:
`DATA_DIR` → `/data` (volume hosting) → `database/` (lokal). Di Railway,
pasang **Volume** dengan mount path `/data`, kalau tidak semuanya hilang saat
deploy. Cek di `/health`: `"tahanRestart": true`.

## Avatar live

Buka `https://<domain>/avatar?token=<DASHBOARD_PASS>` — avatar 3D hidup (WebGL).
Pilih karakter dengan `&model=mira`, sembunyikan latar & papan nama untuk OBS
dengan `&latar=0&papan=0`. Versi ringan: `/avatar-2d`. Detail: `AGEN-TOTAL.md`.

## Kartu AIRich

Menu dan jawaban panjang dikirim sebagai kartu gaya asisten AI (judul, bagian,
tabel, kaki) — bukan dinding teks. Matikan dengan `AIRICH=off`, ubah ambang
panjang lewat `AIRICH_BATAS_KARTU` (bawaan 600 karakter).

## Isi kunci & masuk panel tanpa dashboard hosting

Dari WhatsApp (owner, chat pribadi): `kunci gemini <KEY>` untuk pembaca gambar,
`sandi <SANDI-BARU>` untuk login web, `login` untuk tautan masuk sekali pakai.
Detail: `AGEN-TOTAL.md`.

## Penyedia AI gratis

Enam penyedia berlapis untuk membaca gambar & menjawab (semua kunci milik
sendiri, gratis): lihat `docs/PROVIDER-GRATIS.md`. Pasang dari WhatsApp:
`kunci zai <KEY>`, `uji kunci`.

## Membuat gambar & video

`buat_gambar` (teks → gambar, berlapis Gemini/Cloudflare/Pollinations) dan
`buat_video` (menyusun gambar jadi mp4 lewat ffmpeg bawaan). Detail:
`AGEN-TOTAL.md` bagian "Membuat gambar & video".

## Desain

`buat_desain` membuat poster, kutipan, promo, thumbnail, kartu, dan mockup UI
dari teks — tanpa Canva/Figma (API keduanya tidak bisa menyusun desain dari
teks; lihat `docs/DESAIN.md`). Contoh hasil di `contoh-desain/`.

## Anti-slop

Jawaban disaring sebelum dikirim: pembuka/penutup kosong, klise, emoji
bertumpuk dibuang; jawaban rusak (`[object Object]`) diblokir; kunci API yang
bocor disamarkan. Alat `unslop` merapikan teks bebas. Detail: `AGEN-TOTAL.md`.

## Skill Hermes & verifikasi

`skills-manifest.json` (150 skill, dibangkitkan dengan `npm run skill:manifest`)
diperiksa dengan `npm run skill:cek` dan dipasang dengan `npm run skill:pasang`. Klaim palsu ("sudah kukirim" tanpa alat,
angka tanpa sumber) ditandai oleh `lib/agen/verifikasi.js` — lihat
`AGEN-TOTAL.md`.

## Menambah kemampuan (plugin)

Alat baru = satu berkas di `plugins/`, otomatis masuk prompt agen, menu, dan
log audit. Lihat `AGEN-TOTAL.md` § Plugin.
