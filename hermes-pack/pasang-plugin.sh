#!/usr/bin/env bash
# Aktifkan plugin Gratis Hermes — JALANKAN DI MESIN ANDA.
# Semua plugin di sini sudah bundled (tidak perlu install), hanya perlu enable.
set -u
command -v hermes >/dev/null || { echo "hermes tidak ada di PATH"; exit 1; }
echo "== plugin terpasang (bundled) =="
hermes plugins list

echo "== aktifkan plugin yang aman tanpa kunci =="
hermes plugins enable web-ddgs || echo "gagal mengaktifkan web-ddgs"
hermes plugins enable disk-cleanup || echo "gagal mengaktifkan disk-cleanup"
hermes plugins enable security-guidance || echo "gagal mengaktifkan security-guidance"
hermes plugins enable whatsapp-platform || echo "gagal mengaktifkan whatsapp-platform"

echo "== plugin lain yang mungkin Anda butuhkan (butuh kunci/akun) =="
# hermes plugins enable browser-browser-use
# hermes plugins enable browser-browserbase
# hermes plugins enable browser-firecrawl
# hermes plugins enable basic
# hermes plugins enable drain
# hermes plugins enable nous
# hermes plugins enable self-hosted
# hermes plugins enable krea
# hermes plugins enable openai-codex
# hermes plugins enable gemini-provider
# hermes plugins enable minimax-provider
# hermes plugins enable qwen-oauth-provider
# hermes plugins enable vertex-provider
# hermes plugins enable google_chat-platform
# hermes plugins enable photon-platform
# hermes plugins enable spotify
# hermes plugins enable web-brave-free
# hermes plugins enable web-exa
# hermes plugins enable web-firecrawl
# hermes plugins enable web-parallel
# hermes plugins enable web-searxng
# hermes plugins enable web-tavily
# hermes plugins enable web-xai

echo "== selesai. plugin aktif berlaku pada sesi berikutnya =="
hermes plugins list --json >/dev/null 2>&1 && hermes plugins list | head -40
