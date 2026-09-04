/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  // `@escuela/diseno` se publica como TypeScript sin compilar, igual que el
  // resto de paquetes del monorepo. Sin esto, webpack se encuentra un .ts
  // dentro de node_modules y no sabe qué hacer con él.
  transpilePackages: ['@escuela/diseno', '@escuela/dominio'],
  // Varios servidores de desarrollo a la vez sobre el mismo árbol comparten
  // `.next` y se pisan los manifiestos: rutas que existen devuelven 404 y,
  // peor, `NEXT_PUBLIC_API_URL` se hornea en el paquete del último que
  // compiló, así que una pantalla acaba hablando con la API de otro. Pasa
  // cuando varios agentes trabajan en paralelo. Con `NEXT_DIST_DIR` cada uno
  // se lleva su propio directorio y dejan de estorbarse.
  distDir: process.env.NEXT_DIST_DIR || '.next',
};
