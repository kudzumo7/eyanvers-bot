'use strict';
/* ============================================================================
 * lib/agen/media.js — pesan WhatsApp yang BUKAN teks, diubah jadi sesuatu
 * yang bisa dibaca agen.
 *
 *   stiker   → PNG (sharp)                    → dibaca sebagai gambar
 *   dokumen  → teks (txt/csv/docx)            → dibaca sebagai teks
 *              PDF → dikirim apa adanya      → Gemini bisa membaca PDF
 *              gambar (jpg/png/webp)         → dibaca sebagai gambar
 *   kontak   → nama + nomor dari vCard        → teks
 *   lokasi   → koordinat + tautan peta        → teks
 *   polling  → pertanyaan + pilihan           → teks
 *
 * Semua fungsi di sini hanya memakai isi pesan (tidak menyentuh socket),
 * supaya bisa diuji tanpa WhatsApp.
 * ========================================================================== */
const zlib = require('zlib');

const MAKS_TEKS_DOKUMEN = Number(process.env.AGEN_MAKS_TEKS_DOKUMEN || 8000);

/* ------------------------------- ZIP (docx) -------------------------------
 * .docx adalah ZIP berisi word/document.xml. Tidak ada paket zip di dependensi
 * bot ini, jadi pembacaan dilakukan sendiri dengan zlib bawaan Node: cukup
 * untuk mengambil satu berkas dari arsip tanpa mengekstrak semuanya.
 * ------------------------------------------------------------------------ */
function cariDiZip(buffer, namaDicari) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  let pos = 0;
  while (pos + 30 <= buf.length) {
    if (buf.readUInt32LE(pos) !== 0x04034b50) { pos += 1; continue; }   /* bukan local header */
    const metode = buf.readUInt16LE(pos + 8);
    const ukuranTerkompres = buf.readUInt32LE(pos + 18);
    const panjangNama = buf.readUInt16LE(pos + 26);
    const panjangEkstra = buf.readUInt16LE(pos + 28);
    const nama = buf.slice(pos + 30, pos + 30 + panjangNama).toString('utf8');
    const awalData = pos + 30 + panjangNama + panjangEkstra;
    if (nama === namaDicari) {
      const data = buf.slice(awalData, awalData + ukuranTerkompres);
      if (metode === 0) return data;                                   /* tersimpan apa adanya */
      if (metode === 8) {
        try { return zlib.inflateRawSync(data); } catch (_) { return null; }
      }
      return null;
    }
    pos = awalData + ukuranTerkompres;
  }
  return null;
}

/* XML docx → teks biasa: paragraf dipisah baris, tag lain dibuang */
function xmlKeTeks(xml) {
  const isi = String(xml || '')
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return isi.replace(/\n{3,}/g, '\n\n').trim();
}

/* ------------------------------- dokumen --------------------------------- */
/**
 * bacaDokumen({ buffer, nama, mime })
 * → { teks }        kalau isinya bisa jadi teks
 * → { gambar }      kalau isinya gambar (dikirim sebagai gambar biasa)
 * → { dokumen }     kalau harus dikirim utuh (PDF) — Gemini bisa membacanya
 * → { alasan }      kalau memang belum didukung
 */
function bacaDokumen({ buffer, nama = '', mime = '' } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const namaKecil = String(nama || '').toLowerCase();
  const jenis = String(mime || '').toLowerCase();
  const akhiran = (namaKecil.match(/\.([a-z0-9]+)$/) || [])[1] || '';

  if (!buf.length) return { alasan: 'berkas kosong' };

  /* gambar yang dikirim sebagai dokumen (sering terjadi: "kirim tanpa kompresi") */
  if (jenis.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(akhiran)) {
    const mimeGambar = jenis.startsWith('image/') ? jenis : 'image/' + (akhiran === 'jpg' ? 'jpeg' : akhiran);
    return { gambar: { data: buf.toString('base64'), mime: mimeGambar } };
  }

  if (jenis === 'application/pdf' || akhiran === 'pdf') {
    return { dokumen: { data: buf.toString('base64'), mime: 'application/pdf' } };
  }

  if (akhiran === 'docx' || jenis.includes('officedocument.wordprocessingml')) {
    const xml = cariDiZip(buf, 'word/document.xml');
    if (!xml) return { alasan: 'isi .docx tidak terbaca' };
    return { teks: xmlKeTeks(xml.toString('utf8')).slice(0, MAKS_TEKS_DOKUMEN) };
  }

  const teksBiasa = ['txt', 'md', 'csv', 'json', 'log', 'xml', 'html', 'htm', 'js', 'py', 'ini', 'yaml', 'yml'];
  if (jenis.startsWith('text/') || teksBiasa.includes(akhiran)) {
    return { teks: buf.toString('utf8').slice(0, MAKS_TEKS_DOKUMEN) };
  }

  return { alasan: 'jenis berkas ' + (akhiran ? '.' + akhiran : jenis || 'ini') + ' belum bisa kubaca' };
}

/* --------------------------------- stiker -------------------------------- */
/** Stiker (webp, bisa bergerak) → PNG diam supaya bisa dibaca model gambar. */
async function bacaStiker(buffer) {
  try {
    const sharp = require('sharp');
    const png = await sharp(buffer, { page: 0 }).png().resize({ width: 512, withoutEnlargement: true }).toBuffer();
    return { gambar: { data: png.toString('base64'), mime: 'image/png' } };
  } catch (e) {
    return { alasan: 'stiker tidak bisa diubah ke gambar (' + String((e && e.message) || e).slice(0, 60) + ')' };
  }
}

/* --------------------------------- kontak -------------------------------- */
/** Satu kontak atau banyak kontak (contactsArrayMessage) → "Nama: +628xx". */
function teksKontak(isi = {}) {
  const daftar = [];
  /* vCard menyimpan semuanya di satu teks; nama di FN, nomor di TEL */
  const ambil = (vcard) => {
    const teks = String(vcard || '');
    const nama = (teks.match(/FN[^:]*:(.+)/i) || [])[1];
    const nomor = [...teks.matchAll(/TEL[^:]*:([^\r\n]+)/gi)].map((m2) => m2[1].trim());
    const nama2 = (nama || (teks.match(/N[^:]*:(.+)/i) || [])[1] || '').trim();
    if (!nama2 && !nomor.length) return null;
    return '- ' + (nama2 || '(tanpa nama)') + (nomor.length ? ': ' + nomor.join(', ') : '');
  };
  if (isi.contactMessage) {
    const satu = ambil(isi.contactMessage.vcard);
    if (satu) daftar.push(satu);
  }
  for (const k of isi.contactsArrayMessage?.contacts || []) {
    const satu = ambil(k && k.vcard);
    if (satu) daftar.push(satu);
  }
  if (!daftar.length) return '';
  return 'Kontak yang dikirim:\n' + daftar.join('\n');
}

/* --------------------------------- lokasi -------------------------------- */
function teksLokasi(isi = {}) {
  const l = isi.locationMessage || isi.liveLocationMessage;
  if (!l) return '';
  const lat = Number(l.degreesLatitude);
  const lon = Number(l.degreesLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  const bagian = [
    'Lokasi yang dikirim:',
    'koordinat ' + lat.toFixed(6) + ', ' + lon.toFixed(6),
    'https://maps.google.com/?q=' + lat.toFixed(6) + ',' + lon.toFixed(6),
  ];
  if (l.name) bagian.push('nama tempat: ' + l.name);
  if (l.address) bagian.push('alamat: ' + l.address);
  if (isi.liveLocationMessage) bagian.push('(lokasi langsung / bergerak)');
  return bagian.join('\n');
}

/* --------------------------------- polling ------------------------------- */
function teksPolling(isi = {}) {
  const p = isi.pollCreationMessage || isi.pollCreationMessageV2 || isi.pollCreationMessageV3;
  if (!p) return '';
  const pilihan = (p.options || []).map((o) => String(o.optionName || '')).filter(Boolean);
  if (!p.name && !pilihan.length) return '';
  return ['Polling di grup ini:', 'pertanyaan: ' + (p.name || '(tanpa judul)'),
    ...(pilihan.length ? ['pilihan:', ...pilihan.map((x, i) => '  ' + (i + 1) + '. ' + x)] : [])].join('\n');
}

module.exports = {
  bacaDokumen, bacaStiker, teksKontak, teksLokasi, teksPolling,
  cariDiZip, xmlKeTeks, MAKS_TEKS_DOKUMEN,
};
