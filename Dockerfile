FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server server
COPY shared shared
COPY public public
# Starts as root only to take ownership of the mounted disk, then continues as user 1000 (see server/index.js).
ENV NODE_ENV=production PORT=3000 DB_FILE=/data/platform.db RUN_AS=1000
VOLUME /data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
