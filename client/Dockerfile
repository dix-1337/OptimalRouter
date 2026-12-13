FROM node:22-alpine AS builder

WORKDIR /workspace
COPY client/package*.json ./client/
RUN cd client && npm ci

COPY client/ ./client/
COPY config/ ./config/
WORKDIR /workspace/client
ARG VITE_GOOGLE_MAPS_KEY
ARG VITE_GOOGLE_MAPS_DEMO_KEY
ENV VITE_GOOGLE_MAPS_KEY=$VITE_GOOGLE_MAPS_KEY
ENV VITE_GOOGLE_MAPS_DEMO_KEY=$VITE_GOOGLE_MAPS_DEMO_KEY
RUN npm run build

FROM nginx:alpine
LABEL org.opencontainers.image.source="https://github.com/dix-1337/OptimalRouter"
COPY --from=builder /workspace/client/dist /usr/share/nginx/html
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
