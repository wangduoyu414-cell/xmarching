import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Keep component tests on the same source modules as Next.js (tsconfig paths).
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
