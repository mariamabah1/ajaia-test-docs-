FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public
RUN mkdir -p /app/.data
ENV PORT=3000
ENV DATABASE_PATH=/app/.data/ajaia.sqlite
EXPOSE 3000
CMD ["npm", "start"]
