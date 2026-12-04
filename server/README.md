# Creative Combinator — backend (Python, FastAPI)

YouTube bilan server tomonidagi integratsiya: Google OAuth (refresh token serverda), videoni YouTube'ga yuklash,
uzun videodan ffmpeg bilan Shorts kesish va jadval bilan joylash (`publishAt`), statistika va daromadni har 6 soatda sinxronlash.

## Ishga tushirish

```bash
cd server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # qiymatlarni to'ldiring
uvicorn app.main:app --reload --port 8000
```

Docker: `docker build -t cc-api . && docker run -p 8000:8000 --env-file .env -v cc-data:/data cc-api`

Testlar: `python -m pytest -q`

## Google Cloud sozlash

1. Google Cloud Console → yangi loyiha → **YouTube Data API v3** va **YouTube Analytics API**ni yoqing.
2. OAuth consent screen: ilova nomi, domen, maxfiylik siyosati. Scope'lar:
   `youtube.upload`, `youtube.readonly`, `yt-analytics.readonly`, `yt-analytics-monetary.readonly`.
3. Credentials → OAuth client ID (Web). Redirect URI: `OAUTH_REDIRECT` qiymati.
4. Sezgir scope'lar uchun Google tekshiruvidan o'tish kerak (tekshiruvgacha 100 ta test foydalanuvchi).
5. Kvota: `videos.insert` alohida chelak — standart **kuniga 100 ta yuklash**; ko'proq kerak bo'lsa YouTube API audit formasi.

## API

| Metod | Yo'l | Vazifa |
|---|---|---|
| GET | `/health` | holat |
| GET | `/auth/google/start?return=…` | Google'ga yo'naltirish |
| GET | `/auth/google/callback` | token olish, kanallarni saqlash, sessiya cookie |
| GET | `/api/channels` | ulangan kanallar |
| GET | `/api/channels/{id}/snapshot[?fresh=1]` | videolar + 365 kunlik kunlik qator + daromad (platforma/tashqi ajratilgan) |
| POST | `/api/channels/{id}/sync` | majburiy sinxronlash |
| POST | `/api/channels/{id}/upload` | `multipart`: `meta` (snippet+status JSON), `file` |
| POST | `/api/channels/{id}/shorts` | `multipart`: `meta` (`clips`, `privacy`, `start`, `everyDays`; kanal andozasidan ixtiyoriy: `description`, `tags`, `categoryId`, `language`, `madeForKids`), `file` → ffmpeg 9:16 → yuklash |
| DELETE | `/api/channels/{id}` | kanalni uzish |
| GET/POST/PUT/DELETE | `/api/channels/{id}/yt/{resurs}` | Studio uchun YouTube Data API proksi (ruxsat ro'yxati: videos, playlists, playlistItems, commentThreads, comments, captions, videoCategories, channels) |
| POST | `/api/channels/{id}/thumbnail` | muqova (JPG/PNG, 2 MB gacha) |
| POST | `/api/channels/{id}/caption` | subtitr (.srt/.vtt) |

**Platforma va tashqi ko'rishlar.** Platforma orqali yuklangan har bir video ID `platform_uploads` jadvaliga yoziladi.
YouTube Analytics bu kesimni bermagani uchun kunlik ko'rish videolar yoshi va so'nish egri chizig'i bo'yicha taqsimlanadi (`metrics.platform_split`).

**Daromad.** `estimatedRevenue` faqat YPP'dagi kanal va `yt-analytics-monetary.readonly` ruxsati bilan keladi; bo'lmasa 403 → daromadsiz rejim
va "salohiyat" (1000 ko'rishga $1.1 uzun / $0.06 Shorts) hisoblanadi.


## AI montaj — Claude Code CLI

Foydalanuvchi oddiy video yuklaydi, montajni Claude o'zi qiladi.

```
video (bo'laklab yuklash, uzilsa davom etadi)
  → tahlil: ffprobe, pauzalar, sahna almashishi, kadr varaqlari, (ixtiyoriy) so'zma-so'z nutq matni
  → Claude CLI (`claude -p`, faqat Read/Write/Edit + Bash(ffmpeg/ffprobe)) — montaj rejasini yozadi: edl.json
  → professional render: kesish, reframe (9:16/4:5/1:1), zoom punch-in, sekin push-in, tezlik,
    crossfade/dip, rang (natural/warm/cool/cinematic/vivid/bw), shovqin tozalash, -14 LUFS,
    Shorts uslubidagi karaoke subtitr, hook yozuvi
  → eksport: output.mp4, timeline.fcpxml (DaVinci Resolve/FCP), timeline.edl (CMX3600), captions.srt
  → (ixtiyoriy) DaVinci Resolve Studio'da jonli yakunlash — Claude + Resolve MCP
```

Claude faqat "rejissyor": nimani, qayerdan, qanday kesishni hal qiladi. Render sinovdan o'tgan kodda — natija barqaror.
CLI topilmasa yoki edl.json yaroqsiz bo'lsa — avtomatik montaj (pauzalarni kesish / eng zich bo'lak).

### O'rnatish (server administratori, bir marta)

```bash
curl -fsSL https://claude.ai/install.sh | bash   # Claude CLI (Node shart emas)
claude --version
pip install faster-whisper                       # ixtiyoriy: subtitr va nutq bo'yicha aniqroq kesish (WHISPER_MODEL=small)
```

Serverga hech qanday Claude login/token kerak emas — har bir foydalanuvchi o'z kalitini saytda ulaydi (pastga qarang).

Windows'da `claude.cmd` avtomatik topiladi; topilmasa `CLAUDE_BIN` ga to'liq yo'lni yozing.

### DaVinci Resolve

- **Bepul va Studio**: natijadagi `timeline.fcpxml` → DaVinci: *File → Import → Timeline*. Manba video shu kompyuterda bo'lishi kerak.
- **Jonli boshqaruv (faqat Studio)**: Blackmagic tashqi skriptlashni Studio'da qoldirgan (21.1 dan bepulda Python skript yo'q).
  Resolve MCP serverini o'rnating (masalan, `samuelgursky/davinci-resolve-mcp`), Resolve'da *Preferences → General → External scripting: Local*,
  so'ng `RESOLVE_MCP_CONFIG=/yo'l/resolve-mcp.json` (Claude `--mcp-config` formati, `{"mcpServers": {...}}`).
  "Claude + DaVinci Resolve Studio" tanlansa: Claude timeline'ni Resolve'ga import qiladi, rang beradi, subtitr qo'yadi va Resolve'da render qiladi.
  Bu bosqich muvaffaqiyatsiz bo'lsa — ffmpeg natijasi qoladi.

### API

| Metod | Yo'l | Vazifa |
|---|---|---|
| POST | `/auth/guest` | Google'siz mehmon sessiyasi |
| POST | `/api/media` | `{filename,size,type}` → `{id, chunkSize}` |
| PUT | `/api/media/{id}?offset=N` | bo'lak (xom baytlar); noto'g'ri offset → 409 `{received}` |
| GET | `/api/media/{id}` | qancha yuklangani (davom ettirish uchun) |
| POST | `/api/media/{id}/complete` | ffprobe → davomiylik, o'lcham |
| GET | `/api/claude/status` | CLI versiyasi, kirish turi, whisper, ffmpeg, Resolve MCP |
| POST | `/api/montage` | `{mediaId, brief:{preset,aspect,target,subtitles,language,instructions,engine,quality,grade,transition}}` |
| GET | `/api/montage[/{id}?since=N]` | holat, foiz, bosqich, Claude jurnali (N dan keyingi qatorlar), natija |
| POST | `/api/montage/{id}/cancel` | to'xtatish |
| GET | `/api/montage/{id}/files/{output.mp4, timeline.fcpxml, timeline.edl, captions.srt, plan.json}` | yuklab olish (video uchun Range) |
| POST | `/api/montage/{id}/publish` | `{ytId, body}` → YouTube'ga yuklash |
| GET | `/api/montage/{id}/plan` | muharrir: timeline (plan.json), brief, probe; proxy/kadrlar lentasi/to'lqinni fonda tayyorlaydi |
| PUT | `/api/montage/{id}/plan` | `{plan}` — muharrirdagi o'zgarishlar (tekshirib, chegaralab saqlanadi) |
| POST | `/api/montage/{id}/render` | `{plan?, aspect?, quality?}` — Deliver: qayta render (Claude'siz) |
| POST | `/api/montage/{id}/revise` | `{instruction}` — Claude timeline'ni topshiriq bo'yicha qayta yozadi (holat: `editor.revise`) |
| GET | `/api/montage/{id}/files/{proxy.mp4, strip.jpg, strip.json, peaks.json, transcript.json, source}` | muharrir uchun media |

### Claude obunasi (Pro/Max) — konnektor orqali (tavsiya etiladi)

Ko'p ijodkorlarda Claude Pro/Max obunasi bor va API alohida pul talab qiladi. Shuning uchun platforma
**remote MCP konnektor** beradi: `/mcp/<shaxsiy-token>/` (`server/app/connector.py`). Foydalanuvchi:

1. Sozlamalar → Claude → **Obuna (Pro/Max)** → «Ulanish havolasini olish».
2. claude.ai / Claude Desktop: *Customize → Connectors → Add custom connector* → URL. Claude Code: `claude mcp add --transport http creative-combinator <URL>`.
3. AI montajda montajchi = «Claude obunam» → video tahlil qilinadi va `waiting` holatida turadi.
4. O'z Claude'iga: «Creative Combinator'dagi “video.mp4” videomni montaj qil» → Claude `list_projects`, `get_project`,
   `view_contact_sheet`, `view_frames` bilan materiallarni ko'radi va `submit_plan` qiladi → render shu serverda.
   Muharrirdagi timeline ham `submit_plan(render_now=false)` bilan o'zgaradi va muharrirda avtomatik paydo bo'ladi.

Platforma Claude login/tokenini ko'rmaydi va saqlamaydi — Anthropic qoidasiga mos (foydalanuvchi Claude'ni Anthropic
ilovasida o'z obunasi bilan ishlatadi). claude.ai konnektorlari Anthropic bulutidan ulanadi: API **ochiq internetda,
HTTPS, 443-portda** bo'lishi kerak; `.env` da `PUBLIC_API_URL=https://api.cc.jiloai.uz` qo'ying.

| Metod | Yo'l | Izoh |
|---|---|---|
| GET/POST/DELETE | `/api/connector` | holat / yangi havola (token faqat bir marta qaytadi) / bekor qilish |
| MCP | `/mcp/<token>/` yoki `/mcp/` + `Authorization: Bearer <token>` | streamable HTTP, stateless |

### Claude API kaliti: har bir foydalanuvchi o'z kaliti bilan (muqobil)

Server administratori Claude CLI'ni **bir marta** o'rnatadi (`curl -fsSL https://claude.ai/install.sh | bash`).
Har bir YouTuber esa saytda **Sozlamalar → Claude** (yoki AI montaj / muharrirdagi «Claude'ni ulang») orqali
o'zining Anthropic Console API kalitini ulaydi: kalit Anthropic'da tekshiriladi, `claude_accounts` jadvalida
Fernet bilan shifrlanib saqlanadi, javoblarda faqat `sk-ant-…abcd` ko'rinadi. Har bir montaj/tahrir CLI'si
shu foydalanuvchi kaliti bilan, server tokenlarisiz va alohida `CLAUDE_CONFIG_DIR` (uploads/claude-home/<hash>) bilan
ishga tushadi; sarflangan summa akkauntda hisoblanadi. Kalit ulanmagan bo'lsa — avtomatik montaj (pauzalar kesiladi).

claude.ai obunasi (Pro/Max, `claude setup-token`) bilan kirish qabul qilinmaydi: Anthropic qoidasiga ko'ra
uchinchi tomon mahsulotlari buni maxsus ruxsatsiz taklif qila olmaydi.

| Metod | Yo'l | Izoh |
|---|---|---|
| GET | `/api/claude/account` | `{connected, hint, model, spent, jobs}` |
| PUT | `/api/claude/account` | `{apiKey, model?}` — ulash (tekshiriladi) yoki `{model}` — modelni o'zgartirish |
| DELETE | `/api/claude/account` | uzish |

### Muharrir (DaVinci Resolve uslubi)

`#/montaj/editor/:id` — to'liq ekranli NLE: **Media · Edit · Color · Audio · Deliver** sahifalari, V2 (hook) / V1 (kadrlar lentasi) / A1 (to'lqin) / ST (subtitr) treklari,
pichoq (B), trim, sudrab tartiblash, ripple delete, snapping, J/K/L, undo/redo, Inspector (zoom, push-in, fokus nuqtasi, tezlik, dB, mute),
rang (look + ekspozitsiya/kontrast/to'yinganlik/harorat/tint — ko'rishda SVG matritsa, render'da ffmpeg `eq`/`colorbalance`),
mikser (master dB, −14 LUFS, shovqin tozalash), Deliver (9:16 · 1:1 · 4:5 · 16:9 · manba, CRF 21/18) va o'ng tomonda Claude yordamchisi.
Ko'rish 720p proxy orqali (asl fayl render'da ishlatiladi). Backend yo'q bo'lsa — demo (mahalliy fayl, brauzerda).

Xavfsizlik: Claude alohida papkada, faqat ffmpeg/ffprobe va fayl o'qish/yozish ruxsati bilan; tarmoq vositalari o'chirilgan; vaqt chegarasi
`MONTAGE_TIMEOUT_MIN`. Video va matn ichidagi yozuvlar ko'rsatma emas, kontent sifatida ko'riladi.
