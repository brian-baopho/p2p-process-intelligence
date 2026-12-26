# The web app and its small server in one image. Build it from the repository folder:
#   docker build -t p2p-web web && docker run --rm -p 8080:8080 p2p-web
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# The server only needs what Node.js brings along.
FROM node:24-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/src/ai ./src/ai
COPY --from=build /app/src/text ./src/text
USER node
EXPOSE 8080
CMD ["node", "server/index.ts"]
