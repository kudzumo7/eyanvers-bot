'use strict';
/* ============================================================================
 * BERKAS OFFICE — PDF, DOCX, dan olah gambar untuk alat agen.
 *
 * Tidak ada layanan luar: PDF dibuat sendiri (penulis PDF 1.4 minimal), DOCX
 * dibuat lewat python-docx yang memang terpasang di image, gambar lewat sharp
 * (sudah jadi dependensi bot).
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
function pdfDariTeks({ jalur, judul = '', isi = '' }) {
  const baris = bungkus((judul ? judul + '\n\n' : '') + isi);
  const perHalaman = 46;
  const halaman = [];
  for (let i = 0; i < Math.max(1, Math.ceil(baris.length / perHalaman)); i++) {
    halaman.push(baris.slice(i * perHalaman, (i + 1) * perHalaman));
  }

  const objek = [];
  const tambah = (isiObj) => { objek.push(isiObj); return objek.length; };  /* 1-based */

  /* 1: catalog, 2: pages — diisi setelah nomor halaman diketahui */
  tambah(null);
  tambah(null);
  const idFont = tambah('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const idFontB = tambah('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const idIsi = [];
  const idHalaman = [];
  for (const blok of halaman) {
    let teks = 'BT\n';
    let y = tinggiA4 - 70;
    let pertama = true;
    for (const b of blok) {
      const font = pertama ? '/F2 16' : '/F1 11';
      const isiBaris = escapePdf(b);
      teks += `${font} Tf 1 0 0 1 56 ${y.toFixed(2)} Tm (${isiBaris}) Tj\n`;
      y -= pertama ? 26 : 16;
      pertama = false;
    }
    teks += 'ET';
    const id = tambah(`<< /Length ${Buffer.byteLength(teks)} >>\nstream\n${teks}\nendstream`);
    idIsi.push(id);
    const idH = tambah(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${lebarA4} ${tinggiA4}] ` +
      `/Resources << /Font << /F1 ${idFont} 0 R /F2 ${idFontB} 0 R >> >> /Contents ${id} 0 R >>`);
    idHalaman.push(idH);
  }

  objek[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objek[1] = `<< /Type /Pages /Kids [${idHalaman.map((n) => `${n} 0 R`).join(' ')}] /Count ${idHalaman.length} >>`;

  /* gabungkan dengan tabel xref */
  let out = '%PDF-1.4\n';
  const offset = [];
  for (let i = 0; i < objek.length; i++) {
    offset[i] = Buffer.byteLength(out);
    out += `${i + 1} 0 obj\n${objek[i]}\nendobj\n`;
  }
  const xrefDi = Buffer.byteLength(out);
  out += `xref\n0 ${objek.length + 1}\n0000000000 65535 f \n`;
  for (const o of offset) out += String(o).padStart(10, '0') + ' 00000 n \n';
  out += `trailer\n<< /Size ${objek.length + 1} /Root 1 0 R >>\nstartxref\n${xrefDi}\n%%EOF\n`;

  fs.writeFileSync(jalur, Buffer.from(out, 'latin1'));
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
    const anak = execFile('python3', ['-c', skrip], { timeout: 60000 }, (err, stdout, stderr) => {
      if (err) return gagal(new Error(String(stderr || err.message).slice(0, 300)));
      selesai(jalur);
    });
    try { anak.stdin.end(JSON.stringify({ jalur, judul, isi })); } catch (e) { gagal(e); }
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
