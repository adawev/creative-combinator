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
| POST | `/api/channels/{id}/shorts` | `multipart`: `meta` (`clips`, `privacy`, `start`, `everyDays`), `file` → ffmpeg 9:16 → yuklash |
| DELETE | `/api/channels/{id}` | kanalni uzish |
| GET/POST/PUT/DELETE | `/api/channels/{id}/yt/{resurs}` | Studio uchun YouTube Data API proksi (ruxsat ro'yxati: videos, playlists, playlistItems, commentThreads, comments, captions, videoCategories, channels) |
| POST | `/api/channels/{id}/thumbnail` | muqova (JPG/PNG, 2 MB gacha) |
| POST | `/api/channels/{id}/caption` | subtitr (.srt/.vtt) |

**Platforma va tashqi ko'rishlar.** Platforma orqali yuklangan har bir video ID `platform_uploads` jadvaliga yoziladi.
YouTube Analytics bu kesimni bermagani uchun kunlik ko'rish videolar yoshi va so'nish egri chizig'i bo'yicha taqsimlanadi (`metrics.platform_split`).

**Daromad.** `estimatedRevenue` faqat YPP'dagi kanal va `yt-analytics-monetary.readonly` ruxsati bilan keladi; bo'lmasa 403 → daromadsiz rejim
va "salohiyat" (1000 ko'rishga $1.1 uzun / $0.06 Shorts) hisoblanadi.
