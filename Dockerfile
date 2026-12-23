FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src

# 打包 plugin 前端（dist/plugin/public）並編譯伺服器
RUN npm run build

EXPOSE 3000 3100
CMD ["npm", "start"]
