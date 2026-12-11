FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node server/ ./server/
COPY --chown=node:node evaluation/fixtures/catalog.json evaluation/fixtures/demo.json ./evaluation/fixtures/
RUN --mount=type=secret,id=build_ca \
    if [ -r /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --prefix server --omit=dev --cache /tmp/career-npm && rm -rf /tmp/career-npm
USER node
ENV NODE_ENV=production
CMD ["sh", "-c", "node server/seed/seedSkills.js && exec node server/index.js"]
