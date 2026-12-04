FROM python:3.12-slim
# ffmpeg (render) + Node.js (Claude Code CLI uchun)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core curl ca-certificates \
 && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y --no-install-recommends nodejs \
 && npm install -g @anthropic-ai/claude-code \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Subtitr uchun (ixtiyoriy, ~1 GB model yuklanadi): RUN pip install --no-cache-dir faster-whisper
COPY app ./app
ENV DB_PATH=/data/cc.sqlite3 UPLOAD_DIR=/data/uploads
VOLUME ["/data"]
EXPOSE 8000
# Claude: har bir foydalanuvchi o'z API kalitini saytda ulaydi. Umumiy kalit (ixtiyoriy): -e CLAUDE_SHARED=1 -e ANTHROPIC_API_KEY=...
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
