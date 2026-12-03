FROM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY package.json ./
COPY apps/web/package.json apps/web/
# Los paquetes del monorepo que la web transpila (marca y dominio): sin su
# package.json, npm no crea el enlace @escuela/* y la compilación no los halla.
COPY packages/diseno/package.json packages/diseno/
COPY packages/dominio/package.json packages/dominio/
RUN npm install --omit=optional
COPY . .
RUN npm run build --workspace=apps/web

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/web/.next ./apps/web/.next
COPY --from=build /app/apps/web/public ./apps/web/public
COPY --from=build /app/apps/web/package.json ./apps/web/
COPY --from=build /app/package.json ./
# Destino de los enlaces @escuela/* de node_modules.
COPY --from=build /app/packages/diseno ./packages/diseno
COPY --from=build /app/packages/dominio ./packages/dominio
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=apps/web"]
