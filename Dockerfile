FROM node:20-alpine

RUN apk add --no-cache ca-certificates
RUN adduser -D -H -u 10001 app

WORKDIR /app

COPY package.json /app/package.json
COPY mock.js      /app/mock.js
COPY brute.js     /app/brute.js

USER app

ENV LISTEN_ADDR=0.0.0.0:8080
ENV TARGET=http://127.0.0.1:8080
EXPOSE 8080

ENTRYPOINT ["node", "/app/mock.js"]