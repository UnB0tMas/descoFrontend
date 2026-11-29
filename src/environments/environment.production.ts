import { environmentShared } from './environment.shared';
import endpoints from './production-endpoints.json';
import { productionBaseUrl } from './production-url.mjs';

const apiBaseUrl = productionBaseUrl(endpoints.apiBaseUrl, 'apiBaseUrl');
const iaBaseUrl = productionBaseUrl(endpoints.iaBaseUrl, 'iaBaseUrl');

export const environment = {
  ...environmentShared,
  production: true,
  apiBaseUrl,
  openApiUrl: `${apiBaseUrl}/v3/api-docs`,
  iaBaseUrl,
} as const;
