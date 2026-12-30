# Mode Agent — bot berubah dari "harus pakai prefix" jadi bisa diajak ngobrol

Keputusan yang dipakai (pilihan Anda): **agent penuh di japri**, **grup tetap prefix**
supaya bot tidak menjawab obrolan member, **banyak model menjawab lalu digabung**,
dan **tampilan menu ikut diubah**.

## Apa yang berubah

| Dulu | Sekarang |
|---|---|
| Hanya bereaksi pada `.perintah` | Di japri, kalimat biasa dijawab AI |
| Satu model | Beberapa model menjawab **paralel**, lalu jawaban digabung |
| `menu` tidak dianggap apa-apa | `menu` (tanpa titik) tetap menjalankan perintah |
| — | AI boleh **memilih sendiri** perintah yang perlu dijalankan |

Prefix lama **tidak dihapus**: `.menu`, `!ping`, `/stiker` tetap jalan. Jadi tidak ada
fitur lama yang hilang.

## Cara kerjanya (berkas demi berkas)

1. **`lib/agent.js`** — memutuskan apa yang dilakukan atas satu pesan:
   - kata pertama = nama perintah yang terdaftar? → jalankan perintah itu (tanpa AI)
   - selain itu → tanya AI kolektif
   - kalau jawaban AI memuat baris `JALANKAN: <perintah>`, perintah itu yang dijalankan
     dan baris tersebut **dibuang** dari jawaban yang dikirim ke pengguna
2. **`lib/kolektif.js`** — orkestrasi banyak model:
   - `daftarTersedia()` hanya memakai penyedia yang kuncinya ada (gratis diutamakan)
   - `tanyaParalel()` mengirim bersamaan dengan batas waktu per model
   - `gabungkan()` memakai **juri** (model lain) untuk menyatukan jawaban; kalau juri
     gagal, dipakai heuristik (kecocokan kata + panjang wajar)
3. **`index.js`** — satu blok sebelum dispatch: aktif untuk japri (atau grup kalau
   `AGENT_GRUP=1`), **tidak** berjalan kalau pesan sudah dikenali sebagai perintah,
   dan tidak pernah mengganggu jalur prefix yang lama.

## Pengaturan

| Variabel | Arti | Default |
|---|---|---|
| `AGENT_MODE` | `1` aktif, `0` kembali 100% prefix | `1` |
| `AGENT_GRUP` | `1` aktifkan juga di grup | `0` |
| `AGENT_BATAS_MS` | batas waktu tiap model | `25000` |
| `AGENT_SUMBER` | `0` sembunyikan keterangan model di akhir jawaban | `1` |

## Berapa model yang benar-benar bekerja sama

Ada **15 penyedia** yang dikenal kode — semua isi `ALTERNATIF.md` yang API-nya nyata:

| Penyedia | Syarat | Catatan |
|---|---|---|
| `hermes` | `HERMES_URL` | prioritas utama kalau dipasang |
| `gemini` | `GEMINI_API_KEY` | gratis |
| `groq` | `GROQ_API_KEY` | gratis, ~30 permintaan/menit |
| `openrouter` | `OPENROUTER_API_KEY` | model `:free` |
| `nvidia` | `NVIDIA_API_KEY` | **baru** — NVIDIA NIM gratis (build.nvidia.com) |
| `mistral` | `MISTRAL_API_KEY` | gratis |
| `pollinations` | — | tanpa kunci |
| `kilo` | — | tanpa kunci |
| `ollama` | `OLLAMA_URL` | **baru** — model lokal, tanpa kuota |
| `cerebras` | `CEREBRAS_API_KEY` | **baru** — gratis, cepat |
| `together` | `TOGETHER_API_KEY` | **baru** — ada model gratis |
| `deepseek` | `DEEPSEEK_API_KEY` | **baru** — murah/berbayar |
| `azure` | `AZURE_OPENAI_KEY` + `AZURE_OPENAI_ENDPOINT` + `AZURE_OPENAI_DEPLOYMENT` | **baru** — Azure Foundry (kredit edu $100) |
| `cloudflare` | `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` | **baru** — Workers AI |
| `arena` | — | tanpa kunci |

**Tapi satu pertanyaan tidak dikirim ke semua 15**, hanya ke **4 model teratas yang
siap** (default). Alasannya nyata: tiap model tambahan memakai kuota, dan kuota gratis
punya batas (Groq 8.000 token/menit). Mengirim ke 10 sekaligus = cepat kena `429` dan
jawaban malah kosong.

Kalau Anda ingin lebih banyak, atur:

```env
AGENT_MAKS_MODEL=6      # 1–15
```

Panel `/agent` menampilkan `Model per permintaan: 4 dari 7 siap · 10 terdaftar`
supaya kelihatan berapa yang benar-benar dipakai.

**Yang TIDAK bisa dimasukkan, dan alasannya (jujur):**

| Alternatif | Kenapa tidak ada di kode |
|---|---|
| **Copilot Student** | tidak punya API chat publik — hanya dipakai di dalam aplikasi editor; memanggilnya di luar itu melanggar aturan |
| **GitHub Models** | sudah dihentikan (30 Jul 2026) |
| **OpenRouter berbayar / GLM / Kimi** | tetap bisa — lewat `OPENROUTER_API_KEY`, tidak perlu kode sendiri |

### Pencarian web: sumber cadangan juga sudah masuk kode

`lib/cari-alternatif.js` (baru) mengimplementasikan sumber dari `ALTERNATIF.md`
bagian D dan **otomatis dipakai** kalau kuncinya diisi — hasilnya digabung dengan
sumber lama (Google News / Bing / Brave / Wikipedia):

| Sumber | Variabel | Catatan |
|---|---|---|
| Tavily | `TAVILY_API_KEY` | 4.000 kredit/bln (Student Pack) |
| Brave Search resmi | `BRAVE_API_KEY` | ±2.000 query/bln |
| SearXNG | `SEARXNG_URL` | self-host, tanpa batas |
| Firecrawl | `FIRECRAWL_API_KEY` | kredit terbatas |
| Jina Reader | — (tanpa kunci) | `jinaBaca(url)` untuk mengambil **isi** halaman |

Uji: `npm run uji:cari-alternatif` → **10 lulus · 0 gagal** (bentuk permintaan tiap
sumber, header, badan; satu sumber gagal tidak menggagalkan yang lain).

Kalau tidak ada satu pun kunci, bot **tidak diam**: ia menjawab dengan arahan `menu`.

## Panel web `/agent` (opsi 3C)

Dibuka di halaman yang sama dengan dashboard/panel pairing:

```
http://server-anda:PORT/agent          # VPS/Termux
https://nama-app.up.railway.app/agent  # Railway
```

Isinya:

| Bagian | Kegunaan |
|---|---|
| **Keadaan agent** | mode aktif/mati, grup ikut atau tidak, batas waktu, jumlah memori |
| **Model yang bekerja sama** | tiap penyedia: kunci ada/tidak, hasil terakhir (berhasil/gagal + ms + cuplikan), tombol **Uji** |
| **Memori percakapan** | lihat isi memori per nomor, hapus satu chat, atau kosongkan semua |

Tombol **Uji** mengirim satu permintaan **sungguhan** ke penyedia itu (memakai kuota
gratis Anda) dan menampilkan durasi + jawabannya — jadi Anda bisa tahu model mana yang
benar-benar hidup, tanpa membaca log.

API-nya (bisa dipakai `curl`):

```bash
curl -s -H "x-status-token: $STATUS_TOKEN" https://…/api/agent/status
curl -s -X POST -H "content-type: application/json" -H "x-status-token: $STATUS_TOKEN" \
     -d '{"penyedia":"gemini"}' https://…/api/agent/uji
curl -s -H "x-status-token: $STATUS_TOKEN" 'https://…/api/agent/memori?chat=6281234@s.whatsapp.net'
```

Pengaman: kalau `STATUS_TOKEN` diisi, semua API wajib token (tanpa token → `401`, dan
penyedia **tidak** dipanggil). Di dashboard, halaman ini juga berada di balik
`DASHBOARD_USER/PASS`.

## Memori percakapan

Agent mengingat beberapa giliran terakhir per chat (default **6**), disimpan di
`database/ingatan.json` supaya tahan restart. Bisa dimatikan (`AGENT_INGATAN=0`) atau
diatur jumlahnya (`AGENT_INGATAN_MAKS`), dan bisa dibersihkan dari panel.

Yang perlu Anda tahu: memori ini **bukan** database pengetahuan — hanya 6 percakapan
terakhir, dan tidak pernah dipakai untuk orang lain (dipisah per chat).

## Batas jujur

- "Digabung" di sini **bukan** konsensus cerdas tingkat riset: juri memilih/menyatukan
  secara praktis. Kalau semua model salah, jawabannya tetap salah.
- Jawaban AI bisa keliru. Untuk hal penting (nomor, jadwal, kesehatan) tetap cek sendiri.
- Di grup, jawaban otomatis **bisa** dianggap spam — karena itu default-nya mati.
- Biaya: semua penyedia yang dipakai punya kuota gratis, tapi kuota itu **ada batasnya**
  (misal Groq 30 permintaan/menit). Kalau limit, penyedia itu otomatis dilewati
  karena kegagalannya dicatat, bukan membuat bot menunggu.

## Bukti uji

`npm run uji:agent` → **15 pemeriksaan**, tanpa internet & tanpa kunci API:

- `menu`, `stiker 2`, `PING` dikenali sebagai perintah; AI **tidak** dipanggil
- `halo apa kabar` → dijawab AI, dan keterangan model muncul di jawaban
- AI menulis `JALANKAN: menu game` → perintah `menu` dijalankan, argumen `game`,
  baris `JALANKAN` **tidak** terkirim
- AI menyebut perintah karangan → diabaikan, tidak crash
- semua model gagal → balasan jelas berisi arahan `menu` (bukan diabaikan)
- kolektif: 4 penyedia dipanggil paralel, yang lambat dipotong pada batas waktu,
  yang error dicatat; juri dipakai bila ada; juri gagal → heuristik tetap menjawab
- hanya penyedia yang kuncinya ada yang dipakai; urutan prioritas
  `hermes → gemini → groq → openrouter → mistral → ...`
