FROM node:20-alpine

WORKDIR /app
COPY brute.js /app/brute.js

# En macOS, el mock en el host es accesible vía host.docker.internal
ENV TARGET=http://host.docker.internal:8080

ENTRYPOINT ["node", "/app/brute.js"]
CMD ["17865195974"]