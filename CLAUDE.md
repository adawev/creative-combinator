# Creative Combinator

Creative Combinator akseleratsiya dasturi uchun YouTube platformasi (Jilo AI). Daraja: **lab** — main'ga to'g'ridan, qo'lda sinash.

- Uch rejim (`src/lib/youtube.ts`): **demo** (soxta ma'lumot, localStorage), **google** (`VITE_GOOGLE_CLIENT_ID` — brauzerdan to'g'ridan OAuth, yuklash, Analytics), **backend** (`VITE_API_URL` — `server/` Python FastAPI).
- Backend faqat Python (FastAPI + SQLite + ffmpeg) — `server/`. Node backend yozilmaydi.
- **Studio** (`/studio/*`, `src/pages/studio.tsx`, `studio-video.tsx`, `components/studio/`): YouTube Studio'dagi bo'limlar — Panel, Kontent (videolar/shorts/pleylistlar, ommaviy amallar), 4 bosqichli yuklash ustasi (Tafsilotlar → Video elementlari → Tekshiruvlar → Ko'rinish), video tahrirlash, Izohlar (javob), Subtitrlar, Statistika, Daromad. YouTube logotipi/brendi ishlatilmaydi. API'da yo'q narsalar (yakuniy ekran, kartochka, 18+, izoh sozlamalari) — Studio havolasi bilan.
- Asosiy oqimlar: uzun video → shorts → YouTube; videolarni jadval bilan joylash (`publishAt`); kanal ulash; statistika (platforma orqali va tashqi ko'rishlar); daromad (video kesimida, YPP/MCN/homiylik); video devor (minglab video bitta sahifada, virtual setka).
- Ma'lumot qatlami: `src/lib/library.ts` (Video/DayStat turlari, demo generator), `src/lib/use-library.ts` (kanal → snapshot yoki demo), `src/lib/money.ts` (RPM, valyuta, YPP).
- O'zbekistonda YPP hali yo'q (2026): daromad faqat xorijiy auditoriya / MCN / xorijiy kanal. "Salohiyat" — YPP ochilsa taxmin.
- Stack: Vite + React + TS + Tailwind 4 + shadcn/ui (radix-nova, `npx shadcn add ...`), recharts, TanStack Table v8, react-router (hash), motion, react-dropzone. Paket — yarn. Sahifalar `React.lazy` bilan.
- Dizayn: rangli. Brend — binafsha (`--primary`), holatlar — `success/warning/destructive/info`, grafik seriyalari — `--chart-1..5` (dataviz palitrasi, CVD tekshiruvidan o'tgan; tartibni o'zgartirmang). Yorug'/qorong'i rejim. Shriftlar: Bricolage Grotesque (sarlavha), Onest (matn), JetBrains Mono (vaqt/raqam). Belgisi — kesish lentasi (`src/components/timeline.tsx`).
- Matn: o'zbekcha, qisqa, tavsif matnlarsiz.
- Deploy: `main`ga push → GitHub Actions → GitHub Pages, domen `cc.jiloai.uz`. Repo Variables: `VITE_GOOGLE_CLIENT_ID`, `VITE_API_URL`. Repo `adawev/creative-combinator` **public** bo'lishi shart (shaxsiy bepul akkauntda private repo'da Pages o'chadi → sayt 404). Domen Pages sozlamasida (`cname`), DNS — Cloudflare CNAME (proxy yo'q).
- Ishga tushirish: `yarn && yarn dev`; backend: `cd server && uvicorn app.main:app --reload`; testlar: `cd server && python -m pytest -q`.
