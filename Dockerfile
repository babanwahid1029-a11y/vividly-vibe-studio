FROM node:22-bookworm-slim

# Install Chromium, FFmpeg, Python3, and yt-dlp for full 24/7 cloud Autopilot
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    curl \
    ca-certificates \
    python3 \
    fonts-dejavu-core \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod +x /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

ENV CHROME=/usr/bin/chromium
ENV PORT=5173
ENV NODE_ENV=production

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 5173

CMD ["npm", "start"]
