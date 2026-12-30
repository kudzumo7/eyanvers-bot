# Plugin & memori gratis untuk Hermes

Ditulis ulang **10 Des 2026** setelah Hermes Agent 0.19.0 benar-benar dipasang dan
diperiksa. Angka di bawah bukan dari dokumentasi, tapi dari
`hermes plugins list --json` dan `hermes memory status` pada instalasi nyata.

## Yang penting dulu: plugin tidak perlu dipasang

**82 plugin sudah ikut di setiap instalasi Hermes** (`Source: bundled`).
Status awalnya semua **not enabled** — jadi tidak ada yang perlu
`hermes plugins install`. Cukup aktifkan:

```bash
hermes plugins list                    # lihat 82 plugin + statusnya
hermes plugins enable whatsapp-platform
hermes plugins disable <nama>          # matikan tanpa menghapus
bash hermes-pack/pasang-plugin.sh      # aktifkan sekaligus yang aman tanpa kunci
```

Katalog lengkapnya (nama, kelompok, butuh kunci atau tidak): **`KATALOG-PLUGIN.md`**.

## Ringkasan 82 plugin

| Kelompok | Jumlah | Contoh |
|---|---|---|
| `provider` (model AI) | 30 | `deepseek-provider`, `openrouter-provider`, `ollama-cloud-provider`, `nous-provider`, `nvidia-provider` |
| `platform` (kanal chat) | 17 | `whatsapp-platform`, `telegram-platform`, `discord-platform`, `slack-platform`, `email-platform`, `sms-platform`, `irc-platform`, `matrix-platform` |
| `browser` | 3 | `browser-browser-use`, `browser-browserbase`, `browser-firecrawl` |
| `web` (pencarian) | 8 | `web-ddgs` (gratis), `web-brave-free`, `web-searxng`, `web-tavily` |
| `dashboard` | 4 | `basic`, `drain`, `nous`, `self-hosted` |
| `lainnya` | 20 | `disk-cleanup`, `security-guidance`, `chronos`, `spotify`, `langfuse` |

**59 dari 82** bisa dipakai tanpa kunci API. Sisanya butuh kunci/akun — keterangannya
menyebut nama variabelnya (`FIRECRAWL_API_KEY`, `TAVILY_API_KEY`, `XAI_API_KEY`, …),
dan katalog menandainya ⚠️.

### Empat yang saya aktifkan di uji (aman, tanpa kunci)

```bash
hermes plugins enable web-ddgs            # pencarian web gratis (DuckDuckGo)
hermes plugins enable disk-cleanup        # bersihkan disk
hermes plugins enable security-guidance   # pengingat sebelum aksi berbahaya
hermes plugins enable whatsapp-platform   # jalur WhatsApp resmi Hermes
```

Hasil uji: keempatnya `✓ enabled` dan langsung muncul di `hermes plugins list`
(berlaku pada sesi berikutnya). Bot ini tetap memakai Baileys untuk WhatsApp —
plugin `whatsapp-platform` hanya opsi kalau nanti mau jalur resmi Hermes.

## Plugin dari luar (GitHub)

Kalau butuh yang tidak ada di 82 itu, Hermes bisa memasang dari repo Git:

```bash
hermes plugins install anpicasso/hermes-plugin-chrome-profiles   # contoh dari --help
hermes plugins install <owner>/<repo> --enable                   # langsung aktif
hermes plugins update <nama>                                     # tarik perubahan
hermes plugins remove <nama>
```

⚠️ Plugin berjalan dengan hak akses Hermes, **termasuk tool terminal**. Baca
`plugin.yaml` sebelum memasang (tool, hook, capability, env yang diminta).
Plugin bundled sudah ditinjau; plugin GitHub belum tentu.

## Memori (pilih paling banyak satu tambahan)

Dari `hermes memory status`, provider yang tersedia: **honcho, openviking, mem0,
hindsight, holographic, retaindb, byterover**. Memori bawaan
(`~/.hermes/MEMORY.md` + `USER.md`) **selalu aktif** dan menurut saya sudah cukup.

```bash
hermes memory setup     # pilih provider (interaktif)
hermes memory status    # cek keadaan
hermes memory off       # kembali ke bawaan saja
hermes memory reset     # hapus MEMORY.md/USER.md
```

Yang gratis penuh (self-host, tanpa kunci): `openviking`, `holographic`.
Yang "gratis kalau self-host": `mem0`, `honcho`, `hindsight`, `retaindb`, `byterover`.

Penanda di `hermes memory status` adalah `(API key / local)` atau `(local)` —
yang `(local)` tidak butuh kunci.

## Skill gratis (bukan plugin)

Skill hanya markdown, tidak menjalankan apa pun sampai dipakai:

```bash
hermes skills browse                      # semua sumber
hermes skills search <topik>
hermes skills inspect official/<kategori>/[<sub>/]<nama>
hermes skills install official/<kategori>/[<sub>/]<nama> --yes
```

**Yang resmi sudah lengkap 142 opsional + 43 bundled** — daftarnya di
`KATALOG-RESMI.md`, dan semuanya sudah diuji dikenali Hermes
(`npm run cek:id-skill` → 142/142). Jadi tidak perlu berburu skill komunitas
untuk kebutuhan umum; skill komunitas (ClawHub, skills.sh) justru berisiko —
pernah kejadian id pendek `official/mlops/axolotl` malah memasang skill komunitas
"Axolotl dating for AI agents".
