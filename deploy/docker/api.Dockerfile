FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/
COPY packages/hct-client/package.json packages/hct-client/
RUN npm install --omit=optional
COPY . .
RUN npm run build --workspace=packages/hct-client \
 && npx prisma generate --schema apps/api/prisma/schema.prisma \
 && npm run build --workspace=apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/packages/hct-client/dist ./packages/hct-client/dist
COPY --from=build /app/package.json ./
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
