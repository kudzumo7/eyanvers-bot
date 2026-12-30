'use strict';
/* Baileys (distribusi Kage) mencetak banner besar saat pertama kali di-require.
   Di alat bantu CLI banner itu mengotori keluaran, jadi ditahan sebentar. */
function requireTenang(nama) {
  const tulis = process.stdout.write;
  process.stdout.write = () => true;
  try {
    return require(nama);
  } finally {
    process.stdout.write = tulis;
  }
}
module.exports = { requireTenang };
