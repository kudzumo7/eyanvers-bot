# Memakai akun edu (GitHub Student) untuk Hermes + bot ini

Ditulis 10 Des 2026. Fokus: **bukan yang gratis untuk semua orang**, tapi yang
terbuka karena status siswa — plus yang tetap gratis tanpa kartu sebagai cadangan.

Sumber: GitHub Education/Student Pack, dokumentasi tiap penyedia, dan kode Hermes
0.19.0 yang benar-benar terpasang di sandbox ini (nama variabel di bawah saya baca
dari `plugins/model-providers/*` paket `hermes-agent`, bukan tebakan).

> ⚠️ Lisensi Student Pack = **non-komersial, untuk pendidikan**. Bot ini aman selama
> dipakai sendiri/belajar. Kalau nanti dijual atau dipakai bisnis, pindah ke akun
> berbayar — bukan cuma soal etika, akun edu bisa dicabut.

## 1. Langkah pertama: verifikasi (sekali, ±beberapa hari)

1. https://github.com/settings/education/benefits → **Start an application**
2. Bukti: email sekolah (`@smk.belajar.id`, `@*.ac.id`, `@*.edu`) **atau** foto KTS/
   jadwal/rapor/ surat keterangan aktif.
3. Setelah disetujui, klaim per partner di https://education.github.com/pack
   (satu per satu — tidak otomatis semua).
4. Copilot adalah langkah terpisah: Education benefits → *Learn more* →
   aktifkan **Copilot Student**.

## 2. Yang benar-benar berguna untuk proyek ini

| # | Manfaat edu | Dipakai untuk | Cara pakai di sini | Sudah diuji? |
|---|---|---|---|---|
| 1 | **NVIDIA NIM** (gratis tanpa kartu, akun developer + verifikasi telepon) | model utama Hermes | `NVIDIA_API_KEY=…` di `~/.hermes/.env` → `hermes plugins enable nvidia-provider` → `hermes model` pilih NVIDIA | env name dari kode; pemanggilan belum (butuh kunci) |
| 2 | **Gemini API free tier** (tanpa kartu) | model cadangan / vision | `GEMINI_API_KEY=…` → `hermes plugins enable gemini-provider` | idem |
| 3 | **Azure for Students – $100/tahun** (18+, tanpa kartu, bisa diperpanjang) | model bagus saat perlu (GPT/Foundry), bukan harian | `AZURE_FOUNDRY_API_KEY` + `AZURE_FOUNDRY_BASE_URL` → `hermes plugins enable azure-foundry-provider` | idem |
| 4 | **Tavily Student – 4 bulan, 4.000 kredit/bln** | pencarian web untuk fitur cari/berita bot | `TAVILY_API_KEY=…` → `hermes plugins enable web-tavily` | ✅ plugin `web-tavily` ada & id-nya terverifikasi di 82 plugin |
| 5 | **Heroku $13/bln × 24 bulan** (18+, perlu kartu) | host bot 24/7 (Node, `railpack.json` sudah ada) | deploy repo → `Procfile`/railpack, set env `.env` | belum (butuh akun) |
| 6 | **Camber Student – 40 jam CPU + 5 jam GPU/bln** | alternatif host / eksperimen model kecil | deploy container | belum |
| 7 | **Namecheap .me / .TECH / Name.com (.dev/.app) 1 tahun** | domain untuk `PUBLIC_URL` (yang sekarang kosong, bikin `cek-media` gagal) + dashboard | arahkan A/CNAME ke host, isi `PUBLIC_URL=https://…` | — |
| 8 | **MongoDB Atlas $50** | simpan sesi/kredensial bot di luar sandbox | ganti `database/` ke Atlas URI | belum |
| 9 | **1Password 2 tahun** | simpan API key + sesi WA, jangan di `.env` polos | `hermes secrets onepassword` + skill `official/security/1password` (sudah terbukti bisa dipasang) | ✅ skill & perintah `hermes secrets` ada |
| 10 | **Datadog Pro 2 tahun (10 server)** / New Relic | pantau bot kalau sudah jalan 24/7 | agent Datadog di host | belum |
| 11 | **JetBrains semua IDE** + **Copilot Student** | ngoding/refactor bot | IDE langsung; Copilot di editor | — |
| 12 | **Notion Education**, **Figma Education**, **Canva edu** | dokumen pack, aset menu, kartu game | Notion/Figma/Canva konektor sudah aktif di sesi ini | — |
| 13 | **Appwrite 6 bulan**, DataCamp 3 bln, Educative 6 bln | backend kecil / belajar | opsional | — |

Cadangan **gratis untuk siapa saja** (kalau kuota edu habis):

- **OpenRouter `:free`** — 20 rpm, 50/hari (naik jadi 1.000/hari setelah top-up $10
  sekali). `OPENROUTER_API_KEY` → `hermes plugins enable openrouter-provider`.
- **Groq free** — 30 rpm / 1.000 hari. Hermes **tidak** punya plugin Groq, tapi
  Groq kompatibel OpenAI → pakai `custom-provider` dengan base URL
  `https://api.groq.com/openai/v1`.
- **web-ddgs** (DuckDuckGo, tanpa kunci) — sudah saya aktifkan & uji di sandbox.

## 3. Yang sudah mati / jangan dikejar

Banyak panduan 2024–2025 masih mencantumkan ini:

| Sudah tidak ada | Keterangan |
|---|---|
| DigitalOcean $200 | keluar dari Student Pack, berakhir 31 Jul 2026 |
| Copilot **Pro** gratis untuk siswa | diganti **Copilot Student** 13 Mar 2026 (auto model, tanpa agent pihak ketiga) |
| GitHub Models gratis | pensiun 30 Jul 2026 — jangan cari API model gratis di GitHub |
| Canva di Student Pack | keluar Okt 2026 (Canva edu tetap ada lewat jalur Canva for Education) |
| Google Cloud $300 untuk Gemini/Vertex | sejak 16 Nov 2026 kredit trial tidak menutup Gemini platform |
| Google AI Pro gratis siswa | hanya AS; di Indonesia yang muncul Google AI Plus (perlu kartu) |

## 4. Urutan yang saya sarankan (paling cepat terasa)

```bash
# 1. Model utama: NVIDIA NIM (gratis, tanpa kartu)
echo 'NVIDIA_API_KEY=nvapi-...'        >> ~/.hermes/.env
hermes plugins enable nvidia-provider
hermes model                            # pilih NVIDIA → model Nemotron/Llama

# 2. Pencarian: Tavily student (4.000 kredit/bln)
echo 'TAVILY_API_KEY=tvly-...'         >> ~/.hermes/.env
hermes plugins enable web-tavily

# 3. Kalau butuh model kelas atas: Azure $100
echo 'AZURE_FOUNDRY_API_KEY=...'       >> ~/.hermes/.env
echo 'AZURE_FOUNDRY_BASE_URL=https://<resource>.services.ai.azure.com' >> ~/.hermes/.env
hermes plugins enable azure-foundry-provider

# 4. Cek semuanya siap atau belum
node tools/cek-kunci-edu.js
```

Cek kunci kapan saja: `node tools/cek-kunci-edu.js` (lihat tabel siap/belum +
perintah yang tinggal dijalankan). Alat ini hanya membaca env/`.env`, tidak
mengirim apa pun ke internet.

## 5. Catatan biaya & keamanan

- Semua langkah di atas **tidak memakai kartu** kecuali Heroku (kartu wajib, tapi
  hanya ditagih kalau lewat $13/bulan).
- Batas gratis dihitung per akun/proyek dan reset harian — jangan taruh satu kunci
  di banyak bot.
- Free tier Gemini/OpenRouter **boleh memakai data Anda untuk pelatihan model**.
  Jangan kirim isi chat pribadi pengguna bot ke sana; untuk data sensitif pakai
  Azure/NVIDIA atau model lokal (`custom-provider` + Ollama).
- Simpan kunci di 1Password (`hermes secrets onepassword`) atau `.env` dengan
  izin `chmod 600`, **jangan** di repo. Repo ini punya uji yang menolak PAT/kunci
  ikut ter-commit.

## 6. Daftar lengkap kunci yang diperiksa alat

`node tools/cek-kunci-edu.js` memeriksa 15 kunci ini (nama diambil dari kode Hermes,
bukan karangan). Yang bertanda **[edu]** berasal dari program siswa; sisanya gratis
atau opsional berbayar.

| Kunci | Plugin | Untuk apa |
|---|---|---|
| `NVIDIA_API_KEY` **[edu]** | `nvidia-provider` | model utama gratis (NIM) |
| `GEMINI_API_KEY` | `gemini-provider` | model gratis + vision |
| `AZURE_FOUNDRY_API_KEY` + `AZURE_FOUNDRY_BASE_URL` **[edu]** | `azure-foundry-provider` | $100 Azure/tahun |
| `OPENROUTER_API_KEY` | `openrouter-provider` | cadangan `:free` |
| `UPSTAGE_API_KEY` **[edu]** | `upstage-provider` | Solar Pro (program edukasi) |
| `TAVILY_API_KEY` **[edu]** | `web-tavily` | pencarian, 4.000 kredit/bln |
| `XAI_API_KEY` | `xai-provider` | Grok (opsional) |
| `DEEPSEEK_API_KEY` | `deepseek-provider` | DeepSeek (opsional) |
| `ZAI_API_KEY` | `zai-provider` | GLM (opsional) |
| `NOUS_API_KEY` | `nous-provider` | Nous Portal |
| `FIRECRAWL_API_KEY` | `web-firecrawl` | ambil isi halaman |
| `BRAVE_SEARCH_API_KEY` | `web-brave-free` | pencarian Brave |
| `SEARXNG_URL` | `web-searxng` | pencarian self-host |
| `PUBLIC_URL` | – | alamat publik bot (`cek-media`, dashboard) |
| `MONGODB_URI` **[edu]** | – | MongoDB Atlas $50 |

Menambah kunci tidak otomatis memakainya: setelah diisi, jalankan
`hermes plugins enable <plugin>` lalu `hermes model` untuk memilih model default.
