import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/**
 * Frontend test runner (docs/UPGRADE_PLAN.md Phase 1).
 *
 * jsdom + Testing Library for DOM tests, MSW for HTTP-level tests of the
 * orval mutator and the hand-rolled api client. Kept separate from
 * vite.config.ts so `vite build` never loads test-only plugins/options.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    environmentOptions: {
      // A realistic origin: the app talks to relative /api/... paths.
      jsdom: { url: 'http://localhost:5173/' },
    },
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/shared/api/generated/**',
        'src/main.tsx',
        'src/vite-env.d.ts',
      ],
    },
  },
})
