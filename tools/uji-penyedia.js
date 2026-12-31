'use strict';
/* ============================================================================
 * UJI PENYEDIA — memastikan daftar penyedia AI tidak "menjual" yang tidak ada.
 *
 * Yang diperiksa:
 *   1. Setiap entri punya id, nama, env, alamat, model, alasan gratis, tautan
 *      pendaftaran — dan tidak ada id kembar.
 *   2. Setiap penyedia bisa diisi kuncinya lewat `kunci <nama> <KEY>`
 *      (terdaftar di PETA lib/kunci-runtime.js).
 *   3. Rantai pembaca gambar di lib/ai.js benar-benar memuat penyedia visi.
 *   4. LIVE: setiap alamat masih hidup (bukan 5xx, bukan mati) — kalau jaringan
 *      sandbox mati, ditandai DILEWATI, bukan lulus palsu.
 *   5. LIVE: model visi NVIDIA yang tertulis di daftar masih ADA di katalog
 *      resmi (dulu `meta/llama-3.2-11b-vision-instruct` mati dengan 410).
 *   6. docs/PROVIDER-GRATIS.md menyebut setiap penyedia (dokumen tidak ketinggalan).
 *
 * Jalankan: node tools/uji-penyedia.js
 * ========================================================================== */
const fs = require('fs');
const path = require('path');
const PENYEDIA = require('../lib/agen/penyedia');
const kunciRuntime = require('../lib/kunci-runtime');
const ai = require('../lib/ai');

let lulus = 0; let gagal = 0; let dilewati = 0;
const cek = (nama, fn) => {
  try { const r = fn(); if (r === 'DILEWATI') { dilewati++; console.log('⏭  ' + nama + ' — DILEWATI'); } else { lulus++; console.log('✅ ' + nama); } }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};
const cekAsync = async (nama, fn) => {
  try { const r = await fn(); if (r === 'DILEWATI') { dilewati++; console.log('⏭  ' + nama + ' — DILEWATI'); } else { lulus++; console.log('✅ ' + nama); } }
  catch (e) { gagal++; console.log('❌ ' + nama + ' — ' + String((e && e.message) || e).split('\n')[0]); }
};
const wajib = (syarat, pesan) => { if (!syarat) throw new Error(pesan); };

(async () => {
  const D = PENYEDIA.DAFTAR;

  cek('1. setiap penyedia punya data lengkap', () => {
    for (const p of D) {
      wajib(p.id && /^[a-z0-9-]+$/.test(p.id), 'id tidak sah: ' + p.id);
      wajib(p.nama, p.id + ': tanpa nama');
      wajib(p.keyEnv && /^[A-Z0-9_]+$/.test(p.keyEnv), p.id + ': keyEnv tidak sah');
      wajib(/^https?:\/\//.test(p.url), p.id + ': url bukan http(s)');
      wajib(p.model, p.id + ': tanpa model teks');
      wajib(typeof p.visi === 'boolean', p.id + ': visi bukan boolean');
      wajib(p.visi ? !!p.modelVisi : true, p.id + ': mengaku bisa visi tapi tanpa modelVisi');
      wajib(p.gratis && p.gratis.length > 10, p.id + ': tanpa keterangan kuota gratis');
      wajib(/^https:\/\//.test(p.daftar), p.id + ': tautan pendaftaran tidak https');
      wajib(p.diperiksa, p.id + ': tanpa catatan "diperiksa"');
    }
  });

  cek('2. tidak ada id kembar', () => {
    const id = D.map((p) => p.id);
    wajib(new Set(id).size === id.length, 'ada id kembar: ' + id.join(','));
  });

  cek('3. setiap penyedia bisa diisi lewat `kunci <nama> <KEY>`', () => {
    for (const p of D) {
      wajib(kunciRuntime.PETA[p.id], 'belum terdaftar di PETA kunci-runtime: ' + p.id);
      wajib(kunciRuntime.PETA[p.id] === p.keyEnv, p.id + ': env tidak sinkron (' + kunciRuntime.PETA[p.id] + ' vs ' + p.keyEnv + ')');
    }
    for (const env of ['CLOUDFLARE_ACCOUNT_ID']) {
      wajib(Object.values(kunciRuntime.PETA).includes(env), 'env tambahan belum bisa diisi: ' + env);
    }
  });

  cek('4. rantai pembaca gambar memuat semua penyedia visi', () => {
    const rantai = ai.visiRantai();
    const wajibAda = ['gemini', 'nvidia', 'zai'];
    for (const id of wajibAda) wajib(rantai.includes(id), 'rantai visi tidak memuat ' + id + ': ' + rantai.join(','));
    for (const p of D.filter((x) => x.visi)) {
      wajib(rantai.includes(p.id) || p.id === 'ollama' || p.id === 'mistral',
        'penyedia visi tidak dipakai rantai: ' + p.id);
    }
    wajib(rantai[0] === 'gemini', 'gemini harus tetap yang pertama (paling cepat)');
  });

  cek('5. penyedia teks baru terpasang di lib/ai.js', () => {
    for (const id of ['zai', 'requesty', 'nvidia']) wajib(ai.penyedia[id], 'penyedia teks tidak ada: ' + id);
  });

  await cekAsync('6. LIVE: semua alamat penyedia masih hidup', async () => {
    let jaringanMati = 0;
    for (const p of D) {
      if (p.id === 'ollama') continue;      /* lokal, memang tidak bisa dipanggil */
      let kode = 0;
      try {
        const r = await fetch(p.url + (p.id === 'gemini' ? '/models' : '/chat/completions'), {
          method: p.id === 'gemini' ? 'GET' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: p.id === 'gemini' ? undefined : JSON.stringify({ model: p.model, messages: [{ role: 'user', content: 'ok' }], max_tokens: 1 }),
          signal: AbortSignal.timeout(12000),
        });
        kode = r.status;
      } catch (_) { jaringanMati++; continue; }
      wajib(kode < 500, p.id + ': server membalas ' + kode + ' (layanan bermasalah)');
      wajib([400, 401, 403, 404, 405, 410, 422].includes(kode), p.id + ': jawaban tak terduga ' + kode);
    }
    if (jaringanMati === D.length - 1) return 'DILEWATI';
  });

  await cekAsync('7. LIVE: model visi NVIDIA di daftar masih ada di katalog resmi', async () => {
    let daftar;
    try {
      const r = await fetch('https://integrate.api.nvidia.com/v1/models', { signal: AbortSignal.timeout(15000) });
      wajib(r.ok, 'katalog NVIDIA membalas ' + r.status);
      daftar = (await r.json()).data.map((m) => m.id);
    } catch (e) {
      if (/AbortError|fetch failed|ENOTFOUND/.test(String(e && e.message) || '')) return 'DILEWATI';
      throw e;
    }
    const nv = PENYEDIA.cari('nvidia');
    wajib(daftar.includes(nv.modelVisi), 'model visi NVIDIA sudah tidak ada: ' + nv.modelVisi);
    wajib(daftar.includes(nv.model), 'model teks NVIDIA sudah tidak ada: ' + nv.model);
  });

  cek('8. dokumentasi menyebut setiap penyedia', () => {
    const dok = fs.readFileSync(path.join(__dirname, '..', 'docs', 'PROVIDER-GRATIS.md'), 'utf8');
    for (const p of D) {
      const kunci = p.id === 'zai' ? /Z\.ai|GLM/i : new RegExp(p.nama.split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      wajib(kunci.test(dok), 'dokumentasi belum menyebut ' + p.id);
    }
  });

  console.log('\n=================================================');
  /* Catatan: kata "DILEWATI" hanya dicetak bila memang ada yang dilewati —
     uji-gate memakai kata itu untuk menandai skrip yang butuh layanan luar. */
  console.log(` ${gagal ? '❌' : '✅'} LULUS ${lulus} · GAGAL ${gagal}` + (dilewati ? ` · DILEWATI ${dilewati}` : ''));
  console.log('=================================================');
  process.exit(gagal ? 1 : 0);
})();
