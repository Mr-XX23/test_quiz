FROM node:18-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
RUN npm run build --silent || true
RUN npm prune --production
CMD ["node","dist/index.js"]
