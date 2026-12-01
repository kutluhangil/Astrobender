FROM node:24-alpine

ARG APP_REVISION=local
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    APP_REVISION=${APP_REVISION}

WORKDIR /app

COPY api ./api
COPY deploy/server.mjs ./deploy/server.mjs
COPY app/dist ./app/dist

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1

CMD ["node", "deploy/server.mjs"]
