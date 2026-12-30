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

Kunci model yang dipakai (semua gratis, lihat `hermes-pack/ALTERNATIF.md`):
`HERMES_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`,
plus penyedia tanpa kunci (pollinations/kilo). Kalau tidak ada satu pun, bot **tidak
diam**: ia menjawab dengan arahan `menu`.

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
