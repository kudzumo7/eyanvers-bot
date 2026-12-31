'use strict';
/* ============================================================================
 * UJI MODE AGENT + KOLEKTIF AI (tanpa internet, tanpa kunci API)
 *
 *   node tools/uji-agent.js
 *
 * Yang dibuktikan:
 *  A. Perintah tanpa prefix ("menu", "stiker halo") dikenali sebagai perintah
 *     dan TIDAK dikirim ke AI.
 *  B. Kalimat biasa tidak dianggap perintah, lalu dijawab AI.
 *  C. Kalau AI menulis `JALANKAN: <perintah>`, perintah itu yang dijalankan
 *     dan baris itu tidak terlihat pengguna.
 *  D. Menjawab balasan memuat keterangan model yang menjawab (transparan).
 *  E. Semua model gagal → pengguna dapat balasan jelas, bukan diabaikan.
 *  F. Kolektif: jalan paralel, penyedia yang lambat dibatasi waktu, yang gagal
 *     dicatat, jawaban digabung juri; tanpa juri pakai heuristik.
 *  G. Hanya penyedia yang kuncinya ada yang dipakai (tidak memanggil tanpa kunci).
 * ========================================================================== */
const assert = require('assert');
const path = require('path');

const AKAR = path.resolve(__dirname, '..');
let lulus = 0;
let gagal = 0;
const cek = async (nama, fn) => {
  try {
    await fn();
    lulus += 1;
    console.log(`✅ ${nama}`);
  } catch (e) {
    gagal += 1;
    console.log(`❌ ${nama} — ${e.message}`);
  }
};

const agent = require(path.join(AKAR, 'lib', 'agent.js'));
const kolektif = require(path.join(AKAR, 'lib', 'kolektif.js'));

/* registry tiruan */
const buatRegistry = (nama) => new Map(nama.map((n) => [n, { name: n, run: async () => {} }]));
const REG = buatRegistry(['menu', 'stiker', 'ping', 'hermes', 'ai']);

const cfg = { prefix: ['.', '!', '#', '/'], agent: { batasMs: 3000, tampilkanSumber: true, daftarPenyedia: ['groq'] } };
/* uji tanpa kunci API: daftar penyedia dipaksa supaya tidak tersaring SYARAT kunci */
const cfgTanpaPenyedia = { prefix: ['.'], agent: { batasMs: 3000, daftarPenyedia: [] } };

/* m tiruan: mencatat balasan */
const buatM = (text) => {
  const m = { text, chat: '628123@s.whatsapp.net', isGroup: false, prefix: null, replies: [] };
  m.reply = async (isi) => { m.replies.push(isi); return true; };
  return m;
};

/* aiLib tiruan: penyedia yang bisa diatur perilakunya */
const buatAi = (perilaku) => ({
  penyedia: Object.fromEntries(Object.entries(perilaku).map(([nama, fn]) => [nama, fn])),
});

console.log('='.repeat(68));
console.log(' UJI MODE AGENT + KOLEKTIF AI');
console.log('='.repeat(68));

(async () => {
  /* ------------------------------- A. perintah ------------------------------- */
  await cek('deteksi perintah: "menu", "stiker 2", "PING"', () => {
    assert.deepEqual(agent.deteksiPerintah('menu', REG), { nama: 'menu', args: [], arg: '' });
    assert.deepEqual(agent.deteksiPerintah('stiker 2', REG), { nama: 'stiker', args: ['2'], arg: '2' });
    assert.equal(agent.deteksiPerintah('PING', REG).nama, 'ping');
  });

  await cek('deteksi perintah: prefix lama tetap dikenali', () => {
    assert.equal(agent.deteksiPerintah('.menu', REG).nama, 'menu');
    assert.equal(agent.deteksiPerintah('!hermes tes', REG).arg, 'tes');
  });

  await cek('kalimat biasa TIDAK dianggap perintah', () => {
    assert.equal(agent.deteksiPerintah('halo apa kabar', REG), null);
    assert.equal(agent.deteksiPerintah('tolong jelaskan menu makan sehat mingguan yang murah untuk keluarga besar ya kak', REG), null);
    assert.equal(agent.deteksiPerintah('', REG), null);
    assert.equal(agent.deteksiPerintah('tidakadaperintah', REG), null);
  });

  await cek('perintah tanpa prefix langsung dijalankan, AI tidak dipanggil', async () => {
    let aiDipanggil = 0;
    const ai = buatAi({ groq: async () => { aiDipanggil += 1; return 'jawaban'; } });
    const m = buatM('stiker 2');
    const h = await agent.tangani({ m, registry: REG, cfg, kolektif, aiLib: ai });
    assert.equal(h.ditangani, false);
    assert.equal(m.command, 'stiker');
    assert.equal(m.arg, '2');
    assert.equal(aiDipanggil, 0, 'AI dipanggil padahal ini perintah');
  });

  /* ------------------------------ B. ngobrol ------------------------------- */
  await cek('kalimat biasa dijawab AI + menyebut model yang menjawab', async () => {
    const ai = buatAi({ groq: async () => 'Halo! Ada yang bisa dibantu?' });
    const m = buatM('halo apa kabar');
    const h = await agent.tangani({ m, registry: REG, cfg, kolektif, aiLib: ai });
    assert.equal(h.ditangani, true);
    assert.equal(m.replies.length, 1);
    assert.match(m.replies[0], /Halo! Ada yang bisa dibantu\?/);
    assert.match(m.replies[0], /groq/);
    assert.equal(m.command, undefined, 'perintah tidak boleh terisi');
  });

  /* --------------------------- C. aksi dari AI ---------------------------- */
  await cek('AI menulis JALANKAN: → perintah dijalankan, baris aksi disembunyikan', async () => {
    const ai = buatAi({ groq: async () => 'Siap, aku buka menunya.\nJALANKAN: menu game' });
    const m = buatM('lihat menu game dong');
    const h = await agent.tangani({ m, registry: REG, cfg, kolektif, aiLib: ai });
    assert.equal(h.ditangani, false);
    assert.equal(m.command, 'menu');
    assert.equal(m.arg, 'game');
    assert.match(m.replies[0], /Siap, aku buka menunya/);
    assert.ok(!/JALANKAN/.test(m.replies[0]), 'baris JALANKAN ikut terkirim');
  });

  await cek('AI menyebut perintah yang tidak ada → diabaikan (tidak crash)', async () => {
    const ai = buatAi({ groq: async () => 'Hmm.\nJALANKAN: perintahkarangan' });
    const m = buatM('coba sesuatu');
    const h = await agent.tangani({ m, registry: REG, cfg, kolektif, aiLib: ai });
    assert.equal(h.ditangani, true);
    assert.equal(m.command, undefined);
    assert.match(m.replies[0], /Hmm/);
  });

  /* ---------------------------- E. semua gagal ---------------------------- */
  await cek('semua model gagal → balasan jelas berisi arahan menu', async () => {
    const ai = buatAi({ groq: async () => { throw new Error('limit'); } });
    const m = buatM('halo');
    const h = await agent.tangani({ m, registry: REG, cfg, kolektif, aiLib: ai });
    assert.equal(h.ditangani, true);
    assert.match(m.replies[0], /belum bisa menjawab/);
    assert.match(m.replies[0], /\.menu/);
  });

  await cek('tidak ada kunci model sama sekali → tidak diam, memberi arahan', async () => {
    const m = buatM('halo');
    const h = await agent.tangani({ m, registry: REG, cfg: cfgTanpaPenyedia, kolektif, aiLib: { penyedia: {} } });
    assert.equal(h.ditangani, true);
    assert.match(m.replies[0], /\.menu/);
  });

  /* ------------------------------ F. kolektif ----------------------------- */
  await cek('kolektif: paralel, yang lambat dipotong, yang gagal dicatat', async () => {
    const penyedia = {
      groq: async () => 'jawaban groq',
      gemini: async () => new Promise((r) => setTimeout(() => r('jawaban gemini'), 5000)),
      openrouter: async () => { throw new Error('kunci habis'); },
      pollinations: async () => 'jawaban gratis',
    };
    const t0 = Date.now();
    const hasil = await kolektif.tanyaParalel({ penyedia, daftar: ['groq', 'gemini', 'openrouter', 'pollinations'], messages: [], batasMs: 500 });
    const durasi = Date.now() - t0;
    assert.ok(durasi < 2500, `terlalu lama: ${durasi} ms`);
    assert.equal(hasil.berhasil.length, 2);
    assert.deepEqual(hasil.gagal.map((g) => g.penyedia).sort(), ['gemini', 'openrouter']);
  });

  await cek('kolektif: juri dipakai saat ada', async () => {
    const hasil = { berhasil: [
      { penyedia: 'groq', teks: 'Jawaban A', ok: true },
      { penyedia: 'gemini', teks: 'Jawaban B', ok: true },
    ] };
    let dipanggil = 0;
    const g = await kolektif.gabungkan({
      hasil, promptJuri: kolektif.PROMPT_JURI,
      juri: async (p) => { dipanggil += 1; assert.match(p, /Jawaban A/); assert.match(p, /Jawaban B/); return 'Jawaban gabungan yang bagus sekali'; },
    });
    assert.equal(dipanggil, 1);
    assert.equal(g.cara, 'juri');
    assert.match(g.teks, /gabungan/);
    assert.deepEqual(g.sumber.sort(), ['gemini', 'groq']);
  });

  await cek('kolektif: juri gagal → heuristik tetap memberi jawaban', async () => {
    const hasil = { berhasil: [
      { penyedia: 'groq', teks: 'Jawaban pendek.' },
      { penyedia: 'gemini', teks: 'Jawaban yang jauh lebih lengkap dan menjelaskan banyak hal penting.' },
    ] };
    const g = await kolektif.gabungkan({ hasil, juri: async () => { throw new Error('juri mati'); }, promptJuri: kolektif.PROMPT_JURI });
    assert.equal(g.cara, 'pilih terbaik (heuristik)');
    assert.ok(g.teks.length > 0);
  });

  await cek('kolektif: tanpa jawaban → teks null (bukan string kosong menyamar)', async () => {
    const g = await kolektif.gabungkan({ hasil: { berhasil: [] } });
    assert.equal(g.teks, null);
  });

  /* ---------------------------- G. kunci API ----------------------------- */
  await cek('hanya penyedia yang kuncinya ada yang dipakai', () => {
    const penyedia = { groq: async () => '', gemini: async () => '', pollinations: async () => '', hermes: async () => '' };
    const env = { GROQ_API_KEY: '', GEMINI_API_KEY: 'kunci-panjang-gemini', HERMES_URL: '' };
    const daftar = kolektif.daftarTersedia(penyedia, env);
    assert.deepEqual(daftar, ['gemini', 'pollinations']);
  });

  await cek('semua kunci ada → urutan prioritas hermes, gemini, groq', () => {
    const penyedia = { hermes: async () => '', gemini: async () => '', groq: async () => '', openrouter: async () => '' };
    const env = { HERMES_URL: 'http://localhost:8000', GEMINI_API_KEY: 'x'.repeat(10), GROQ_API_KEY: 'y'.repeat(10), OPENROUTER_API_KEY: 'z'.repeat(10) };
    assert.deepEqual(kolektif.daftarTersedia(penyedia, env), ['hermes', 'gemini', 'groq', 'openrouter']);
  });

  await cek('batas model: default 4, bisa diubah, dibatasi BATAS_MAKS', () => {
    const lama = process.env.AGENT_MAKS_MODEL;
    try {
      delete process.env.AGENT_MAKS_MODEL;
      assert.equal(kolektif.maksModel(), 4);
      process.env.AGENT_MAKS_MODEL = '6';
      assert.equal(kolektif.maksModel(), 6);
      process.env.AGENT_MAKS_MODEL = '999';
      assert.equal(kolektif.maksModel(), kolektif.BATAS_MAKS, 'harus dibatasi BATAS_MAKS');
      process.env.AGENT_MAKS_MODEL = '0';
      assert.equal(kolektif.maksModel(), 4, 'nilai tidak masuk akal harus kembali ke 4');
    } finally {
      if (lama == null) delete process.env.AGENT_MAKS_MODEL; else process.env.AGENT_MAKS_MODEL = lama;
    }
  });

  await cek('tanyaParalel benar-benar memotong jumlah model sesuai batas', async () => {
    const dipanggil = [];
    const penyedia = {};
    for (const n of ['a', 'b', 'c', 'd', 'e', 'f']) penyedia[n] = async () => { dipanggil.push(n); return 'ok ' + n; };
    await kolektif.tanyaParalel({ penyedia, daftar: ['a', 'b', 'c', 'd', 'e', 'f'], messages: [], maks: 2, batasMs: 1000 });
    assert.deepEqual(dipanggil.sort(), ['a', 'b'], `dipanggil: ${dipanggil.join(',')}`);
  });

  await cek('penyedia baru (nvidia, ollama) terdaftar & punya syarat kunci', () => {
    assert.ok(kolektif.URUTAN.includes('nvidia'));
    assert.ok(kolektif.URUTAN.includes('ollama'));
    assert.equal(kolektif.SYARAT.nvidia, 'NVIDIA_API_KEY');
    assert.equal(kolektif.SYARAT.ollama, 'OLLAMA_URL');
    const ai = require(path.join(AKAR, 'lib', 'ai.js'));
    assert.ok(typeof ai.penyedia.nvidia === 'function', 'nvidia tidak ada di peta penyedia');
    assert.ok(typeof ai.penyedia.ollama === 'function', 'ollama tidak ada di peta penyedia');
    /* Jumlah boleh bertambah (zai, requesty), tidak boleh berkurang. */
    assert.ok(Object.keys(ai.penyedia).length >= 15, 'jumlah penyedia menyusut: ' + Object.keys(ai.penyedia).length);
  });

  await cek('SEMUA alternatif AI di ALTERNATIF.md terdaftar (≥15 penyedia)', () => {
    const ai = require(path.join(AKAR, 'lib', 'ai.js'));
    const harus = ['hermes', 'gemini', 'groq', 'openrouter', 'nvidia', 'cerebras', 'cloudflare',
      'mistral', 'together', 'deepseek', 'azure', 'pollinations', 'kilo', 'ollama', 'arena',
      'zai', 'requesty'];
    for (const nama of harus) {
      assert.ok(typeof ai.penyedia[nama] === 'function', `${nama} tidak ada di peta penyedia`);
      assert.ok(kolektif.URUTAN.includes(nama), `${nama} tidak ada di urutan prioritas`);
    }
    assert.equal(kolektif.BATAS_MAKS, 15);
  });

  await cek('syarat kunci: azure & cloudflare butuh SEMUA variabelnya', () => {
    assert.deepEqual(kolektif.SYARAT.azure, ['AZURE_OPENAI_KEY', 'AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_DEPLOYMENT']);
    assert.deepEqual(kolektif.SYARAT.cloudflare, ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']);
    const ai = require(path.join(AKAR, 'lib', 'ai.js'));
    const env = { AZURE_OPENAI_KEY: 'kunci-panjang', AZURE_OPENAI_ENDPOINT: 'https://x.openai.azure.com' };
    assert.ok(!kolektif.daftarTersedia(ai.penyedia, env).includes('azure'), 'azure dianggap siap padahal deployment kosong');
  });

  await cek('pembuat penyedia OpenAI-kompatibel: URL, header & model benar', async () => {
    const ai = require(path.join(AKAR, 'lib', 'ai.js'));
    let tangkap = null;
    const kirim = async (url, opsi) => { tangkap = { url, opsi }; return { ok: true, status: 200, json: { choices: [{ message: { content: 'halo dari cerebras' } }] } }; };
    process.env.CEREBRAS_API_KEY = 'kunci-cerebras-uji';
    const fn = ai.openaiKompatibel({ nama: 'cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', keyEnv: 'CEREBRAS_API_KEY', modelEnv: 'CEREBRAS_MODEL', modelDefault: 'llama-3.3-70b', kirim });
    const hasil = await fn([{ role: 'user', content: 'hai' }], 64);
    assert.equal(hasil, 'halo dari cerebras');
    assert.equal(tangkap.url, 'https://api.cerebras.ai/v1/chat/completions');
    assert.equal(tangkap.opsi.headers.Authorization, 'Bearer kunci-cerebras-uji');
    const badan = JSON.parse(tangkap.opsi.body);
    assert.equal(badan.model, 'llama-3.3-70b');
    assert.equal(badan.max_tokens, 64);
    delete process.env.CEREBRAS_API_KEY;
  });

  await cek('tanpa kunci, penyedia OpenAI-kompatibel tidak dipanggil sama sekali', async () => {
    const ai = require(path.join(AKAR, 'lib', 'ai.js'));
    let dipanggil = 0;
    const fn = ai.openaiKompatibel({ nama: 'x', url: 'https://contoh', keyEnv: 'KUNCI_TIDAK_ADA_XYZ', modelDefault: 'm', kirim: async () => { dipanggil += 1; return { ok: true, json: {} }; } });
    delete process.env.KUNCI_TIDAK_ADA_XYZ;
    assert.equal(await fn([{ role: 'user', content: 'hai' }]), null);
    assert.equal(dipanggil, 0);
  });

  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
