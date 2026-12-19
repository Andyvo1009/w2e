FROM node:22-bookworm-slim

USER node
RUN mkdir -p /home/node/app
WORKDIR /home/node/app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci

COPY --chown=node:node . .

EXPOSE 8081
CMD ["npm", "start", "--", "--lan", "--port", "8081"]
