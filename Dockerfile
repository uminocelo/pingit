FROM node:24-alpine
WORKDIR /app
COPY server.mjs index.html menu.css menu.js hub.js ./
COPY pingo-tamagotchi/ ./pingo-tamagotchi/
COPY pingo-skyrunner/ ./pingo-skyrunner/
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
