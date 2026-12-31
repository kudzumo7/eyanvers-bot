'use strict';
require('/home/user/eyanvers-bot/node_modules/dotenv').config();
const zlib = require('zlib');
const media = require('/home/user/eyanvers-bot/lib/agen/media');

/* --- 1. docx tiruan: zip berisi word/document.xml --- */
function buatZip(nama, isi) {
  const data = zlib.deflateRawSync(Buffer.from(isi, 'utf8'));
  const namaBuf = Buffer.from(nama, 'utf8');
  const lokal = Buffer.alloc(30);
  lokal.writeUInt32LE(0x04034b50, 0); lokal.writeUInt16LE(20, 4); lokal.writeUInt16LE(0, 6);
  lokal.writeUInt16LE(8, 8); lokal.writeUInt16LE(0, 10); lokal.writeUInt16LE(0, 12);
  lokal.writeUInt32LE(0, 14); lokal.writeUInt32LE(data.length, 18); lokal.writeUInt32LE(Buffer.from(isi).length, 22);
  lokal.writeUInt16LE(namaBuf.length, 26); lokal.writeUInt16LE(0, 28);
  return Buffer.concat([lokal, namaBuf, data]);
}
const xml = '<w:document><w:body><w:p><w:r><w:t>Judul Laporan</w:t></w:r></w:p><w:p><w:r><w:t>Total penjualan 42 unit.</w:t></w:r></w:p></w:body></w:document>';
const docx = buatZip('word/document.xml', xml);
console.log('docx →', media.bacaDokumen({ buffer: docx, nama: 'laporan.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));

/* --- 2. PDF kecil tulisan tangan --- */
const isiPdf = ['BT /F1 24 Tf 60 700 Td (NOTA DINAS 77) Tj ET', 'BT /F1 14 Tf 60 660 Td (Belanja bulan ini: Rp 1.250.000) Tj ET'];
let pdf = '%PDF-1.4\n';
const ofs = [];
const tambah = (s) => { ofs.push(pdf.length); pdf += s + '\n'; };
tambah('1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj');
tambah('2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj');
tambah('3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>endobj');
const stream = isiPdf.join('\n');
tambah('4 0 obj<</Length ' + stream.length + '>>stream\n' + stream + '\nendstream endobj');
tambah('5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj');
const xref = pdf.length;
pdf += 'xref\n0 6\n0000000000 65535 f \n' + ofs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer<</Size 6/Root 1 0 R>>\nstartxref\n' + xref + '\n%%EOF';
const pdfBuf = Buffer.from(pdf, 'latin1');
require('fs').writeFileSync('/tmp/uji-nota.pdf', pdfBuf);
console.log('pdf dibuat:', pdfBuf.length, 'byte');

/* --- 3. kirim PDF ke pembaca gambar --- */
const ai = require('/home/user/eyanvers-bot/lib/ai');
(async () => {
  const t0 = Date.now();
  const hasil = await ai.lihatGambar({ dokumen: { data: pdfBuf.toString('base64'), mime: 'application/pdf' }, prompt: 'Apa isi dokumen ini? Sebutkan judul dan nominalnya.' });
  console.log('pdf →', hasil, '·', (Date.now() - t0) + ' ms', '· alasan:', ai.statusVisi().alasan.join(' · '));
})();
