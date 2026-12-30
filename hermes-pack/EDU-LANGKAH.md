# Langkah klaim akun edu — urut, dari nol sampai bot jalan

Pasangan dari `AKUN-EDU.md` (alasannya) dan `HEROKU.md` (deploy). Di sini hanya
**langkahnya**, urut, dengan cara memastikan tiap langkah berhasil.

Estimasi total: **±2 jam kerja** + waktu tunggu verifikasi GitHub (1–7 hari).

---

## Langkah 0 — siapkan bukti (10 menit)

Siapkan salah satu: foto KTS dengan tanggal berlaku, jadwal pelajaran, rapor
semester terakhir, atau surat keterangan aktif dari sekolah. Email sekolah
(`@smk.belajar.id`, `@*.ac.id`, `@*.edu`) paling cepat diterima.

**Jebakan:** kalau pendaftar sebelumnya dari sekolah Anda diverifikasi pakai email
sekolah, GitHub akan **mewajibkan** email sekolah untuk Anda juga.

---

## Langkah 1 — verifikasi GitHub Education (5 menit + tunggu)

1. Buka https://github.com/settings/education/benefits
2. **Start an application** → pilih *Student* → isi sekolah, unggah bukti
3. Tunggu email persetujuan (biasanya beberapa hari; awal semester lebih lama)

**Bukti berhasil:**
```bash
# setelah disetujui, akun Anda jadi Pro
gh api user | grep -i plan     # atau lihat badge "Pro" di halaman profil
```

---

## Langkah 2 — aktifkan Copilot Student (2 menit)

1. Kembali ke https://github.com/settings/education/benefits
2. Pada *free developer resources*, klik **Learn more** → ikuti langkah aktivasi
3. Pasang ekstensi Copilot di editor, login

**Yang Anda dapat:** completion tanpa batas + jatah AI Credits; **model dipilih
otomatis** dan tanpa agent pihak ketiga. Ini bukan Copilot Pro — kalau editor
menawarkan pembelian, **jangan** lanjut.

**Jebakan:** aktivasi Copilot terpisah dari verifikasi, bisa beda beberapa hari.

---

## Langkah 3 — NVIDIA NIM: model utama Hermes (15 menit)

1. Daftar https://build.nvidia.com (gratis, verifikasi nomor telepon)
2. Pilih satu model (mis. Nemotron / Llama 3.1 70B) → **Get API Key** → salin `nvapi-...`
3. Di mesin yang ada Hermes:
```bash
echo 'NVIDIA_API_KEY=nvapi-...' >> ~/.hermes/.env
hermes plugins enable nvidia-provider
hermes model          # pilih NVIDIA → pilih model
```

**Bukti berhasil:** `hermes status` menampilkan provider NVIDIA, dan chat pertama
dibalas tanpa error 401.

**Kalau ditolak/kuota habis:** cadangan gratis tanpa kartu — Gemini free tier
(`GEMINI_API_KEY` → `hermes plugins enable gemini-provider`) atau Groq lewat
`custom-provider` dengan base URL `https://api.groq.com/openai/v1`.

---

## Langkah 4 — Tavily Student: pencarian web (10 menit)

1. Buka halaman Tavily for students (klaim dari https://education.github.com/pack
   atau langsung dari Tavily), daftar dengan email sekolah
2. Salin API key `tvly-...`
```bash
echo 'TAVILY_API_KEY=tvly-...' >> ~/.hermes/.env
hermes plugins enable web-tavily
```

**Bukti berhasil:** `hermes plugins list` → `web-tavily` berstatus enabled; fitur
cari/berita bot memakai hasil pencarian, bukan pesan "butuh jaringan".

**Kalau tidak dapat:** `hermes plugins enable web-ddgs` (DuckDuckGo, tanpa kunci).

---

## Langkah 5 — Azure for Students $100 (30 menit, usia 18+)

1. https://azure.microsoft.com/free/students → **Activate** (tanpa kartu)
2. Di portal, buat resource **Azure AI Foundry** / model deployment
3. Ambil **endpoint** dan **key**
```bash
echo 'AZURE_FOUNDRY_API_KEY=...' >> ~/.hermes/.env
echo 'AZURE_FOUNDRY_BASE_URL=https://<resource>.services.ai.azure.com' >> ~/.hermes/.env
hermes plugins enable azure-foundry-provider
```

**Bukti berhasil:** `hermes model` menampilkan provider Azure; satu request uji
dibalas. **Jebakan:** kredit $100 berlaku 12 bulan dan **bisa diperpanjang** selama
masih mahasiswa — jangan biarkan hangus.

---

## Langkah 6 — Heroku: bot jalan 24/7 (20 menit)

Ikuti `HEROKU.md` langkah 1–7. Ringkasnya:

```bash
heroku create eyanvers-bot-kudzu
heroku buildpacks:add --index 1 heroku/nodejs
heroku buildpacks:add --index 2 https://github.com/heroku/heroku-buildpack-apt
heroku config:set OWNER_NUMBER=62xxx PAIRING_NUMBER=62xxx SESSION_DIR=/tmp/sesi
heroku ps:scale worker=1:mini web=0
git push heroku main
heroku logs --tail
```

**Bukti berhasil:** log menampilkan kode pairing, bot online di WhatsApp.

**Yang harus diterima:** sesi hilang saat dyno restart (Heroku restart ≥1×/hari).
Kalau butuh sesi awet → Railway dengan volume `/data`, atau VPS kecil dari kredit Azure.

---

## Langkah 7 — domain 1 tahun (20 menit + propagasi DNS)

1. Dari https://education.github.com/pack, klaim **Namecheap .me** (atau .TECH / Name.com)
2. Di DNS, arahkan ke host bot Anda (A/CNAME sesuai host)
3. Isi di bot:
```bash
heroku config:set PUBLIC_URL=https://namaanda.me
```
**Bukti berhasil:** `npm run cek-media` tidak lagi gagal karena `PUBLIC_URL` kosong.

**Jebakan:** gratis hanya **1 tahun pertama**, setelah itu diperpanjang berbayar
(Namecheap .me ±$4,88/tahun). Set pengingat di kalender.

---

## Langkah 8 — 1Password 2 tahun: simpan kunci dengan benar (15 menit)

1. Klaim dari Student Pack → buat vault `hermes`
2. Simpan: `NVIDIA_API_KEY`, `TAVILY_API_KEY`, `AZURE_FOUNDRY_API_KEY`, sesi WA
3. Hubungkan ke Hermes:
```bash
hermes secrets onepassword      # tarik kunci dari 1Password saat start
```
Skill pendamping (sudah terbukti bisa dipasang):
```bash
hermes skills install official/security/1password --yes
```

**Bukti berhasil:** `~/.hermes/.env` tidak lagi berisi kunci rahasia, tapi
`hermes status` tetap melihat provider aktif.

---

## Langkah 9 — MongoDB Atlas $50 (opsional, 20 menit)

Hanya kalau ingin sesi/kredensial bot tidak hilang saat host restart.
Klaim dari Student Pack → buat cluster M0 → ambil connection string:
```bash
heroku config:set MONGODB_URI='mongodb+srv://...'
```
Catatan jujur: **bot ini belum punya kode penyimpanan sesi ke MongoDB** —
`config.js` baru mendukung folder (`/data` atau `SESSION_DIR`). Jadi langkah ini
baru berguna kalau kode penyimpanannya dibuat dulu.

---

## Langkah 10 — periksa semuanya

```bash
npm run cek:edu        # 15 kunci: mana yang sudah ada + plugin apa yang tinggal diaktifkan
npm run cek:deploy     # berkas deploy (Procfile, Aptfile, app.json) siap
npm run uji:semua      # 25 skrip uji proyek
```

Target akhir: `cek:edu` menampilkan **siap 5+** (NVIDIA, Tavily, Azure, PUBLIC_URL,
MONGODB_URI opsional) dan `uji:semua` **LULUS 25 · GAGAL 0**.

---

## Kalau kena limit atau layanan tidak bisa diakses

Rencana B lengkap ada di **`ALTERNATIF.md`** (cadangan model, hosting, domain,
pencarian, database + `hermes fallback`). Ringkasnya: NVIDIA → Gemini →
OpenRouter `:free` → Ollama lokal; Heroku → Oracle Always Free → Railway → Termux.

## Kalau verifikasi GitHub lama / ditolak

1. Pakai email sekolah (bukan email pribadi) — paling sering jadi penyebab.
2. Lampirkan **dua** bukti berbeda (KTS + jadwal).
3. Ajukan ulang setelah 24 jam; jangan pakai VPN saat mengajukan.
4. Selama menunggu, semua yang gratis tetap bisa dipakai: Gemini free tier,
   OpenRouter `:free`, NVIDIA NIM (tidak butuh status siswa), `web-ddgs`.
