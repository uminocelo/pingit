FROM node:24-alpine
WORKDIR /app
COPY limits.mjs seal.mjs sharing.mjs storage.mjs sync.mjs public-data.mjs login.html server.mjs index.html menu.css gamepad.js menu.js look.js reveal.js medals.js wardrobe.js rewards.js journal.js planet.js world.js atlas-planet.js badges.js postcards.js card.js sparks.js skills.js goals.js energy.js talents.js memory.js online.js publish.js removal.js hub.js ./
COPY evolution/atlas.mjs evolution/habits.mjs evolution/linguist.json evolution/languages.json evolution/progression.mjs ./evolution/
COPY pinmon-core/index.mjs pinmon-core/math.js pinmon-core/body.js pinmon-core/elements.js pinmon-core/icons.js pinmon-core/skeleton.js pinmon-core/armor.js pinmon-core/pieces.js pinmon-core/medals.js pinmon-core/robot.js pinmon-core/picture.js ./pinmon-core/
COPY pingo-tamagotchi/index.html pingo-tamagotchi/style.css pingo-tamagotchi/app.js pingo-tamagotchi/gamepad.js pingo-tamagotchi/game.js ./pingo-tamagotchi/
COPY pingo-skyrunner/index.html pingo-skyrunner/style.css pingo-skyrunner/game.js pingo-skyrunner/gamepad.js pingo-skyrunner/physics.js ./pingo-skyrunner/
RUN mkdir /data && chown node:node /data
ENV DB_PATH=/data/pingit.sqlite
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -qO /dev/null http://127.0.0.1:3000/healthz
CMD ["node","server.mjs"]
