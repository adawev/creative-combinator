# Creative Combinator

Creative Combinator akseleratsiya dasturi uchun YouTube avtomatizatsiyasi (Jilo AI). Daraja: **lab** — main'ga to'g'ridan, CI/PR/versiya yo'q, qo'lda sinash.

- Hozir faqat UI: backend yo'q, holat `localStorage`da, jarayon soxta taymer (`src/lib/store.tsx`).
- Asosiy oqimlar: uzun video → shorts → YouTube; videolarni jadval bilan joylash; YouTube kanal ulash (keyin Google OAuth).
- Stack: Vite + React + TS + Tailwind, shadcn uslubidagi `src/components/ui`. Paket — yarn.
- Matn: o'zbekcha, qisqa, tavsif matnlarsiz.
- Deploy: `main`ga push → GitHub Actions → GitHub Pages, domen `cc.jiloai.uz` (Cloudflare DNS CNAME → `jiloai.github.io`).
- Ishga tushirish: `yarn && yarn dev`.
