/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: __dirname,
  experimental: { cpus: 2 },
  ...(process.env.STANDALONE === '1' ? { output: 'standalone' } : {}),
};

module.exports = nextConfig;
