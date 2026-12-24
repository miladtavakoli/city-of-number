FROM node:22-alpine AS build
ARG NPM_REGISTRY=https://registry.npmjs.org
WORKDIR /b
RUN npm init -y >/dev/null && npm install --no-audit --no-fund --registry="$NPM_REGISTRY" three@0.170.0 vazirmatn@33.0.3
COPY index.html style.css *.js public/
COPY server/room-client.js public/
COPY server/font.css public/vendor/font/
COPY server/build.mjs .
RUN mkdir -p public/vendor/three/build public/vendor/three/examples \
 && cp node_modules/three/build/three.module.min.js public/vendor/three/build/ \
 && cp -r node_modules/three/examples/jsm public/vendor/three/examples/ \
 && cp "node_modules/vazirmatn/fonts/webfonts/Vazirmatn[wght].woff2" public/vendor/font/vazirmatn.woff2 \
 && node build.mjs public/index.html

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=9884 ROOT=/app/public
COPY server/server.mjs .
COPY --from=build /b/public public
USER node
EXPOSE 9884
CMD ["node", "server.mjs"]
