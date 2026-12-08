import { defineConfig } from 'astro/config';

// DEB runs on this computer only: static output, no server, no telemetry.
export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  server: { host: '127.0.0.1', port: 4321 },
  devToolbar: { enabled: false },
});
