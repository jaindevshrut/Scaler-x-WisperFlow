FROM node:22-alpine
# adb is only needed for the optional real phone mode. If it cannot be installed the app still runs with the practice phone.
RUN apk add --no-cache android-tools || echo "adb not installed: real phone mode unavailable"
WORKDIR /app
COPY server.mjs index.html intent.js ./
EXPOSE 8080
CMD ["node", "server.mjs"]
