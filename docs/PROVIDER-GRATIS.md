# Penyedia AI gratis — dan kenapa bukan kunci dari GitHub

> Diperiksa dari server ini **31 Desember 2026**. Kuota gratis sering berubah;
> yang tertulis di sini adalah keadaan saat diperiksa, bukan janji.

## Dulu: kenapa kunci "bocoran GitHub" bukan jalan keluar

Pertanyaan "cari API key model AI di GitHub" sering muncul karena kuota gratis
terasa sempit. Tapi memakai kunci orang lain:

| Akibat | Kenapa |
|---|---|
| Dicabut kapan saja | Pemilik kunci atau penyedia bisa menonaktifkannya dalam hitungan menit |
| Bot mati total | Kunci bocor hampir selalu sudah dihabiskan bot lain → `429` terus |
| Jejak hukum | Memakai kredensial tanpa izin melanggar ketentuan layanan penyedia |
| **Isi chat ikut terbaca** | Kunci yang sengaja "ditanam" di repo publik dipakai untuk merekam siapa yang memakainya. Semua foto, dokumen, dan percakapan orang yang memakai bot ikut terkirim ke pihak itu |
| Kunci kamu bisa kena | Sering repo yang sama juga memanen kunci dari siapa pun yang menyentuhnya |

Jalur yang benar tetap: **daftar resmi → kunci sendiri → gratis**, dan itu cuma
butuh satu menit per penyedia. Di bawah ini yang bisa langsung dipakai bot.

## Yang bisa membaca GAMBAR 👁 (ini yang dibutuhkan foto/video)

| Penyedia | Kuota gratis | Cara ambil kunci | Env |
|---|---|---|---|
| **Google Gemini** | Kuota harian per proyek; `flash-lite` paling stabil | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| **Z.ai (GLM)** | GLM-4.6V-Flash dihargai $0 | https://z.ai/manage-apikey/apikey-list | `ZAI_API_KEY` |
| **NVIDIA NIM** | Gratis untuk prototipe (akun Developer Program) | https://build.nvidia.com | `NVIDIA_API_KEY` |
| **OpenRouter** | Model `:free` — 20/menit, 50/hari | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |
| **Requesty** | Model $0 — 200/hari, 20/menit | https://app.requesty.ai/api-keys | `REQUESTY_API_KEY` |
| **Cloudflare Workers AI** | 10.000 Neuron/hari | https://dash.cloudflare.com/profile/api-tokens (+ `CLOUDFLARE_ACCOUNT_ID`) | `CLOUDFLARE_API_TOKEN` |
| **Mistral** | Mode gratis berjatah kredit bulanan | https://console.mistral.ai/api-keys | `MISTRAL_API_KEY` |
| **Ollama** | Gratis total, jalan di komputer sendiri | https://ollama.com/download | `OLLAMA_URL` |

Bot mencoba berlapis: **Gemini → OpenRouter → NVIDIA → Z.ai → Requesty →
Cloudflare**. Yang tidak punya kunci hanya menyumbang satu baris alasan, tidak
memperlambat. Jadi kalau Gemini kena `429`, foto tetap dibaca penyedia lain.

## Yang teks saja (tetap berguna: cepat & ringan)

| Penyedia | Kuota gratis | Env |
|---|---|---|
| **Groq** | 10/menit, 100/hari, 200.000 token/hari | `GROQ_API_KEY` |
| **Cloudflare Workers AI** | 10.000 Neuron/hari | `CLOUDFLARE_API_TOKEN` |

## Jebakan yang harus dibaca sebelum pasang

1. **Kuota Gemini dihitung per PROYEK, bukan per kunci.** Menambah kunci kedua di
   proyek yang sama tidak menambah kuota sama sekali.
2. **NVIDIA NIM:** ketentuannya untuk prototipe, **bukan produksi**, dan NVIDIA
   boleh memakai isi permintaan untuk memperbaiki produknya. Jangan kirim data
   pribadi orang lain ke sana.
3. **Model bisa mati tanpa pemberitahuan.** Diperiksa hari ini:
   `meta/llama-3.2-11b-vision-instruct` milik NVIDIA membalas `410 end of life`.
   Karena itu `tools/uji-penyedia.js` memeriksa ulang katalog model, bukan cuma
   percaya nama yang tertulis di kode.
4. **OpenRouter 50 permintaan/hari** naik jadi 1.000/hari setelah pernah membeli
   kredit $10 sekali. Permintaan gagal tetap dihitung.
5. **Model gratis sering "belajar" dari isi permintaan** (kecuali Gemini di
   EEA/UK/CH). Untuk bot pribadi yang membaca chat keluarga, ini penting.

## Cara memasang di bot ini

Dari WhatsApp (hanya owner, hanya chat pribadi):

```
kunci zai <KEY>          → simpan kunci, langsung berlaku tanpa deploy ulang
kunci nvidia <KEY>
kunci cf-akun <ACCOUNT_ID>
uji kunci                → panggil semua penyedia, laporkan hasil apa adanya
kunci                    → daftar: mana yang terisi, dari mana, tersamar
```

Kunci disimpan di folder tahan-restart dengan izin `600` dan **tidak pernah**
ditampilkan utuh — di WhatsApp selalu `AQ.Ab8…377 karakter`.

## Sumber

- Daftar kuota gratis yang diverifikasi Desember 2026: https://freellmapihub.com/
- Perbandingan tanpa kartu kredit: https://klymentiev.com/blog/free-llm-api
- Batas Groq/OpenRouter/Cloudflare: https://flatkey.ai/blog/free-llm-apis-2026
- Katalog model NVIDIA (diperiksa langsung): `GET https://integrate.api.nvidia.com/v1/models`
