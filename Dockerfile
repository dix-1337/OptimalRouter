FROM node:22-alpine

LABEL org.opencontainers.image.source="https://github.com/dix-1337/OptimalRouter"

ENV NODE_ENV=production
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --chown=node:node server.js ./
COPY --chown=node:node config/ ./config/
COPY --chown=node:node controllers/ ./controllers/
COPY --chown=node:node data/ ./data/
COPY --chown=node:node database/ ./database/
COPY --chown=node:node middleware/ ./middleware/
COPY --chown=node:node models/ ./models/
COPY --chown=node:node public/ ./public/
COPY --chown=node:node realtime/ ./realtime/
COPY --chown=node:node routes/ ./routes/
COPY --chown=node:node scripts/ ./scripts/
COPY --chown=node:node services/ ./services/
COPY --chown=node:node utils/ ./utils/
COPY --chown=node:node views/ ./views/
RUN install -d -o node -g node /app/logs

USER node
EXPOSE 3000
CMD ["node", "server.js"]
