FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN npm run build -- --mode hosted-demo

FROM node:22-alpine AS api
WORKDIR /app
COPY server/package.json server/package-lock.json server/tsconfig.json ./
RUN npm ci
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=api /app/package.json ./package.json
COPY --from=api /app/node_modules ./node_modules
COPY --from=api /app/dist ./dist
COPY --from=web /app/dist ./public
COPY server/db/migrations ./db/migrations
USER node
EXPOSE 3001
CMD ["node", "dist/src/railway.js"]
