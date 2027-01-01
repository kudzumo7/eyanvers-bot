'use strict';
/* ============================================================================
 * PERINTAH PEMILIK — hal-hal yang dulu WAJIB lewat dashboard hosting.
 *
 * Kenapa ada: mengisi GEMINI_API_KEY dan sandi panel di Railway harus membuka
 * halaman Variables (butuh login Railway). Kalau lupa sandinya, pemilik tidak
 * bisa masuk ke panel maupun avatar sama sekali. Perintah ini memberi jalan
 * dari WhatsApp — kanal yang pasti sudah terhubung.
 *
 * HANYA untuk owner, HANYA di chat pribadi (bukan grup), dan tidak pernah
 * membalas isi kunci secara utuh (selalu tersamar).
 *
 *   kunci                     → daftar kunci: terisi / belum, dari mana
 *   kunci gemini <KEY>        → simpan kunci pembaca gambar (Gemini)
 *   kunci groq|openrouter <K> → simpan kunci penyedia lain
 *   hapus kunci gemini        → buang kunci yang disimpan lewat WhatsApp
 *   uji kunci                 → panggil Gemini sungguhan, laporkan hasilnya
 *   sandi <SANDI-BARU>        → ganti sandi panel/avatar (login web)
 *   login                     → tautan sekali-pakai untuk masuk panel/avatar
 * ========================================================================== */
const kunci = require('./kunci-runtime');
const penyedia = require('./agen/penyedia');

const $aliasAkun = () => 'cf-akun';

function alamatPanel() {
  const kandidat = [
    process.env.PANEL_URL,
    process.env.PUBLIC_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN && 'https://' + String(process.env.RAILWAY_PUBLIC_DOMAIN).replace(/^https?:\/\//, ''),
    process.env.WEB_URL,
    process.env.MINI_BASE_URL,
  ].filter(Boolean);
  return kandidat.length ? String(kandidat[0]).replace(/\/+$/, '') : '';
}

/* Ringkasan kunci dalam bahasa manusia, tanpa membocorkan isi. */
function teksStatus() {
  const s = kunci.status();
  const baris = penyedia.DAFTAR.map((p) => {
    const k = s.kunci[p.id] || {};
    const tanda = k.terisi ? '✅' : '❌';
    const dari = k.terisi ? ' (' + k.dari + ' ' + k.samar + ')' : '';
    const mata = p.visi ? ' 👁' : '';
    return tanda + ' *' + p.id + '*' + mata + ' — ' + p.nama + dari;
  });
  /* kunci tambahan (mis. account id Cloudflare) tetap ditampilkan */
  for (const [nama, k] of Object.entries(s.kunci)) {
    if (penyedia.cari(nama) || nama === $aliasAkun()) continue;
    baris.push((k.terisi ? '✅' : '❌') + ' ' + nama + (k.terisi ? ' (' + k.samar + ')' : ''));
  }
  const panel = s.panel;
  const masuk = panel.loginAktif
    ? 'Login web: aktif · user *' + panel.user + '* · sandi dari ' + (panel.sandiDari || 'env')
    : 'Login web: belum diatur (panel terbuka)';
  return [
    '*KUNCI & LOGIN*',
    ...baris,
    masuk,
    '',
    '👁 = bisa membaca gambar. Isi: `kunci <nama> <KEY>`',
    'Uji semuanya: `uji kunci` · Lupa sandi web: `sandi <sandi-baru>` lalu `login`.',
    'Kunci gratis (bukan kunci orang lain): lihat docs/PROVIDER-GRATIS.md',
  ].join('\n');
}

/**
 * tangani({ teks, pribadi, kirim }) → true bila pesan ini sudah dijawab.
 * `pribadi` = chat pribadi dengan owner (bukan grup).
 */
async function tangani({ teks, pribadi, kirim }) {
  if (!pribadi) return false;
  const t = String(teks || '').trim();
  const cocok = /^[.!#/]?(kunci|apikey|api-key|sandi|password|pass|login|masuk|web|panel|kelola)\b/i.exec(t);
  if (!cocok) return false;

  const sisa = t.replace(/^[.!#/]?/i, '').trim();
  const bagian = sisa.split(/\s+/);
  const kata = String(bagian[0] || '').toLowerCase();
  const balas = (x) => kirim.teks(x);

  /* ---- kunci [nama] [nilai] ---- */
  if (['kunci', 'apikey', 'api-key'].includes(kata)) {
    if (bagian.length === 1) { await balas(teksStatus()); return true; }
    if (String(bagian[1]).toLowerCase() === 'uji') {
      await balas('Menguji semua kunci yang terpasang… (bisa 10-20 dtk)');
      const hasil = await kunci.ujiSemua();
      if (!hasil.length) { await balas('Belum ada kunci sama sekali. Isi: `kunci gemini <KEY>`'); return true; }
      await balas(['*HASIL UJI KUNCI*', ...hasil.map((h) => (h.ok ? '✅ ' : '❌ ') + h.id + ' — ' + h.alasan)].join('\n'));
      return true;
    }
    const nama = String(bagian[1] || '').toLowerCase();
    const nilai = bagian.slice(2).join(' ').trim();
    if (!nilai) {
      const contoh = penyedia.DAFTAR.map((p) => p.id).join(', ');
      await balas('Format: `kunci <nama> <KEY>`\nNama yang dikenal: ' + contoh + '\nContoh: `kunci zai <KEY>` · `kunci cf-akun <ACCOUNT_ID>`');
      return true;
    }
    const hasil = kunci.simpanKunci(nama, nilai);
    if (!hasil.ok) { await balas('❌ ' + hasil.alasan); return true; }
    let lanjut = '✅ Kunci *' + nama + '* tersimpan (' + hasil.samar + ').\nBerlaku sekarang juga — tidak perlu deploy ulang.';
    if (nama === 'gemini') {
      const uji = await kunci.ujiGemini(nilai);
      lanjut += uji.ok ? '\n✅ Diuji langsung: ' + uji.alasan + '.' : '\n⚠️ Diuji: ' + uji.alasan + ' — simpan tetap, tapi periksa kuncinya.';
    }
    await balas(lanjut + '\nSekarang kirim ulang foto/videonya.');
    return true;
  }

  /* ---- hapus kunci <nama> ---- */
  if (kata === 'hapus' && /^(kunci|apikey)$/i.test(String(bagian[1] || ''))) {
    const hasil = kunci.hapusKunci(String(bagian[2] || ''));
    await balas(hasil.ok ? '✅ Kunci ' + bagian[2] + ' dihapus (kembali memakai env hosting).' : '❌ ' + hasil.alasan);
    return true;
  }

  /* ---- sandi <baru> ---- */
  if (['sandi', 'password', 'pass'].includes(kata)) {
    if (bagian.length < 2) {
      await balas('Format: `sandi <sandi-baru>` (minimal 6 karakter). Berlaku untuk login panel & avatar.');
      return true;
    }
    const hasil = kunci.simpanSandi(bagian.slice(1).join(' '));
    if (!hasil.ok) { await balas('❌ ' + hasil.alasan); return true; }
    await balas('✅ Sandi panel diganti. User: *' + hasil.user + '*\nMasuk lewat tautan ini: `login`');
    return true;
  }

  /* ---- login / web / panel / masuk [vtuber|avatar] ----
     Tautannya sekali pakai, jadi SATU perintah = SATU halaman tujuan.
     `login vtuber` langsung mendarat di halaman Yume & Sora, `login avatar`
     di avatar 3D, tanpa argumen → panel. Dulu tautannya selalu mendarat di
     panel, jadi orang harus mencari menu avatar sendiri setelah masuk. */
  const dasar = alamatPanel();
  const tujuanKata = String(bagian[1] || '').toLowerCase();
  const tujuan = tujuanKata === 'vtuber' ? '/vtuber'
    : (tujuanKata === 'avatar' || tujuanKata === '3d') ? '/avatar'
    : '/';
  const { token, menit } = kunci.buatSekali(10);
  const tautan = dasar
    ? dasar + '/masuk?token=' + encodeURIComponent(token) + (tujuan === '/' ? '' : '&ke=' + encodeURIComponent(tujuan))
    : '';
  const baris = [
    '*MASUK ' + (tujuan === '/vtuber' ? 'VTUBER' : tujuan === '/avatar' ? 'AVATAR 3D' : 'PANEL') + '*',
    tautan || '_(alamat panel belum diketahui — set `PANEL_URL` di hosting)_',
    'Berlaku *' + menit + ' menit*, sekali pakai. Sesudah itu browser kamu tetap masuk 12 jam.',
    '',
    'Mau halaman lain: `login panel` · `login vtuber` · `login avatar`',
    'Sandi tetap bisa dipakai manual: `sandi <sandi-baru>`.',
  ].filter(Boolean);
  await balas(baris.join('\n'));
  return true;
}

module.exports = { tangani, teksStatus, alamatPanel };
