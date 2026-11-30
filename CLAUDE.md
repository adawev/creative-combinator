# Creative Combinator

Creative Combinator akseleratsiya dasturi uchun YouTube avtomatizatsiyasi (Jilo AI). Daraja: **lab** — main'ga to'g'ridan, CI/PR/versiya yo'q, qo'lda sinash.

- Hozir faqat UI: backend yo'q, holat `localStorage`da, jarayon soxta taymer (`src/lib/store.tsx`).
- Asosiy oqimlar: uzun video → shorts → YouTube; videolarni jadval bilan joylash; YouTube kanal ulash (keyin Google OAuth).
- Stack: Vite + React + TS + Tailwind 4 + shadcn/ui (radix-nova, `npx shadcn add ...`), recharts, TanStack Table v8, react-router (hash), motion, react-dropzone. Paket — yarn.
- Dizayn: faqat oq-qora (yorug'/qorong'i). Shriftlar: Bricolage Grotesque (sarlavha), Onest (matn), JetBrains Mono (vaqt/raqam). Belgisi — kesish lentasi (`src/components/timeline.tsx`).
- Matn: o'zbekcha, qisqa, tavsif matnlarsiz.
- Deploy: `main`ga push → GitHub Actions → GitHub Pages, domen `cc.jiloai.uz` (Cloudflare DNS CNAME → `jiloai.github.io`).
- Ishga tushirish: `yarn && yarn dev`.
