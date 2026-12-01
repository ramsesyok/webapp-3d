import { defineConfig } from 'orval';

export default defineConfig({
  places: {
    input: '../schema/openapi.yaml',
    output: {
      target: 'src/api/generated/places.ts',
      client: 'react-query',
      httpClient: 'fetch',
      baseUrl: { getBaseUrlFromSpecification: true },
      override: { fetch: { forceSuccessResponse: true } },
    },
  },
});
