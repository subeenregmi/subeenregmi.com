# --- build the image

FROM node:26-slim AS build

WORKDIR /website

COPY package-lock.json package.json ./

RUN npm ci

COPY . .

RUN npm run build

# --- serve final built product

FROM node:26-slim

WORKDIR /website

COPY package-lock.json package.json ./

RUN npm ci --omit=dev

COPY --from=build /website/build ./build

RUN useradd -m -u 1234 worker
USER worker

EXPOSE 3000

CMD ["node_modules/.bin/react-router-serve", "./build/server/index.js"]
