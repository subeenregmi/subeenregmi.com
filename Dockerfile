# --- build the image

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build

WORKDIR /website

COPY package-lock.json package.json ./

RUN npm ci

COPY . .

RUN npm run build

# --- serve final built product

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e

WORKDIR /website

COPY package-lock.json package.json ./

RUN npm ci --omit=dev

COPY --from=build /website/build ./build

RUN useradd -m -u 1234 worker
USER worker

EXPOSE 3000

CMD ["node_modules/.bin/react-router-serve", "./build/server/index.js"]
