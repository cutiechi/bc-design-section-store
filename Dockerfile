FROM oven/bun:1-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

ENV NODE_ENV=production

COPY package.json bun.lock ./

RUN bun install --production --frozen-lockfile

COPY . .

RUN bun run build

CMD ["bun", "run", "docker-start"]
