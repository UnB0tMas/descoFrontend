import { environmentShared } from './environment.shared';

const apiBaseUrl = 'http://localhost:8080';

export const environment = {
  ...environmentShared,
  production: false,
  apiBaseUrl,
  openApiUrl: `${apiBaseUrl}/v3/api-docs`,
  // El proxy de Angular redirige /ia a http://127.0.0.1:7860.
  iaBaseUrl: '/ia',
} as const;
