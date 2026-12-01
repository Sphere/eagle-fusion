# Two stages: `build` compiles and prerenders the app; the final image keeps only what
# `node server.js` needs at runtime (server files, the built dist/www, express + compression).
# The final image used to carry the whole source tree and node_modules (~5.5 GB) although the
# server reads none of it; every build pushed and every deploy pulled all of that.

# ---------------------------------------------------------------------------------------------
# Build stage. Use Node 20.19+ required for Angular 21
FROM node:20.19.0 AS build

# Build argument for cache busting
ARG BUILDKIT_INLINE_CACHE=1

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
COPY package.json yarn.lock .npmrc ./
RUN OPENCOLLECTIVE_HIDE=1 DISABLE_OPENCOLLECTIVE=1 ADBLOCK=1 HUSKY_SKIP_INSTALL=1 \
    yarn install --frozen-lockfile --network-timeout 600000

# Application source (see .dockerignore for what is left out)
COPY . .

# Production build with prerendering of the public routes (prerender-routes.txt)
RUN yarn prerender

# No precompression step: server.js serves dist with express.static + the compression()
# middleware, which compresses responses on the fly and never serves .br / .gz files, so the
# gzipper output (all of dist/www at maximum level) was never used.

# ---------------------------------------------------------------------------------------------
# Runtime stage: same base image as before, so the tools inside the container are unchanged and
# its layers are already cached on the servers; a deploy only pulls the small app layers above it.
FROM node:20.19.0

WORKDIR /app

# The server's only npm dependencies, at the versions yarn.lock pins for this project.
RUN npm install --omit=dev --no-audit --no-fund express@4.22.1 compression@1.8.2
# Kept from the old image in case a deployment overrides the start command with it (the
# Dockerfile itself runs `node server.js`); a few MB.
RUN npm install -g --no-audit --no-fund http-server

# server.js loads course-preview.js, which loads coursePath() from generate-sitemap.js.
COPY --from=build /app/server.js /app/course-preview.js /app/generate-sitemap.js ./

# Build output is at dist/www (browser bundle + prerendered pages in dist/www/fusion; the
# Kubernetes env.js mount lands in dist/www/assets, which server.js serves first).
COPY --from=build /app/dist/www ./dist/www

# Note: assets/iGOT/client-assets/dist will only be copied if it exists
# COPY assets/iGOT/client-assets/dist dist/www/assets || true

# Expose port for the app
EXPOSE 3002

# Run the Node.js server that properly handles SPA routing
CMD ["node", "server.js"]
