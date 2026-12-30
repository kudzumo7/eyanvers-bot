'use strict';
/* Panel pairing versi DEMO — supaya bisa dilihat tampilannya tanpa bot sungguhan.
   Kode yang muncul di sini BUKAN kode asli WhatsApp. */
const path = require('path');
const cfg = require(path.join(__dirname, '..', 'config.js'));
const { start } = require(path.join(__dirname, '..', 'lib', 'statuspage'));

const state = {
  connected: false,
  code: '',
  codeAt: 0,
  number: cfg.pairingNumber,
  busy: false,
  error: 'Ini panel DEMO — kode di bawah hanya contoh, bukan kode asli WhatsApp.',
  magick: true,
};
const port = Number(process.env.DEMO_PORT || 8080);

start({
  port,
  state: () => state,
  requestCode: async () => {
    state.busy = true;
    await new Promise((r) => setTimeout(r, 600));
    state.code = 'DEMO-1234';
    state.codeAt = Date.now();
    state.busy = false;
    state.error = 'Demo: kode asli hanya muncul di bot Anda sendiri.';
  },
});
console.log(`Panel DEMO: http://localhost:${port}`);
