export interface InfraEnv {
  DB: D1Database;
  ASSETS: R2Bucket;
  ROOMS: DurableObjectNamespace;
  CAT_CLASH: DurableObjectNamespace;
  GOHO_ENV: string;
  GOHO_TEST_SECRET?: string;
}
