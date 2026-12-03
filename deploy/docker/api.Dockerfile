FROM node:22-alpine AS build
# Prisma necesita OpenSSL para detectar su motor (sin él, migrate falla: «Could not parse schema engine response»).
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/
COPY packages/hct-client/package.json packages/hct-client/
COPY packages/dominio/package.json packages/dominio/
RUN npm install --omit=optional
COPY . .
RUN npm run build --workspace=packages/hct-client \
 && npm run build --workspace=packages/dominio \
 && npx prisma generate --schema apps/api/prisma/schema.prisma \
 && npm run build --workspace=apps/api

FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/packages/hct-client/dist ./packages/hct-client/dist
COPY --from=build /app/packages/hct-client/package.json ./packages/hct-client/package.json
COPY --from=build /app/packages/dominio/dist ./packages/dominio/dist
COPY --from=build /app/packages/dominio/package.json ./packages/dominio/package.json
COPY --from=build /app/package.json ./
COPY --from=build /app/deploy/crear-superadmin.cjs ./deploy/crear-superadmin.cjs
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
