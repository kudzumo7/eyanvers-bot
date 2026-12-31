/* ============================================================================
 * web/vendor-src/vtuber-mesin.js — pembungkus tipis untuk pustaka VTuber
 * pihak ketiga, lalu dibundel menjadi web/vendor/vtuber.min.js.
 *
 * Pustaka: @livliv-dev/player (livliv-dev/player di GitHub), lisensi Apache-2.0.
 * Bagian yang dipakai: BodyPlayer + PngBody — mode PNGTuber. Pustaka ini yang
 * mengurus napas, goyang badan, gelengan kepala, kedip, dan lompatan mengikuti
 * suara; halaman kita tidak lagi menulis animasi itu sendiri.
 *
 * Perintah bundel (lihat package.json → "vtuber:bangun"):
 *   npx esbuild web/vendor-src/vtuber-mesin.js --bundle --format=iife \
 *     --global-name=VTUBER_MESIN --minify --outfile=web/vendor/vtuber.min.js
 * ========================================================================== */
import { BodyPlayer } from '@livliv-dev/player/body';
import { PngBody } from '@livliv-dev/player/png';

/**
 * Membuat pemain PNGTuber di atas <canvas>.
 * @param {HTMLCanvasElement} kanvas
 * @returns {{muat:Function, tutupMata:Function, gerak:Function, angguk:Function, buang:Function}}
 */
function buat(kanvas) {
  /* JANGAN panggil pemain.start() di sini: pustaka memakai start() untuk
     memulai pemuatan (butuh callback). Memanggilnya lebih dulu merusak
     keadaan internal dan load() gagal dengan galat "signal of undefined". */
  const pemain = new BodyPlayer(kanvas, new PngBody());

  return {
    /* gambar: { closed, open, blink?, 'blink-open'? } — URL atau Blob */
    async muat(gambar) {
      /* pustaka ini men-destructure argumen kedua; tanpa {} ia melempar galat */
      await pemain.load(gambar, {});
      return true;
    },
    /* 0..1 — dipakai halaman saat suara berbunyi (kepala ikut melompat) */
    gerak(nilai) {
      try { pemain.params.mouthOpen = Math.max(0, Math.min(1, Number(nilai) || 0)); } catch (_) {}
    },
    /* gerakan kecil: nod | hop | shake | ... (nama milik pustaka) */
    angguk(nama) {
      try { pemain.act(nama || 'nod'); return true; } catch (_) { return false; }
    },
    tutupMata() {
      try { pemain.blink(); return true; } catch (_) { return false; }
    },
    buang() {
      try { pemain.dispose && pemain.dispose(); } catch (_) {}
    },
  };
}

export { buat };
