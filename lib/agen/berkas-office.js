'use strict';
/* ============================================================================
 * BERKAS OFFICE — PDF, DOCX, dan olah gambar untuk alat agen.
 *
 * Tidak ada layanan luar: PDF dibuat sendiri (penulis PDF 1.4 minimal), DOCX
 * ditulis sendiri dalam format OOXML (zip + XML, tanpa python), dengan
 * python-docx sebagai jalur pertama bila tersedia (lebih kaya gaya); kalau
 * python-docx tidak ada — atau `python3` menunjuk venv lain seperti milik
 * Hermes — pembuat Node ini yang dipakai. Gambar lewat sharp (dependensi bot).
 * Semua fungsi mengembalikan jalur berkas yang siap dikirim ke WhatsApp.
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

/* ------------------------------- PDF ------------------------------------ */
const lebarA4 = 595.28;
const tinggiA4 = 841.89;

function escapePdf(t) {
  return String(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** potong teks jadi baris yang muat (perkiraan lebar Helvetica 12pt ≈ 0,5 em) */
function bungkus(teks, maksHuruf = 92) {
  const baris = [];
  for (const paragraf of String(teks || '').split('\n')) {
    if (!paragraf.trim()) { baris.push(''); continue; }
    let sisa = paragraf.trim();
    while (sisa.length > maksHuruf) {
      let potong = sisa.lastIndexOf(' ', maksHuruf);
      if (potong < 40) potong = maksHuruf;
      baris.push(sisa.slice(0, potong));
      sisa = sisa.slice(potong).trim();
    }
    baris.push(sisa);
  }
  return baris;
}

/**
 * Buat PDF sederhana dari judul + teks.
 * @returns {string} jalur berkas PDF
 */
async function pdfDariTeks({ jalur, judul = '', isi = '' }) {
  /* DITULIS ULANG memakai pdf-lib.
   *
   * Versi lama menyusun PDF dengan tangan. Hasilnya bisa dibuka pdf-lib,
   * tetapi DITOLAK pdf.js ("bad XRef entry") — artinya banyak pembaca PDF
   * (termasuk yang dipakai untuk mengekstrak teks) menolak berkas buatan bot
   * sendiri. Berkas yang tidak bisa dibaca alat lain bukan "berhasil dibuat".
   * pdf-lib menulis struktur xref yang sah, jadi berkasnya bisa dibaca balik
   * oleh baca_pdf — dan itu diuji. */
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
  const fsx = require('fs');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontB = await doc.embedFont(StandardFonts.HelveticaBold);

  const LEBAR = 595.28;   /* A4 */
  const TINGGI = 841.89;
  const MARGO = 56;
  const UKURAN = 11;
  const jarak = 16;
  const batasY = MARGO;

  const satuBaris = (teks, ukuran, f) => {
    const kata = String(teks).split(/\s+/);
    const hasil = [];
    let baris = '';
    for (const k of kata) {
      const coba = baris ? baris + ' ' + k : k;
      if (f.widthOfTextAtSize(coba, ukuran) > LEBAR - MARGO * 2 && baris) { hasil.push(baris); baris = k; }
      else baris = coba;
    }
    if (baris) hasil.push(baris);
    return hasil.length ? hasil : [''];
  };

  const potong = (teks, ukuran, f) => {
    /* huruf di luar WinAnsi (mis. emoji) dibuang supaya cetak tidak gagal */
    const aman = String(teks).replace(/[^\x00-\xFF]/g, '?');
    return potongKeLebar(aman, ukuran, f, LEBAR - MARGO * 2);
  };

  /* dikumpulkan dulu semua baris (judul + isi), baru dibagi per halaman */
  const semua = [];
  if (judul) {
    for (const b of potong(judul, 16, fontB)) semua.push({ teks: b, ukuran: 16, font: fontB, jarak: 26 });
    semua.push({ teks: '', ukuran: UKURAN, font, jarak: 12 });
  }
  for (const b of String(isi).split(/\n/)) {
    if (!b.trim()) { semua.push({ teks: '', ukuran: UKURAN, font, jarak: 10 }); continue; }
    for (const c of potong(b, UKURAN, font)) semua.push({ teks: c, ukuran: UKURAN, font, jarak });
  }

  let halaman = doc.addPage([LEBAR, TINGGI]);
  let y = TINGGI - MARGO;
  for (const b of semua) {
    if (y - b.jarak < batasY) { halaman = doc.addPage([LEBAR, TINGGI]); y = TINGGI - MARGO; }
    if (b.teks) halaman.drawText(b.teks, { x: MARGO, y, size: b.ukuran, font: b.font, color: rgb(0, 0, 0) });
    y -= b.jarak;
  }

  /* useObjectStreams: false — WAJIB. Dengan object stream (bawaan pdf-lib),
     pembaca PDF lama (pdf.js 1.x yang dipakai pdf-parse) gagal membuka berkas
     dengan galat "Unknown compression method in flate stream". Tanpa object
     stream, berkasnya bisa dibaca semua pembaca sekaligus tetap sah. */
  fsx.writeFileSync(jalur, await doc.save({ useObjectStreams: false }));
  return jalur;
}

/* helper: potong teks panjang jadi baris-baris sesuai lebar halaman */
function potongKeLebar(teks, ukuran, font, lebar) {
  const kata = String(teks).split(/\s+/);
  const hasil = [];
  let baris = '';
  for (const k of kata) {
    const coba = baris ? baris + ' ' + k : k;
    if (font.widthOfTextAtSize(coba, ukuran) > lebar && baris) { hasil.push(baris); baris = k; }
    else baris = coba;
  }
  hasil.push(baris);
  return hasil;
}


/* --------- DOCX murni Node (tanpa python-docx) --------- */
/* CRC32 untuk zip (tanpa dependensi) */
const TABEL_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0 ^ -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ TABEL_CRC[(c ^ buf[i]) & 0xff];
  return (c ^ -1) >>> 0;
}

/** buat arsip zip dari daftar {nama, data:Buffer} — metode deflate */
function buatZip(entri) {
  const lokal = [];
  const pusat = [];
  let offset = 0;
  for (const e of entri) {
    const nama = Buffer.from(e.nama, 'utf8');
    const isi = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data), 'utf8');
    const padat = require('zlib').deflateRawSync(isi, { level: 9 });
    const crc = crc32(isi);
    const kepala = Buffer.alloc(30);
    kepala.writeUInt32LE(0x04034b50, 0);
    kepala.writeUInt16LE(20, 4);          /* versi perlu */
    kepala.writeUInt16LE(0x0800, 6);      /* flag: nama UTF-8 */
    kepala.writeUInt16LE(8, 8);           /* metode deflate */
    kepala.writeUInt16LE(0, 10);          /* waktu */
    kepala.writeUInt16LE(0, 12);          /* tanggal */
    kepala.writeUInt32LE(crc, 14);
    kepala.writeUInt32LE(padat.length, 18);
    kepala.writeUInt32LE(isi.length, 22);
    kepala.writeUInt16LE(nama.length, 26);
    kepala.writeUInt16LE(0, 28);
    lokal.push(kepala, nama, padat);

    const catat = Buffer.alloc(46);
    catat.writeUInt32LE(0x02014b50, 0);
    catat.writeUInt16LE(20, 4);
    catat.writeUInt16LE(20, 6);
    catat.writeUInt16LE(0x0800, 8);
    catat.writeUInt16LE(8, 10);
    catat.writeUInt16LE(0, 12);
    catat.writeUInt16LE(0, 14);
    catat.writeUInt32LE(crc, 16);
    catat.writeUInt32LE(padat.length, 20);
    catat.writeUInt32LE(isi.length, 24);
    catat.writeUInt16LE(nama.length, 28);
    catat.writeUInt32LE(offset, 42);
    pusat.push(catat, nama);

    offset += kepala.length + nama.length + padat.length;
  }
  const isiPusat = Buffer.concat(pusat);
  const akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0);
  akhir.writeUInt16LE(entri.length, 8);
  akhir.writeUInt16LE(entri.length, 10);
  akhir.writeUInt32LE(isiPusat.length, 12);
  akhir.writeUInt32LE(offset, 16);
  return Buffer.concat([...lokal, isiPusat, akhir]);
}

const escXml = (t) => String(t)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** tulis DOCX sendiri: heading #/##, poin "- ", sisanya paragraf */
function docxNode({ jalur, judul = '', isi = '' }) {
  const badan = [];
  if (judul) {
    badan.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">${escXml(judul)}</w:t></w:r></w:p>`);
  }
  for (const baris of String(isi).split('\n')) {
    const t = baris.replace(/\s+$/, '');
    if (!t.trim()) { badan.push('<w:p/>'); continue; }
    if (t.startsWith('## ')) {
      badan.push(`<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t xml:space="preserve">${escXml(t.slice(3))}</w:t></w:r></w:p>`);
    } else if (t.startsWith('# ')) {
      badan.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">${escXml(t.slice(2))}</w:t></w:r></w:p>`);
    } else if (/^\s*- /.test(t)) {
      badan.push(`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:ind w:left="720" w:hanging="360"/></w:pPr><w:r><w:t xml:space="preserve">• ${escXml(t.replace(/^\s*-\s*/, ''))}</w:t></w:r></w:p>`);
    } else {
      badan.push(`<w:p><w:r><w:t xml:space="preserve">${escXml(t)}</w:t></w:r></w:p>`);
    }
  }

  const dokumen = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${badan.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418"/></w:sectPr></w:body></w:document>`;

  const gaya = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/></w:style>
</w:styles>`;

  const paket = buatZip([
    { nama: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>` },
    { nama: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>` },
    { nama: 'word/document.xml', data: dokumen },
    { nama: 'word/styles.xml', data: gaya },
    { nama: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>` },
  ]);
  fs.writeFileSync(jalur, paket);
  return jalur;
}

/* ------------------------------- DOCX ----------------------------------- */
/** Buat DOCX (OOXML) lewat python-docx. */
function docxDariTeks({ jalur, judul = '', isi = '' }) {
  return new Promise((selesai, gagal) => {
    const skrip = `
import sys, json
from docx import Document
from docx.shared import Pt
data = json.loads(sys.stdin.read())
doc = Document()
if data.get("judul"):
    doc.add_heading(data["judul"], level=1)
for paragraf in str(data.get("isi","")).split("\\n"):
    if paragraf.startswith("# "):
        doc.add_heading(paragraf[2:].strip(), level=1)
    elif paragraf.startswith("## "):
        doc.add_heading(paragraf[3:].strip(), level=2)
    elif paragraf.strip().startswith("- "):
        doc.add_paragraph(paragraf.strip()[2:], style="List Bullet")
    else:
        p = doc.add_paragraph(paragraf)
        for run in p.runs:
            run.font.size = Pt(11)
doc.save(data["jalur"])
print("ok")
`;
    const kandidat = String(process.env.DOCX_PYTHON || 'python3:python').split(':').filter(Boolean);
    const coba = (i) => {
      if (i >= kandidat.length) {
        /* python-docx tidak ada di semua kandidat → tulis DOCX sendiri */
        try { return selesai(docxNode({ jalur, judul, isi })); }
        catch (e) { return gagal(e); }
      }
      const anak = execFile(kandidat[i], ['-c', skrip], { timeout: 60000 }, (err, stdout, stderr) => {
        if (!err && fs.existsSync(jalur)) return selesai(jalur);
        const pesan = String((stderr || '') + (err && err.message ? err.message : ''));
        if (/No module named .?docx|command not found|cannot find/i.test(pesan) || !err) return coba(i + 1);
        /* galat lain (mis. isi aneh) → tetap coba pembuat Node sebelum menyerah */
        return coba(kandidat.length);
      });
      try { anak.stdin.end(JSON.stringify({ jalur, judul, isi })); } catch (_) { return coba(i + 1); }
    };
    coba(0);
  });
}

/* ------------------------------ GAMBAR ---------------------------------- */
/** Ubah ukuran / format gambar. format: jpg | png | webp */
async function olahGambar({ masuk, keluar, lebar = 1024, format = 'jpg', kualitas = 82 }) {
  const sharp = require('sharp');
  const ext = String(format).toLowerCase();
  let p = sharp(masuk).rotate();
  if (lebar) p = p.resize({ width: Math.min(Number(lebar) || 1024, 4096), withoutEnlargement: true });
  if (ext === 'jpg' || ext === 'jpeg') p = p.jpeg({ quality: Number(kualitas) || 82 });
  else if (ext === 'png') p = p.png();
  else if (ext === 'webp') p = p.webp({ quality: Number(kualitas) || 82 });
  else throw new Error(`format "${format}" tidak didukung (jpg/png/webp)`);
  const info = await p.toFile(keluar);
  return { jalur: keluar, lebar: info.width, tinggi: info.height, ukuran: info.size };
}

module.exports = { pdfDariTeks, docxDariTeks, olahGambar, bungkus, escapePdf };
