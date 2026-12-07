/// Fixed production HTTPS API endpoint on VPS (hieploivn.duckdns.org).
const String kProductionServerUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'https://hieploivn.duckdns.org',
);
