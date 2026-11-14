export interface DatabaseConfig {
  readonly url: string;
  readonly poolSize: number;
}

export const loadDatabaseConfig = (): DatabaseConfig => ({
  url: process.env.DATABASE_URL ?? '',
  poolSize: Number(process.env.DATABASE_POOL_SIZE ?? 10),
});
