FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3030
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY --chown=node:node weekly.json narration.mjs server.mjs lib.mjs keyword-suggestions.mjs place-lookup.mjs style-profile.md ./
COPY --chown=node:node public ./public
USER node
EXPOSE 3030
CMD ["npm", "start"]
