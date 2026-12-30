# Kalau kena limit, diblokir, atau layanan hilang — rencana B

Ditulis 10 Des 2026. Pasangan dari `AKUN-EDU.md` (yang gratis dari akun siswa) dan
`EDU-LANGKAH.md` (cara klaim). Isi di sini: **cadangan berlapis** kalau kuota habis,
layanan tidak bisa diakses dari Indonesia, atau programnya dihentikan.

Prinsipnya tiga: **(1)** jangan bergantung pada satu penyedia, **(2)** siapkan rantai
fallback di Hermes (bukan ganti manual tiap kali 429), **(3)** yang paling tahan
limit adalah yang jalan di mesin sendiri.

---

## A. Model AI — cadangan berlapis

> **Sudah masuk kode (Des 2026):** 15 penyedia di `lib/ai.js` + `lib/kolektif.js`
> (`hermes, gemini, groq, openrouter, nvidia, cerebras, cloudflare, mistral, together,
> deepseek, azure, pollinations, kilo, ollama, arena`). Sumber pencarian di bagian D
> juga sudah: `lib/cari-alternatif.js`. Yang **tidak** bisa: Copilot Student (tanpa API
> publik) dan GitHub Models (sudah dihentikan).

| Lapis | Layanan | Batas nyata (Des 2026) | Kartu? | Akses ID | Plugin Hermes |
|---|---|---|---|---|---|
| 1 | **NVIDIA NIM** | ±40 rpm, tanpa batas bulanan yang dipublikasi | tidak | ya | `nvidia-provider` |
| 2 | **Gemini free tier** | kuota harian per proyek, reset 00:00 Pasifik; data free-tier boleh dipakai Google | tidak | ya | `gemini-provider` |
| 3 | **OpenRouter `:free`** | 20 rpm · 50/hari → **1.000/hari** setelah top-up $10 sekali | tidak | ya | `openrouter-provider` |
| 4 | **Groq free** | 30 rpm · 1.000/hari · 200k token/hari | tidak | ya | `custom-provider` (base `https://api.groq.com/openai/v1`) |
| 5 | **Azure Foundry** ($100 edu) | dibatasi kredit, 12 bulan | tidak | ya | `azure-foundry-provider` |
| 6 | **Copilot Student** | auto-model saja, tanpa agent pihak ketiga | tidak | ya | `copilot-provider` |
| 7 | **Ollama lokal** | **tanpa limit** (butuh RAM/GPU sendiri) | tidak | ya | `custom-provider` |
| 8 | **OpenRouter berbayar / DeepSeek / GLM / Kimi** | bayar per token, murah | ya | ya | `openrouter-provider`, `deepseek-provider`, `zai-provider`, `kimi-coding-provider` |

**Rantai fallback otomatis** (ini yang bikin bot tidak mati saat kena 429):

```bash
hermes fallback add      # pilih provider+model, ulangi 2–3×
hermes fallback list
# contoh urutan yang masuk akal: NVIDIA → Gemini → OpenRouter:free → Ollama
hermes fallback clear
```

Hermes otomatis pindah ke cadangan saat model utama kena *rate limit*, *overload*,
atau *connection error*.

**Kalau Hermes tidak punya plugin untuk sebuah layanan** (Groq, Together, Cerebras,
Cloudflare Workers AI, Mistral): pakai `custom-provider` — semuanya kompatibel
OpenAI, cukup isi base URL + kunci. Tidak perlu menunggu plugin resmi.

**Kalau kuota harian habis dan belum reset:** kecilkan pemakaian — `hermes config`
turunkan `index_desc_limit`, matikan fitur pencarian sementara
(`hermes plugins disable web-tavily`), atau pindah model ke yang lebih kecil.

---

## B. Hosting bot 24/7 — cadangan saat kredit Heroku habis

| Opsi | Gratisnya | Selalu hidup? | Kartu? | Catatan penting |
|---|---|---|---|---|
| **Heroku** (kredit edu $13/bln × 24) | 1 dyno `mini` | ya | ya | sesi WA hilang tiap restart |
| **Oracle Cloud Always Free** | 2 VM AMD micro (1 GB) + Arm A1 **2 OCPU/12 GB**, 200 GB disk, 10 TB egress | **ya** | ya (verifikasi) | paling murah untuk jangka panjang; VM bisa **diklaim Oracle** kalau idle 7 hari (<20% CPU) |
| **Railway** | trial $5 (30 hari), lalu kredit kecil/bulan | tidak (tidur 5–10 menit) | tidak | punya **volume** → sesi WA awet (mount `/data`) |
| **Render Free** | 750 jam-instance/bulan | tidak (tidur 15 menit) | tidak | Postgres gratis **kedaluwarsa 30 hari**; disk tidak permanen |
| **Fly.io** | $5 pemakaian/bulan (kartu), $1 tanpa kartu selama 7 hari | mesin bisa dibuat selalu hidup (~$2,19/bln) | ya | 3 mesin |
| **Koyeb** | ❌ **bukan lagi gratis** untuk akun baru (sejak Feb 2026, Pro $29) | – | ya | jangan ikuti panduan lama |
| **Cloudflare Workers** | 100.000 request/hari | – | tidak | **tidak bisa** untuk bot WhatsApp (bukan proses panjang/WebSocket) |
| **GitHub Codespaces** (Pro siswa, 180 jam/bln) | 180 jam inti/bulan | tidak | tidak | bagus untuk **pairing/uji**, bukan 24/7 |
| **Camber Student** (edu) | 40 jam CPU + 5 jam GPU/bln | sebagian | tidak | angka jam cepat habis |
| **HP Android + Termux** | gratis total (listrik saja) | ya, selama HP hidup | tidak | `pkg install nodejs`, jalankan `node index.js`; paling praktis untuk pelajar |

Catatan jujur: **tidak ada** container gratis yang benar-benar 24/7 tanpa risiko
tidur, kecuali VM (Oracle) atau perangkat sendiri (Termux). Bot WhatsApp butuh
koneksi WebSocket terus-menerus — platform serverless seperti Workers/Vercel
**tidak cocok**.

---

## C. `PUBLIC_URL` & dashboard — tanpa membeli domain

Kalau domain edu belum jadi / tidak bisa dibeli:

| Cara | Gratis | Hasil | Catatan |
|---|---|---|---|
| **Cloudflare Tunnel** (quick) | ya | `https://<acak>.trycloudflare.com` | jalankan `cloudflared tunnel --url http://localhost:8080` di mesin bot; URL berubah tiap start |
| **Cloudflare Tunnel** (nama tetap) | ya (akun CF + domain apa pun) | `https://bot.namaanda.me` | perlu domain; stabil |
| **DuckDNS** | ya | `namaanda.duckdns.org` | perbarui IP lewat cron/curl |
| **is-a.dev** | ya | `namaanda.is-a.dev` | lewat Pull Request ke repo mereka; cocok dipasangkan dengan Pages |
| **ngrok free** | ya | URL acak + batas sesi | bagus untuk demo, bukan produksi |
| **localhost.run / bore.pub** | ya | URL acak | alternatif cepat tanpa akun |

Untuk `cek-media` di repo ini, cukup isi `PUBLIC_URL` dengan salah satu URL di atas.

---

## D. Pencarian web — kalau Tavily limit habis

| Lapis | Layanan | Batas | Plugin |
|---|---|---|---|
| 1 | **Tavily Student** | 4.000 kredit/bln (4 bulan) | `web-tavily` |
| 2 | **Brave Search free** | ±2.000 query/bln | `web-brave-free` |
| 3 | **DuckDuckGo** | tanpa kunci (hasil lebih kasar) | `web-ddgs` ✅ sudah aktif di uji |
| 4 | **SearXNG self-host** | tanpa batas | `web-searxng` |
| 5 | **Jina Reader / r.jina.ai** | gratis untuk ambil isi halaman | lewat tool web |
| 6 | **Firecrawl** | kredit terbatas | `web-firecrawl` |

---

## E. Database & rahasia

| Kebutuhan | Utama (edu) | Cadangan gratis |
|---|---|---|
| Database | MongoDB Atlas $50 | **Neon** (100 proyek, 1 GB, tanpa kartu), Supabase, Turso, Upstash Redis; atau SQLite lokal |
| Simpan API key | 1Password 2 tahun | **Bitwarden** — Hermes mendukung: `hermes secrets bitwarden`; atau `.env` `chmod 600` |
| Monitor | Datadog Pro 2 thn / New Relic | Uptime Kuma self-host, Healthchecks.io free |

Catatan: penyimpanan sesi WA ke database **belum ada di kode bot ini** — kalau
MongoDB/Neon dipakai, kode penyimpanannya harus dibuat dulu (`config.js` baru
mendukung folder `/data` atau `SESSION_DIR`).

---

## F. Kalau verifikasi edu lama atau ditolak

1. Semua di kolom "tanpa kartu" pada tabel A **tidak butuh status siswa** — bot
   tetap bisa jalan hari ini.
2. Hosting: Oracle Always Free (butuh kartu verifikasi) atau **Termux di HP**.
3. Domain: Cloudflare Tunnel / DuckDNS (gratis, tanpa verifikasi apa pun).
4. Setelah verifikasi turun, baru pindahkan hal-hal yang butuh kredit (Azure,
   Heroku, Tavily) — jangan menunggu untuk mulai.

---

## G. Tanda-tanda sebuah layanan akan "hilang" (belajar dari 2026)

Tahun ini saja: kredit **DigitalOcean $200** dihapus, **GitHub Models** pensiun
(30 Jul), **Copilot Pro gratis untuk siswa** diganti Copilot Student (13 Mar),
**Canva** keluar dari Student Pack, dan **Koyeb** menutup free tier untuk akun baru.
Pola yang perlu diwaspadai:

- Panduan lama masih beredar → **selalu cek halaman resmi** sebelum mengandalkan.
- Program "gratis selamanya" jarang; yang bertahan biasanya **kredit berbatas waktu**.
- Jangan simpan satu-satunya kunci/sesi di satu layanan.
- Simpan catatan tanggal klaim + tanggal berakhir (kalender 1 bulan sebelum habis).

---

## H. Ringkasan: pakai apa kalau X mati

| Kalau ini mati/limit | Pindah ke |
|---|---|
| NVIDIA NIM | Gemini free tier → OpenRouter `:free` → Ollama lokal |
| Gemini | NVIDIA → OpenRouter → Groq (`custom-provider`) |
| Tavily | Brave → web-ddgs → SearXNG |
| Heroku (kredit habis) | Oracle Always Free VM → Railway (volume) → Termux |
| Domain edu belum jadi | Cloudflare Tunnel / DuckDNS |
| 1Password | `hermes secrets bitwarden` / `.env` chmod 600 |
| MongoDB Atlas | Neon / Supabase / SQLite |

Cek cepat:

```bash
npm run cek:edu            # kunci mana yang sudah siap
hermes fallback list       # rantai cadangan model
npm run cek:deploy         # berkas deploy siap
```
