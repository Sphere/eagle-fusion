# Two stages: `build` compiles and prerenders the app; the final image keeps only what
# `node server.js` needs at runtime (server files, the built dist/www, express + compression).
# The final image used to carry the whole source tree and node_modules (~6 GB) although the
# server reads none of it; every build pushed and every deploy pulled all of that.
#
# Needs BuildKit (the default builder since Docker 23 and in Docker Desktop) for the
# `--mount=type=cache` lines. Check with: docker buildx version

# ---------------------------------------------------------------------------------------------
# Build stage. Use Node 20.19+ required for Angular 21
FROM node:20.19.0 AS build

# Build argument for cache busting
ARG BUILDKIT_INLINE_CACHE=1

# The build stops if the course list for the SEO prerender cannot be fetched (see
# generate-sitemap.js). Pass --build-arg PRERENDER_ALLOW_STATIC_ONLY=1 to build anyway with the
# static pages only, e.g. for an urgent fix while the course API is down.
ARG PRERENDER_ALLOW_STATIC_ONLY=0

# Set the working directory in the container
WORKDIR /app

# Dependencies first, on their own layer: while package.json and yarn.lock are unchanged, Docker
# reuses this layer and skips the install. Copying the whole repo first (as before) invalidated it
# on every commit.
# --frozen-lockfile installs exactly what yarn.lock pins and fails if it is out of date. This
# replaces the old `yarn add @angular/localize@21` / `yarn add moment vis-util` steps: all three are
# already dependencies, and `yarn add <pkg>@21` re-resolved to the newest 21.x at build time, so the
# image could ship a different version than the lockfile.
# The Angular CLI is not installed globally: every script runs the project's own copy in
# node_modules, and the container runs `node server.js` (http-server was never used).
# The env vars skip install scripts that only matter on a developer machine: the opencollective
# "please donate" banners (vis-network, vis-data, husky) call out to the internet, and a slow
# response there stalled the install for over an hour in a test build; husky installs git hooks,
# and the image has no git repository.
# The cache mount keeps Yarn's download cache on the build machine between builds (it is not part
# of any image layer). When a package is added, only that package is downloaded instead of all of
# them again.
COPY package.json yarn.lock .npmrc ./
RUN --mount=type=cache,id=eagle-fusion-yarn,target=/usr/local/share/.cache/yarn,sharing=locked \
    OPENCOLLECTIVE_HIDE=1 DISABLE_OPENCOLLECTIVE=1 ADBLOCK=1 HUSKY_SKIP_INSTALL=1 \
    yarn install --frozen-lockfile --network-timeout 600000

# Application source (see .dockerignore for what is left out)
COPY . .

# Production build with prerendering of the public routes (prerender-routes.txt), then Brotli +
# gzip copies of the text files, served by static-precompressed.js to browsers that accept them
# (compressed once here, at maximum level, instead of on every request).
# Angular's build cache is kept on the build machine between builds, so modules that did not
# change are not compiled again. It is keyed on file contents and the Angular version, so a stale
# entry cannot end up in the output.
RUN --mount=type=cache,id=eagle-fusion-angular,target=/app/.angular/cache,sharing=locked \
    yarn prerender \
    && node scripts/precompress.js dist/www/fusion

# ---------------------------------------------------------------------------------------------
# Runtime stage. The slim variant of the same Node version (Debian bookworm, like the full
# image) without the compilers and dev headers the full image carries for building native
# modules, which nothing at runtime uses.
FROM node:20.19.0-slim

# Debugging tools for `kubectl exec`: the full image had curl, wget, git, ssh and ps; slim has
# none of them. Installed here so they keep working, plus nc / dig / ping for network checks.
# The container runs as a non-root user (below), so tools cannot be installed from inside a pod.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       ca-certificates curl wget git openssh-client procps less \
       netcat-openbsd dnsutils iputils-ping \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

WORKDIR /app

# The server's only npm dependencies, at the versions yarn.lock pins for this project. http-server
# is kept from the old image in case a deployment overrides the start command with it (the
# Dockerfile itself runs `node server.js`); a few MB.
RUN npm install --omit=dev --no-audit --no-fund express@4.22.1 compression@1.8.2 \
    && npm install -g --no-audit --no-fund http-server \
    && npm cache clean --force

# server.js loads course-preview.js (which loads coursePath() from generate-sitemap.js),
# graceful-shutdown.js, static-precompressed.js and page-previews.js.
COPY --from=build /app/server.js /app/course-preview.js /app/generate-sitemap.js \
     /app/graceful-shutdown.js /app/static-precompressed.js /app/page-previews.js ./

# Fail the image build, not the pod, when server.js needs a local file the list above misses:
# a missing page-previews.js once built green and then crash-looped on Kubernetes (502).
# Follows every require('./x') from server.js and checks the file is in the image.
RUN node -e " \
  const fs = require('fs'); const seen = new Set(); \
  (function check(file) { \
    if (seen.has(file)) return; seen.add(file); \
    if (!fs.existsSync(file)) { console.error('Runtime file missing from image: ' + file); process.exit(1) } \
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/require\(\s*['\"](\.\/[^'\"]+)['\"]\s*\)/g)) { \
      check(m[1].endsWith('.js') ? m[1] : m[1] + '.js') \
    } \
  })('./server.js'); \
  console.log('Runtime files present: ' + [...seen].join(', '))"

# Build output is at dist/www (browser bundle + prerendered pages in dist/www/fusion; the
# Kubernetes env.js mount lands in dist/www/assets, which server.js serves first).
COPY --from=build /app/dist/www ./dist/www

# Note: assets/iGOT/client-assets/dist will only be copied if it exists
# COPY assets/iGOT/client-assets/dist dist/www/assets || true

# Run as the image's built-in unprivileged `node` user (uid 1000). The app files stay owned by
# root and read-only to the server; port 3002 needs no privileges.
USER node

# Expose port for the app
EXPOSE 3002

# Run the Node.js server that properly handles SPA routing.
# Exec form, so node is PID 1 and receives SIGTERM directly (graceful-shutdown.js).
CMD ["node", "server.js"]
