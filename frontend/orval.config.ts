import { defineConfig } from 'orval'

/**
 * OpenAPI -> TypeScript codegen (see docs/DATA_MODEL.md §4).
 *
 * Run `npm run codegen` with the backend up on :8000. Types land in
 * `src/shared/api/generated/model.ts`, TanStack Query hooks in `endpoints.ts`,
 * and all HTTP goes through our mutator (JWT + 401 redirect + error envelope).
 */
export default defineConfig({
  metalpro: {
    input: {
      target: 'http://127.0.0.1:8000/api/v1/openapi.json',
    },
    output: {
      target: './src/shared/api/generated/endpoints.ts',
      schemas: './src/shared/api/generated/model',
      client: 'react-query',
      clean: true,
      override: {
        mutator: {
          path: './src/shared/lib/mutator.ts',
          name: 'request',
        },
      },
    },
  },
})
