# Katalog Plugin Hermes (bawaan / bundled)

Diambil dari `hermes plugins list --json` pada Hermes 0.19.0 — **82 plugin**.

Semua plugin di bawah **sudah terpasang** di setiap instalasi Hermes (sumber: `bundled`).
Tidak ada yang perlu `hermes plugins install`. Status awalnya **not enabled**,
jadi cukup diaktifkan:

```bash
hermes plugins list            # lihat semua + status
hermes plugins enable <nama>   # aktifkan (berlaku sesi berikutnya)
hermes plugins disable <nama>  # matikan tanpa menghapus
```

⚠️ Plugin berjalan dengan hak akses Hermes (termasuk tool terminal). Aktifkan seperlunya.
Plugin bertanda ⚠️ butuh kunci API/akun; yang ✅ bisa langsung dipakai.

## browser (3)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `browser-browser-use` | belum aktif | ⚠️ BROWSER_USE_API_KEY | Browser Use (https://browser-use.com) cloud browser backend. Supports both direct BROWSER_USE_API_KEY and the  |
| `browser-browserbase` | belum aktif | ⚠️ BROWSERBASE_API_KEY, BROWSERBASE_PROJECT_ID | Browserbase (https://browserbase.com) cloud browser backend. Requires BROWSERBASE_API_KEY + BROWSERBASE_PROJEC |
| `browser-firecrawl` | belum aktif | ⚠️ FIRECRAWL_API_KEY | Firecrawl (https://firecrawl.dev) cloud browser backend. Requires FIRECRAWL_API_KEY. Distinct from the firecra |

## lainnya (10)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `chronos` | belum aktif | ✅ tanpa kunci | Chronos — NAS-mediated managed cron provider for scale-to-zero hosted agents. Delegates the "wake me at time T |
| `disk-cleanup` **← disarankan** | belum aktif | ✅ tanpa kunci | Auto-track and clean up ephemeral files (test scripts, temp outputs, cron logs) created during Hermes sessions |
| `google_meet` | belum aktif | ✅ tanpa kunci | Join a Google Meet call, transcribe live captions, speak in realtime, and follow up afterwards. v1 transcribe- |
| `krea` | belum aktif | ⚠️ KREA_API_KEY | Krea image generation backend (Krea 2 Large + Medium + Medium Turbo foundation models). Direct KREA_API_KEY or |
| `openai-codex` | belum aktif | ⚠️ kunci/akun | OpenAI image generation backed by ChatGPT/Codex OAuth (gpt-image-2 via the Responses image_generation tool). S |
| `langfuse` | belum aktif | ✅ tanpa kunci | Optional Langfuse observability for Hermes — traces conversations, LLM calls, and tool usage. Opt-in via `herm |
| `nemo_relay` | belum aktif | ✅ tanpa kunci | Optional NeMo Relay observability for Hermes. Opt in with `hermes plugins enable observability/nemo_relay`; HE |
| `security-guidance` **← disarankan** | belum aktif | ✅ tanpa kunci | Append security warnings to file-write tool results when the new content contains known-dangerous patterns (pi |
| `spotify` | belum aktif | ⚠️ kunci/akun | Native Spotify integration — 7 tools (playback, devices, queue, search, playlists, albums, library) using Spot |
| `teams_pipeline` | belum aktif | ✅ tanpa kunci | Microsoft Teams meeting pipeline plugin with durable runtime state and operator CLI flows for Graph-backed tra |

## dashboard (4)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `basic` | belum aktif | ⚠️ kunci/akun | Dashboard auth provider — username/password (no OAuth IDP). A self-hosted 'just put a password on my dashboard |
| `drain` | belum aktif | ⚠️ HERMES_DASHBOARD_DRAIN_SECRET | Dashboard auth provider — non-interactive shared-bearer-secret for the gateway drain-control endpoint. The fir |
| `nous` | belum aktif | ⚠️ HERMES_DASHBOARD_OAUTH_CLIENT_ID, HERMES_DASHBOARD_PORTAL_URL | Dashboard auth provider — OAuth 2.0 (authorization-code + PKCE) against Nous Portal. Auto-activates when a cli |
| `self-hosted` | belum aktif | ⚠️ HERMES_DASHBOARD_OIDC_CLIENT_ID | Dashboard auth provider — generic self-hosted OpenID Connect (authorization-code + PKCE, public client). Works |

## provider (37)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `deepinfra` | belum aktif | ✅ tanpa kunci | DeepInfra image generation backend (FLUX, Qwen-Image, …) via OpenAI-compatible /v1/images/generations. Catalog |
| `fal` | belum aktif | ✅ tanpa kunci | FAL.ai image generation backend (flux-2-klein, flux-2-pro, nano-banana, gpt-image-1.5, recraft-v3, etc.). |
| `openai` | belum aktif | ✅ tanpa kunci | OpenAI image generation backend (gpt-image-2). Saves generated images to $HERMES_HOME/cache/images/. |
| `openrouter` | belum aktif | ✅ tanpa kunci | OpenRouter + Nous Portal image generation (chat-completions image output; reference-grounded). Text-to-image a |
| `xai` | belum aktif | ✅ tanpa kunci | xAI image generation backend (grok-imagine-image). Text-to-image. |
| `alibaba-provider` | belum aktif | ✅ tanpa kunci | Alibaba DashScope (international) |
| `alibaba-coding-plan-provider` | belum aktif | ✅ tanpa kunci | Alibaba Cloud Coding Plan |
| `anthropic-provider` | belum aktif | ✅ tanpa kunci | Anthropic (Claude) |
| `arcee-provider` | belum aktif | ✅ tanpa kunci | Arcee AI |
| `azure-foundry-provider` | belum aktif | ✅ tanpa kunci | Microsoft Foundry |
| `bedrock-provider` | belum aktif | ✅ tanpa kunci | AWS Bedrock |
| `copilot-provider` | belum aktif | ✅ tanpa kunci | GitHub Copilot |
| `copilot-acp-provider` | belum aktif | ✅ tanpa kunci | GitHub Copilot via ACP subprocess |
| `custom-provider` | belum aktif | ✅ tanpa kunci | Custom / Ollama / local OpenAI-compatible endpoint |
| `deepinfra-provider` | belum aktif | ✅ tanpa kunci | DeepInfra — 100+ open models, pay-per-use |
| `deepseek-provider` | belum aktif | ✅ tanpa kunci | DeepSeek |
| `fireworks-provider` | belum aktif | ✅ tanpa kunci | Fireworks AI — fast inference for open and proprietary models |
| `gemini-provider` | belum aktif | ⚠️ kunci/akun | Google Gemini (API key + Cloud Code OAuth) |
| `gmi-provider` | belum aktif | ✅ tanpa kunci | GMI Cloud |
| `huggingface-provider` | belum aktif | ✅ tanpa kunci | HuggingFace Inference Providers |
| `kilocode-provider` | belum aktif | ✅ tanpa kunci | Kilo Code |
| `kimi-coding-provider` | belum aktif | ✅ tanpa kunci | Moonshot Kimi Coding (global + China) |
| `minimax-provider` | belum aktif | ⚠️ kunci/akun | MiniMax M-series (global + China + OAuth) |
| `nous-provider` | belum aktif | ✅ tanpa kunci | Nous Research Portal |
| `novita-provider` | belum aktif | ✅ tanpa kunci | NovitaAI AI-native cloud for builders and agents |
| `nvidia-provider` | belum aktif | ✅ tanpa kunci | NVIDIA NIM |
| `ollama-cloud-provider` | belum aktif | ✅ tanpa kunci | Ollama Cloud |
| `openai-codex-provider` | belum aktif | ✅ tanpa kunci | OpenAI Codex (Responses API) |
| `opencode-zen-provider` | belum aktif | ✅ tanpa kunci | OpenCode (Zen + Go) |
| `openrouter-provider` | belum aktif | ✅ tanpa kunci | OpenRouter aggregator |
| `qwen-oauth-provider` | belum aktif | ⚠️ kunci/akun | Qwen Portal (OAuth) |
| `stepfun-provider` | belum aktif | ✅ tanpa kunci | StepFun Step Plan |
| `upstage-provider` | belum aktif | ✅ tanpa kunci | Upstage (Solar API) |
| `vertex-provider` | belum aktif | ⚠️ kunci/akun | Google Vertex AI (Gemini via OpenAI-compatible endpoint, OAuth2) |
| `xai-provider` | belum aktif | ✅ tanpa kunci | xAI Grok (Responses API) |
| `xiaomi-provider` | belum aktif | ✅ tanpa kunci | Xiaomi MiMo |
| `zai-provider` | belum aktif | ✅ tanpa kunci | Z.AI / GLM |

## platform (20)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `dingtalk-platform` | belum aktif | ✅ tanpa kunci | DingTalk gateway adapter for Hermes Agent. Connects to DingTalk via the dingtalk-stream SDK (Stream Mode) and  |
| `discord-platform` | belum aktif | ✅ tanpa kunci | Discord gateway adapter for Hermes Agent. Connects to Discord via the discord.py library and relays messages b |
| `email-platform` | belum aktif | ✅ tanpa kunci | Email gateway adapter for Hermes Agent. Polls an IMAP mailbox for inbound messages and replies over SMTP, rela |
| `feishu-platform` | belum aktif | ✅ tanpa kunci | Feishu / Lark gateway adapter for Hermes Agent. Connects to Feishu (China) or Lark (International) via the off |
| `google_chat-platform` | belum aktif | ⚠️ kunci/akun | Google Chat gateway adapter for Hermes Agent. Connects through authenticated HTTP callbacks or an optional Clo |
| `homeassistant-platform` | belum aktif | ✅ tanpa kunci | Home Assistant gateway adapter for Hermes Agent. Subscribes to HA's WebSocket event bus and forwards state-cha |
| `irc-platform` | belum aktif | ✅ tanpa kunci | IRC gateway adapter for Hermes Agent. Connects to an IRC server and relays messages between an IRC channel (or |
| `line-platform` | belum aktif | ✅ tanpa kunci | LINE Messaging API gateway adapter for Hermes Agent. Runs an aiohttp webhook server that receives LINE webhook |
| `matrix-platform` | belum aktif | ✅ tanpa kunci | Matrix gateway adapter for Hermes Agent. Connects to a Matrix homeserver via mautrix (with optional E2EE) and  |
| `mattermost-platform` | belum aktif | ✅ tanpa kunci | Mattermost gateway adapter for Hermes Agent. Connects to a self-hosted or cloud Mattermost instance via the v4 |
| `ntfy-platform` | belum aktif | ✅ tanpa kunci | ntfy push-notification gateway adapter for Hermes Agent. Subscribes to a topic on ntfy.sh or any self-hosted n |
| `photon-platform` | belum aktif | ⚠️ PHOTON_PROJECT_ID, PHOTON_PROJECT_SECRET | Photon Spectrum gateway adapter for Hermes Agent. Connects to iMessage (and other Spectrum interfaces) through |
| `raft-platform` | belum aktif | ✅ tanpa kunci | Raft gateway adapter for Hermes Agent. Connects to a Raft workspace as an external agent via a local wake-chan |
| `simplex-platform` | belum aktif | ✅ tanpa kunci | SimpleX Chat gateway adapter for Hermes Agent. Connects to a local simplex-chat daemon via WebSocket and relay |
| `slack-platform` | belum aktif | ✅ tanpa kunci | Slack gateway adapter for Hermes Agent. Connects to Slack via slack-bolt in Socket Mode and relays messages be |
| `sms-platform` | belum aktif | ✅ tanpa kunci | SMS gateway adapter for Hermes Agent via Twilio. Sends and receives SMS through the Twilio REST API + inbound  |
| `teams-platform` | belum aktif | ✅ tanpa kunci | Microsoft Teams gateway adapter for Hermes Agent. Connects to Microsoft Teams via the Bot Framework and relays |
| `telegram-platform` | belum aktif | ✅ tanpa kunci | Telegram gateway adapter for Hermes Agent. Connects to Telegram via python-telegram-bot and relays messages be |
| `wecom-platform` | belum aktif | ✅ tanpa kunci | WeCom / Enterprise WeChat gateway adapter for Hermes Agent. Registers two platforms: ``wecom`` (Smart Robot ov |
| `whatsapp-platform` **← disarankan** | belum aktif | ✅ tanpa kunci | WhatsApp gateway adapter for Hermes Agent. Connects to WhatsApp via a local Node.js bridge (WhatsApp Web clien |

## web (8)

| Plugin | Status | Butuh | Keterangan |
|---|---|---|---|
| `web-brave-free` | belum aktif | ⚠️ BRAVE_SEARCH_API_KEY | Brave Search (free tier) — web search via Brave's Data-for-Search API. Requires BRAVE_SEARCH_API_KEY (free sig |
| `web-ddgs` **← disarankan** | belum aktif | ✅ tanpa kunci | DuckDuckGo web search via the ddgs Python package — no API key required. Install with `pip install ddgs`. |
| `web-exa` | belum aktif | ⚠️ EXA_API_KEY | Exa web search and content extraction. Requires EXA_API_KEY — sign up at https://exa.ai. |
| `web-firecrawl` | belum aktif | ⚠️ FIRECRAWL_API_KEY, FIRECRAWL_API_URL, FIRECRAWL_GATEWAY_URL | Firecrawl web search + content extraction. Supports direct API and Nous-hosted tool-gateway routing for subscr |
| `web-parallel` | belum aktif | ⚠️ PARALLEL_API_KEY | Parallel.ai web search + content extraction. Search returns objective-tuned results; extract uses the async SD |
| `web-searxng` | belum aktif | ⚠️ SEARXNG_URL | SearXNG web search — free, self-hosted, privacy-respecting metasearch engine. Requires SEARXNG_URL pointing at |
| `web-tavily` | belum aktif | ⚠️ TAVILY_API_KEY | Tavily web search + content extraction + crawl. Search + extract are mainstream; crawl is unique to Tavily amo |
| `web-xai` | belum aktif | ⚠️ XAI_API_KEY | xAI Web Search — search the web via Grok's agentic web_search tool (Responses API). Requires xAI Grok OAuth (v |

## Aktifkan sekaligus (yang aman tanpa kunci)

```bash
hermes plugins enable web-ddgs
hermes plugins enable disk-cleanup
hermes plugins enable security-guidance
hermes plugins enable whatsapp-platform
```

Skrip siap pakai: `bash hermes-pack/pasang-plugin.sh` (memeriksa `hermes` ada lebih dulu).
