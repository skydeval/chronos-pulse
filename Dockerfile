FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY test ./test
RUN npm run build && npm test && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/public ./public
# Time zone rules 2026f, for as long as the ones inside Node are older.
ENV ICU_TIMEZONE_FILES_DIR=/tz
RUN mkdir /tz
ADD --chmod=644 --checksum=sha256:cc9d283bb2797813a17c00d80c2a86d27bc80da5e1cd24da846e8b4af6dbd860 \
  https://raw.githubusercontent.com/unicode-org/icu-data/6eac2f4d349d9f4a0825103bb41845d8e5ab7add/tzdata/icunew/2026f/44/le/metaZones.res /tz/
ADD --chmod=644 --checksum=sha256:5e77ce5afb7374a36cbe3be197d0a6deaa919e6f672c2a372f7a9d91b7f8534f \
  https://raw.githubusercontent.com/unicode-org/icu-data/6eac2f4d349d9f4a0825103bb41845d8e5ab7add/tzdata/icunew/2026f/44/le/timezoneTypes.res /tz/
ADD --chmod=644 --checksum=sha256:377691d021bbdd7012806d8188412d13e587a76b64ecc7b79fec4dc36a419deb \
  https://raw.githubusercontent.com/unicode-org/icu-data/6eac2f4d349d9f4a0825103bb41845d8e5ab7add/tzdata/icunew/2026f/44/le/windowsZones.res /tz/
ADD --chmod=644 --checksum=sha256:d9382726ee8a499514310e63a9e97f1dbdd7fc2db328e1a785dde05f2afbb7e6 \
  https://raw.githubusercontent.com/unicode-org/icu-data/6eac2f4d349d9f4a0825103bb41845d8e5ab7add/tzdata/icunew/2026f/44/le/zoneinfo64.res /tz/
# These files would win even over newer rules in Node, so they go once Node has caught up.
RUN env -u ICU_TIMEZONE_FILES_DIR node -e 'process.exit(process.versions.tz < "2026f" ? 0 : 1)' || rm /tz/*.res
USER node
# Cuba stayed on daylight saving time this winter, which only 2026f and later know.
RUN node -e 'require("node:assert").equal(new Date("2026-12-29T16:00Z").toLocaleTimeString("en-GB", {timeZone: "America/Havana"}), "12:00:00")'
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/health"]
CMD ["node", "build/http.js"]
