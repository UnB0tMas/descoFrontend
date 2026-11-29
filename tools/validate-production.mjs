import { readFileSync } from 'node:fs';
import { productionBaseUrl } from '../src/environments/production-url.mjs';

try {
  const endpoints = JSON.parse(readFileSync(
    new URL('../src/environments/production-endpoints.json', import.meta.url), 'utf8',
  ));
  for (const name of ['apiBaseUrl', 'iaBaseUrl']) {
    productionBaseUrl(endpoints[name], name);
  }
  console.log('DESCO: URLs de producción configuradas.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Configuración PROD inválida.');
  process.exitCode = 1;
}
