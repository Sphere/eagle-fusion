# Use Node 20.19+ required for Angular 21
FROM node:20.19.0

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
COPY package.json yarn.lock .npmrc ./
RUN yarn install --frozen-lockfile --network-timeout 600000

# Application source (see .dockerignore for what is left out)
COPY . .

# Production build with prerendering of the public routes (prerender-routes.txt)
RUN yarn prerender

# No precompression step: server.js serves dist with express.static + the compression()
# middleware, which compresses responses on the fly and never serves .br / .gz files, so the
# gzipper output (all of dist/www at maximum level) was never used.

# Build output is at dist/www
# Note: assets/iGOT/client-assets/dist will only be copied if it exists
# COPY assets/iGOT/client-assets/dist dist/www/assets || true

# Expose port for the app
EXPOSE 3002

# Run the Node.js server that properly handles SPA routing
CMD ["node", "server.js"]
