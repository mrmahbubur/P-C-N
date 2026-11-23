FROM node:22-slim

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .
RUN npm run build && npm prune --omit=dev

RUN mkdir -p /app/data/attachments

EXPOSE 3000

CMD ["npm", "start"]
