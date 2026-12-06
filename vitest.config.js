import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**', 'src/services/**', 'src/auth/**'],
      reporter: ['text', 'lcov'],
    },
  },
});
