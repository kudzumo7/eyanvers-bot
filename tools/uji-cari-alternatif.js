'use strict';
/* ============================================================================
 * UJI SUMBER PENCARIAN ALTERNATIF (lib/cari-alternatif.js)
 *
 *   node tools/uji-cari-alternatif.js
 *
 * Sumber: Tavily, Brave API resmi, SearXNG, Firecrawl, Jina Reader — semuanya
 * dari hermes-pack/ALTERNATIF.md. Diuji dengan `kirim` tiruan: bentuk
 * permintaan (URL, header, badan) diperiksa, jadi tidak memakai kuota.
 *
 *  1. tanpa kunci → tidak ada sumber siap & tidak ada permintaan dikirim
 *  2. tiap sumber membentuk permintaan yang benar dan mengurai jawaban
 *  3. satu sumber gagal → sumber lain tetap memberi hasil
 *  4. Jina Reader mengambil isi halaman, dan menolak URL tidak sah
 *  5. hasil selalu berbentuk sama dengan sumber lama (judul/deskripsi/url)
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

const c = require(path.join(AKAR, 'lib', 'cari-alternatif'));

const bersihkanKunci = () => {
  for (const k of ['TAVILY_API_KEY', 'BRAVE_API_KEY', 'SEARXNG_URL', 'FIRECRAWL_API_KEY']) delete process.env[k];
};

console.log('='.repeat(70));
console.log(' UJI SUMBER PENCARIAN ALTERNATIF');
console.log('='.repeat(70));

(async () => {
  await cek('tanpa kunci: tidak ada sumber siap, tidak ada permintaan', async () => {
    bersihkanKunci();
    assert.deepEqual(c.sumberSiap(process.env), []);
    let dikirim = 0;
    const kirim = async () => { dikirim += 1; return '{}'; };
    const hasil = await c.cariAlternatif('cuaca pekanbaru', 3, { kirim });
    assert.deepEqual(hasil, []);
    assert.equal(dikirim, 0, 'ada permintaan terkirim padahal tanpa kunci');
  });

  await cek('Tavily: POST dengan kunci di badan, hasil diurai', async () => {
    bersihkanKunci();
    process.env.TAVILY_API_KEY = 'tvly-uji';
    let tangkap = null;
    const kirim = async (url, opsi) => {
      tangkap = { url, opsi };
      return JSON.stringify({ results: [{ title: 'Berita A', content: 'isi A', url: 'https://a.id' }] });
    };
    const hasil = await c.tavily('berita', 2, kirim);
    assert.equal(tangkap.url, 'https://api.tavily.com/search');
    assert.equal(tangkap.opsi.method, 'POST');
    assert.equal(JSON.parse(tangkap.opsi.body).api_key, 'tvly-uji');
    assert.equal(hasil.length, 1);
    assert.equal(hasil[0].judul, 'Berita A');
    assert.equal(hasil[0].sumber, 'tavily');
  });

  await cek('Brave resmi: header X-Subscription-Token & query di URL', async () => {
    bersihkanKunci();
    process.env.BRAVE_API_KEY = 'brave-uji';
    let tangkap = null;
    const kirim = async (url, opsi) => {
      tangkap = { url, opsi };
      return JSON.stringify({ web: { results: [{ title: 'Hasil B', description: 'desc B', url: 'https://b.id' }] } });
    };
    const hasil = await c.brave('resep rendang', 3, kirim);
    assert.match(tangkap.url, /api\.search\.brave\.com\/res\/v1\/web\/search\?q=resep%20rendang/);
    assert.equal(tangkap.opsi.headers['X-Subscription-Token'], 'brave-uji');
    assert.equal(hasil[0].judul, 'Hasil B');
    assert.equal(hasil[0].sumber, 'brave');
  });

  await cek('SearXNG: memakai URL self-host apa adanya', async () => {
    bersihkanKunci();
    process.env.SEARXNG_URL = 'http://localhost:8888/';
    let tangkap = null;
    const kirim = async (url) => { tangkap = url; return JSON.stringify({ results: [{ title: 'C', content: 'isi', url: 'https://c.id' }] }); };
    const hasil = await c.searxng('apa itu s6', 2, kirim);
    assert.equal(tangkap, 'http://localhost:8888/search?q=apa%20itu%20s6&format=json&language=id');
    assert.equal(hasil.length, 1);
  });

  await cek('Firecrawl: Bearer token & hasil markdown diterima', async () => {
    bersihkanKunci();
    process.env.FIRECRAWL_API_KEY = 'fc-uji';
    let tangkap = null;
    const kirim = async (url, opsi) => {
      tangkap = { url, opsi };
      return JSON.stringify({ data: [{ markdown: 'isi panjang', url: 'https://d.id', metadata: { title: 'D' } }] });
    };
    const hasil = await c.firecrawl('harga emas', 2, kirim);
    assert.equal(tangkap.url, 'https://api.firecrawl.dev/v1/search');
    assert.equal(tangkap.opsi.headers.Authorization, 'Bearer fc-uji');
    assert.equal(hasil[0].judul, 'D');
  });

  await cek('satu sumber gagal → sumber lain tetap memberi hasil', async () => {
    bersihkanKunci();
    process.env.TAVILY_API_KEY = 'tvly-uji';
    process.env.BRAVE_API_KEY = 'brave-uji';
    const kirim = async (url) => {
      if (url.includes('tavily')) throw new Error('kuota habis');
      return JSON.stringify({ web: { results: [{ title: 'Dari Brave', description: 'x', url: 'https://e.id' }] } });
    };
    const hasil = await c.cariAlternatif('berita hari ini', 3, { kirim });
    assert.equal(hasil.length, 1);
    assert.equal(hasil[0].judul, 'Dari Brave');
  });

  await cek('Jina Reader: ambil isi halaman, batasi panjang', async () => {
    let tangkap = null;
    const kirim = async (url) => { tangkap = url; return 'x'.repeat(9000); };
    const isi = await c.jinaBaca('https://contoh.id/artikel', kirim);
    assert.equal(tangkap, 'https://r.jina.ai/https://contoh.id/artikel');
    assert.equal(isi.length, 4000, 'isi tidak dipotong');
  });

  await cek('Jina Reader menolak URL tidak sah (tidak mengirim permintaan)', async () => {
    let dikirim = 0;
    const kirim = async () => { dikirim += 1; return 'x'; };
    assert.equal(await c.jinaBaca('bukan-url', kirim), '');
    assert.equal(await c.jinaBaca('', kirim), '');
    assert.equal(dikirim, 0);
  });

  await cek('bentuk hasil seragam (judul, deskripsi, url, sumber, jenis)', async () => {
    bersihkanKunci();
    process.env.TAVILY_API_KEY = 'tvly-uji';
    const kirim = async () => JSON.stringify({ results: [{ title: 'Judul', content: 'Deskripsi', url: 'https://f.id' }] });
    const [satu] = await c.tavily('q', 1, kirim);
    for (const kunci of ['judul', 'deskripsi', 'sumber', 'waktu', 'jenis', 'url']) {
      assert.ok(Object.prototype.hasOwnProperty.call(satu, kunci), `kunci ${kunci} hilang`);
    }
    assert.equal(satu.jenis, 'web');
  });

  await cek('hasil kosong dari API tidak bikin crash (judul kosong disaring)', async () => {
    bersihkanKunci();
    process.env.TAVILY_API_KEY = 'tvly-uji';
    const kirim = async () => JSON.stringify({ results: [{ content: 'tanpa judul' }, { title: 'Ada', content: 'x' }] });
    const hasil = await c.tavily('q', 5, kirim);
    assert.equal(hasil.length, 1);
    assert.equal(hasil[0].judul, 'Ada');
  });

  bersihkanKunci();
  console.log('\n=================================================');
  console.log(` LULUS ${lulus} · GAGAL ${gagal}`);
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
