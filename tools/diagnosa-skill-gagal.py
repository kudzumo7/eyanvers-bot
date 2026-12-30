#!/usr/bin/env python3
"""Diagnosa kenapa sebagian skill resmi gagal dipasang.

Jalankan dengan python milik Hermes:
    HERMES_HOME=~/.hermes GITHUB_TOKEN=... /path/venv/bin/python tools/diagnosa-skill-gagal.py

Membaca hermes-pack/hasil-pasang-skill.json (daftar yang gagal), lalu memanggil
resolver milik Hermes sendiri untuk menangkap ALASAN sebenarnya. Pesan Hermes di
CLI hanya "Could not fetch ... from any source" — alasannya ada di log warning:

  - "Rejected non-regular file in skill bundle: <path>"  → ada symlink/berkas aneh
  - "Referenced skill support file is missing: <path>"    → SKILL.md menunjuk berkas
                                                             yang tidak ada di repo
  - rate limit GitHub, dll.

Hasil ditulis kembali ke hermes-pack/hasil-pasang-skill.json (kunci: sebab_asli).
"""
import io
import json
import logging
import os
import sys
import contextlib

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BERKAS = os.path.join(AKAR, 'hermes-pack', 'hasil-pasang-skill.json')

from tools.skills_hub import GitHubAuth, create_source_router          # noqa: E402
from hermes_cli.skills_hub import _resolve_source_meta_and_bundle     # noqa: E402


def tebak(teks):
    if 'Rejected non-regular file' in teks:
        return 'bundel ditolak: berisi symlink/berkas non-reguler'
    if 'Referenced skill support file is missing' in teks:
        return 'SKILL.md menunjuk berkas pendukung yang tidak ada di repo'
    if 'rate limit' in teks.lower():
        return 'kena batas GitHub'
    if 'not found' in teks.lower() or '404' in teks:
        return 'berkas tidak ditemukan di repo sumber'
    return ''


def main():
    if not os.path.exists(BERKAS):
        print('belum ada hasil-pasang-skill.json — jalankan tools/uji-pasang-skill.js dulu')
        return 2
    data = json.load(open(BERKAS))
    gagal = data.get('yang_gagal') or []
    if not gagal:
        print('tidak ada skill gagal yang perlu didiagnosa')
        return 0

    # Pesan "Rejected non-regular file" / "Referenced ... is missing" keluar lewat
    # modul logging di tools/skills_hub.py, bukan print — jadi handler sementara
    # dipasang di sini supaya alasan aslinya tertangkap.
    rekam = []
    # modul logging di Hermes memakai logger khusus (propagate bisa mati), jadi
    # semua level WARNING+ dibajak di tingkat kelas, bukan lewat handler root.
    asli_warning = logging.Logger.warning
    asli_error = logging.Logger.error

    def warning_bajak(self, msg, *a, **kw):
        try:
            rekam.append(str(msg) % a if a else str(msg))
        except Exception:                              # noqa: BLE001
            rekam.append(str(msg))
        return asli_warning(self, msg, *a, **kw)

    def error_bajak(self, msg, *a, **kw):
        try:
            rekam.append(str(msg) % a if a else str(msg))
        except Exception:                              # noqa: BLE001
            rekam.append(str(msg))
        return asli_error(self, msg, *a, **kw)

    logging.Logger.warning = warning_bajak
    logging.Logger.error = error_bajak

    auth = GitHubAuth()
    sumber = create_source_router(auth)
    print('=' * 70)
    print(f' DIAGNOSA {len(gagal)} SKILL YANG GAGAL DIPASANG')
    print('=' * 70)

    for entri in gagal:
        buf = io.StringIO()
        try:
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                meta, bundle, _ = _resolve_source_meta_and_bundle(entri['id'], sumber)
        except Exception as e:                       # noqa: BLE001
            meta, bundle = None, None
            buf.write(str(e))
        teks = buf.getvalue() + '\n' + '\n'.join(rekam)
        rekam.clear()
        alasan = tebak(teks)
        baris_temuan = [b.strip() for b in teks.splitlines()
                        if 'Rejected' in b or 'missing' in b or 'rate limit' in b.lower()]
        entri['sebab_asli'] = alasan or ('tidak bisa diambil (sebab tidak dilaporkan)' if not bundle else '')
        entri['temuan_upstream'] = baris_temuan[:3]
        tanda = '✓' if bundle else '✗'
        print(f"{tanda} {entri['id']}")
        if entri['sebab_asli']:
            print(f"    sebab: {entri['sebab_asli']}")
        for t in baris_temuan[:2]:
            print(f"    bukti: {t}")

    data['diagnosa'] = {
        'dijalankan': __import__('datetime').datetime.now().isoformat(timespec='seconds'),
        'jumlah': len(gagal),
        'bisa_dipasang_sekarang': sum(1 for g in gagal if g.get('sebab_asli') == ''),
    }
    json.dump(data, open(BERKAS, 'w'), indent=1, ensure_ascii=False)
    print('=' * 70)
    logging.Logger.warning = asli_warning
    logging.Logger.error = asli_error
    print(f" ringkasan sebab ditulis ke {os.path.relpath(BERKAS, AKAR)}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
