# Build
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/client/package.json apps/client/package.json
RUN npm ci
COPY . .
RUN npm run build

# Server runtime
FROM node:24-alpine AS server
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/packages/shared-types/package.json ./packages/shared-types/package.json
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
RUN npm ci --omit=dev --workspace @exquisite-chain/server --workspace @exquisite-chain/shared-types
COPY --from=build /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=build /app/apps/server/dist ./apps/server/dist
EXPOSE 3001
CMD ["node", "apps/server/dist/index.js"]
