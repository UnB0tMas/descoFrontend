export function productionBaseUrl(value, name) {
  const raw = typeof value === 'string' ? value.trim() : '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`PROD: configura ${name} en src/environments/production-endpoints.json.`);
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const local = host === 'localhost' || host.endsWith('.localhost') ||
    host.startsWith('127.') || host === '0.0.0.0' || host === '[::1]' ||
    host === '[::]' || host.startsWith('[::ffff:7f');

  if (url.protocol !== 'https:' || local || url.username || url.password ||
      raw.includes('?') || raw.includes('#')) {
    throw new Error(`PROD: ${name} debe ser una URL HTTPS real, sin credenciales, parámetros ni fragmentos.`);
  }

  return url.href.replace(/\/+$/, '');
}
