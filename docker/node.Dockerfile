ARG NODE_IMAGE=node:26.15.1-trixie
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS bundle
WORKDIR /src
COPY ts/package.json ts/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY ts/*.ts ts/tsconfig.json ./
ARG ENTRY=postgresjs.ts
RUN bun build --target=node --format=esm --minify --external uWebSockets.js --external better-sqlite3 $ENTRY --outfile /app.mjs \
	&& { echo "bundled with bun $(bun --revision)"; bun pm ls | tail -n +2; } >/versions.txt

FROM ${NODE_IMAGE} AS packages
WORKDIR /service
RUN cp "$(command -v node)" node
COPY --from=bundle /app.mjs .
COPY --from=bundle /versions.txt /versions.txt
# Packages with native code can't be bundled. Keep only the files this machine can load, so the size is honest.
ARG PACKAGES=
RUN [ -z "$PACKAGES" ] || npm install --no-save --no-audit --no-fund $PACKAGES

FROM packages AS build
RUN find . -name 'uws_*.node' ! -name "uws_linux_$(node -p process.arch)_$(node -p process.versions.modules).node" -delete; \
	rm -rf node_modules/better-sqlite3/deps node_modules/better-sqlite3/src node_modules/better-sqlite3/build/Release/obj* \
	&& { ./node -p 'Object.entries(process.versions).map((e) => e.join(" ")).join("\n")'; [ -z "$PACKAGES" ] || npm ls --depth=0 --parseable --long | cut -d: -f2; } >>/versions.txt

FROM packages AS count
COPY --from=bundle /src/node_modules /bundle-modules
COPY docker/installed.sh /
RUN mkdir -p node_modules && sh /installed.sh /bundle-modules /service/node_modules >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
ENV NODE_ENV=production
USER 65532
CMD ["/service/node", "/service/app.mjs"]
