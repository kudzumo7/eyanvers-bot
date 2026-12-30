#!/usr/bin/env bash
# =============================================================================
#  PASANG HERMES AGENT DI UBUNTU / DEBIAN — satu perintah
#
#    bash hermes-pack/pasang-hermes-ubuntu.sh
#
#  Yang dilakukan (aman diulang, tidak merusak pemasangan lama):
#    1. memeriksa python3 + modul venv (kalau kurang, coba pasang lewat apt)
#    2. membuat virtualenv khusus Hermes di  $HERMES_DIR/venv
#    3. memasang paket `hermes-agent` (versi bisa dipilih: HERMES_VERSION)
#    4. memverifikasi dengan menjalankan `hermes --version` (bukan cuma "selesai")
#    5. menambahkan perintah `hermes` ke PATH di ~/.bashrc (sekali saja)
#    6. mencetak langkah berikutnya + cara pasang katalog skill
#
#  Opsi lewat variabel lingkungan:
#    HERMES_VERSION=0.19.0     versi yang dipasang (default: 0.19.0)
#    HERMES_DIR=$HOME/.hermes  lokasi pemasangan (venv + HERMES_HOME)
#    TANPA_APT=1               jangan menyentuh apt (kalau bukan root / offline)
#    TANPA_RC=1                jangan mengubah ~/.bashrc
#    PIPA=1                    pasang dari mirror yang lebih cepat (opsional)
#
#  Diuji di Debian 13 / Python 3.13 dan di sandbox repo ini (lihat
#  tools/uji-skrip-hermes.js — skrip ini benar-benar dijalankan, bukan hanya
#  diperiksa tulisannya).
# =============================================================================
set -euo pipefail

HIJAU=$'\033[32m'; KUNING=$'\033[33m'; MERAH=$'\033[31m'; BIRU=$'\033[36m'; TEBAL=$'\033[1m'; N=$'\033[0m'
info() { printf '%s\n' "${BIRU}[hermes]${N} $*"; }
ok()   { printf '%s\n' "${HIJAU}[ok]${N} $*"; }
warn() { printf '%s\n' "${KUNING}[perhatian]${N} $*"; }
gagal() { printf '%s\n' "${MERAH}[gagal]${N} $*" >&2; exit 1; }

VERSI="${HERMES_VERSION:-0.19.0}"
DIR="${HERMES_DIR:-$HOME/.hermes}"
VENV="$DIR/venv"
RC="${HOME}/.bashrc"

printf '%s\n' "${TEBAL}Pasang Hermes Agent — Ubuntu/Debian${N}"
printf '%s\n' "  versi   : $VERSI"
printf '%s\n' "  lokasi  : $DIR"
printf '%s\n' "  python  : $(python3 -V 2>&1 || echo 'tidak ada')"
printf '%s\n' ""

# ---------------------------------------------------------------- 1. python3
command -v python3 >/dev/null 2>&1 || gagal "python3 tidak ada. Pasang dulu: sudo apt install -y python3 python3-venv"
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3,9) else 1)' \
  || gagal "Python terlalu tua ($(python3 -V 2>&1)). Hermes butuh Python 3.9+."
ok "python3 $(python3 -V 2>&1 | awk '{print $2}')"

# modul venv kadang dipisah paketnya di Ubuntu/Debian
if ! python3 -c 'import venv' >/dev/null 2>&1; then
  warn "modul python3-venv tidak ada — mencoba memasang lewat apt"
  if [ "${TANPA_APT:-0}" = "1" ]; then
    gagal "TANPA_APT=1 tapi python3-venv tidak ada. Pasang manual: sudo apt install -y python3-venv"
  fi
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  $SUDO apt-get update -qq && $SUDO apt-get install -y -qq python3-venv \
    || gagal "gagal memasang python3-venv. Jalankan: sudo apt install -y python3-venv"
  ok "python3-venv terpasang"
fi

# ---------------------------------------------------------------- 2. venv
mkdir -p "$DIR"
BARU=0
if [ -x "$VENV/bin/python" ]; then
  info "virtualenv sudah ada — memakai yang lama (tidak dihapus)"
else
  info "membuat virtualenv di $VENV"
  python3 -m venv "$VENV" || gagal "gagal membuat virtualenv di $VENV"
  BARU=1
fi
ok "virtualenv siap"

# ---------------------------------------------------------------- 3. paket
info "memasang hermes-agent==$VERSI (butuh internet, sabar 1-3 menit)"
PIP_ARGS=(install --upgrade --quiet "hermes-agent==$VERSI")
"$VENV/bin/pip" "${PIP_ARGS[@]}" \
  || gagal "pip gagal memasang hermes-agent. Cek internet / proxy, lalu ulangi."

# ---------------------------------------------------------------- 4. verifikasi
# Verifikasi yang sebenarnya: jalankan perintahnya, jangan percaya "pip selesai".
BIN="$VENV/bin/hermes"
[ -x "$BIN" ] || gagal "pip selesai tanpa kesalahan, tapi $BIN tidak ada — pemasangan tidak sah."
KELUARAN="$("$BIN" --version 2>&1 | tail -3)" || gagal "perintah 'hermes --version' gagal dijalankan."
ok "hermes merespons: $(printf '%s' "$KELUARAN" | tr '\n' ' ' | cut -c1-80)"

# HERMES_HOME = tempat skill/konfigurasi agen disimpan
export HERMES_HOME="${HERMES_HOME:-$DIR/home}"
mkdir -p "$HERMES_HOME/skills"
ok "HERMES_HOME: $HERMES_HOME"

# ---------------------------------------------------------------- 5. PATH
if [ "${TANPA_RC:-0}" != "1" ]; then
  if ! grep -qs '>>> hermes-agent >>>' "$RC"; then
    {
      printf '\n# >>> hermes-agent >>> (dipasang oleh pasang-hermes-ubuntu.sh)\n'
      printf 'export HERMES_HOME="%s"\n' "$HERMES_HOME"
      printf 'export PATH="%s/bin:$PATH"\n' "$VENV"
    } >> "$RC"
    ok "PATH & HERMES_HOME ditambahkan ke $RC (berlaku di terminal baru)"
  else
    info "~/.bashrc sudah berisi baris Hermes — tidak ditambahkan dua kali"
  fi
fi

# ---------------------------------------------------------------- 6. ringkas
printf '%s\n' ""
printf '%s\n' "${TEBAL}${HIJAU}SELESAI — Hermes terpasang.${N}"
printf '%s\n' ""
printf '%s\n' "  Pakai sekarang (terminal ini juga, tanpa buka ulang):"
printf '%s\n' "    export HERMES_HOME=\"$HERMES_HOME\""
printf '%s\n' "    export PATH=\"$VENV/bin:\$PATH\""
printf '%s\n' ""
printf '%s\n' "  Cek:"
printf '%s\n' "    hermes --version"
printf '%s\n' "    hermes fallback list        # rantai cadangan saat API model limit"
printf '%s\n' ""
printf '%s\n' "  Pasang katalog skill (opsional, 43 skill bawaan):"
printf '%s\n' "    hermes skills list"
printf '%s\n' ""
printf '%s\n' "  Catatan penting:"
printf '%s\n' "    • Hermes TIDAK diperlukan agar bot WhatsApp tersambung."
printf '%s\n' "      Koneksi WA memakai sesi (MongoDB/folder), bukan Hermes."
printf '%s\n' "    • Bot tetap jalan tanpa Hermes karena ada rantai fallback"
printf '%s\n' "      (lihat hermes-pack/ALTERNATIF.md)."
if [ "$BARU" = "1" ]; then
  printf '%s\n' "    • Ini pemasangan baru; kalau sebelumnya ada Hermes di tempat lain,"
  printf '%s\n' "      yang dipakai sekarang adalah $VENV/bin/hermes."
fi
printf '%s\n' ""
