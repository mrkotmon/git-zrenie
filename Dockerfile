# Один образ: Fastify отдаёт и API, и собранный сайт. Поэтому сайт и /api живут на одном
# адресе, и cookie входа работает без дополнительной настройки.

FROM node:24-alpine AS client
WORKDIR /build
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
# Vite подставляет эти значения во время сборки. Оба попадают в браузер и не секретны.
ARG VITE_YM_ID=""
ARG VITE_SENTRY_DSN=""
ENV VITE_YM_ID=$VITE_YM_ID VITE_SENTRY_DSN=$VITE_SENTRY_DSN
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY database /app/database
COPY --from=client /build/dist /app/public
ENV HOST=0.0.0.0 PORT=3001 STATIC_DIR=/app/public
USER node
EXPOSE 3001
CMD ["node", "src/index.js"]
