/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  // `@escuela/diseno` se publica como TypeScript sin compilar, igual que el
  // resto de paquetes del monorepo. Sin esto, webpack se encuentra un .ts
  // dentro de node_modules y no sabe qué hacer con él.
  transpilePackages: ['@escuela/diseno', '@escuela/dominio'],
};
