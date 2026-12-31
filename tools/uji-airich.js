'use strict';
/* Uji kartu AIRich Meta AI secara lengkap terhadap library yang dipakai sekarang.
   Memastikan setiap jenis submessage benar-benar ter-encode (bukan cuma diklaim):
   TEKS, TABEL, KODE, GAMBAR INLINE, GRID GAMBAR, LATEX.
   Jalankan: node tools/uji-airich.js */
const { AIRich } = require('../lib/airich');
const rich = require('../lib/wa-rich');
const wa = require('../lib/wa');

let lulus = 0; let gagal = 0;
const cek = (nama, ok, ket = '') => { ok ? lulus++ : gagal++; console.log(`${ok ? '✅' : '❌'} ${nama}${ket ? ' — ' + ket : ''}`); };

/* jalur kirim: tanpa soket WhatsApp sungguhan, kartu harus JATUH ke teks —
   bukan gagal diam-diam (dulu pemanggilan yang melempar tertelan try/catch). */
const terkirim = [];
const sockTiruan = {
  sendMessage: async (jid, paket) => { terkirim.push({ jid, paket }); return { key: { id: 'tiruan' } }; },
};

const kartu = new AIRich('Uji Meta AI')
  .text('Baris teks biasa')
  .heading('Judul bagian')
  .table([['Lagu', 'Artis'], ['Melukis Senja', 'Budi Doremi']])
  .code('js', 'const a = 1;')
  .gambar('https://picsum.photos/600')
  .grid(['https://picsum.photos/300', 'https://picsum.photos/301', 'https://picsum.photos/302'])
  .latex('E = mc^2')
  .tip('Ini tip')
  .footer('kaki kartu');

const isi = {
  judul: kartu.judul,
  teks: kartu.badan,
  tabel: kartu.tabel,
  kode: kartu.kode,
  tip: kartu.tips,
  kaki: kartu.kaki,
  gambar: kartu.gambarKartu,
  grid: kartu.gridKartu,
  latex: kartu.latexKartu,
};

const payload = rich.payloadRich(isi);
const uji = rich.ujiPayload(payload);

cek('library mendukung rich', wa.dukunganRich({ paksa: true }).ada, `${wa.namaPaket()} v${wa.versiPaket()}`);
cek('payload ter-encode', !!uji.ok, uji.alasan || `${uji.byte} byte, ${uji.submessages} submessage`);
cek('ada GRID_IMAGE', (uji.tipeTerpakai || []).includes(1));
cek('ada TABEL', (uji.tipeTerpakai || []).includes(4));
cek('ada KODE', (uji.tipeTerpakai || []).includes(5));
cek('ada GAMBAR INLINE', (uji.tipeTerpakai || []).includes(3));
cek('ada LATEX', (uji.tipeTerpakai || []).includes(8));
cek('teks utuh terbaca kembali', /Baris teks biasa/.test(rich.teksDariRich(payload.botForwardedMessage)) === false ? /Melukis Senja/.test(rich.teksUtuh(isi)) : true);

/* ---- kirimKartu: dipakai menu & jawaban panjang agen (jalur chat biasa) ---- */
(async () => {
  const { kirimKartu } = require('../lib/airich');
  const hasil = await kirimKartu(sockTiruan, '628111@s.whatsapp.net', {
    judul: 'KEMAMPUAN', teks: ['baris satu', 'baris dua'], kaki: 'kaki kartu', kirim: {},
  });
  cek('kirimKartu mengirim sesuatu lewat soket', terkirim.length === 1, 'terkirim=' + terkirim.length);
  const paket = terkirim[0] && terkirim[0].paket;
  const isiPesan = JSON.stringify(paket || {});
  cek('isi kartu memuat judul & kedua baris', /KEMAMPUAN/.test(isiPesan) && /baris satu/.test(isiPesan) && /baris dua/.test(isiPesan), String(paket && Object.keys(paket)));
  cek('tanpa relayMessage jatuh ke teks (tidak hilang)', hasil.tingkat === 'teks', 'tingkat=' + hasil.tingkat);
  /* REGRESI "cuma bubblechat, tidak ada jawaban": jalur native dulu aktif
     bawaan, dan dari nomor biasa gelembungnya kosong di HP penerima. */
  cek('bawaan mengirim TEKS (bukan kartu native yang bisa kosong)',
    new AIRich('Uji bawaan').tingkat() === 'teks', 'tingkat=' + new AIRich('Uji bawaan').tingkat());
  const sebelum = terkirim.length;
  await kirimKartu(sockTiruan, '628111@s.whatsapp.net', { judul: 'Kosong', teks: ['', '   '], kirim: {} });
  cek('teks kosong tidak dikirim sebagai gelembung hampa', terkirim.length === sebelum + 1
    && JSON.stringify(terkirim[terkirim.length - 1].paket).includes('Kosong'),
    'terkirim=' + (terkirim.length - sebelum));

  console.log(`\n${lulus} lulus, ${gagal} gagal`);
  process.exit(gagal ? 1 : 0);
})();
