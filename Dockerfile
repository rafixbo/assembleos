FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
ENV PORT=4173 ASSEMBLEOS_DATA=/data/assembleos.json
VOLUME ["/data"]
EXPOSE 4173
USER node
CMD ["node", "src/server.mjs"]
