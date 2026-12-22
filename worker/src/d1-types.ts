export interface D1Meta {
  changes?: number;
  duration?: number;
  last_row_id?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta?: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
}

export interface RateLimitOutcome {
  success: boolean;
}

export interface RateLimitBindingLike {
  limit(options: { key: string }): Promise<RateLimitOutcome>;
}

export interface ScheduledControllerLike {
  scheduledTime?: number;
  cron?: string;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerEnv {
  DB: D1Database;
  RL_READ?: RateLimitBindingLike;
  RL_WRITE?: RateLimitBindingLike;
  RL_HEALTH?: RateLimitBindingLike;
  SELECTOR_MANIFEST_JSON?: string;
  RATE_LIMIT_SALT?: string;
  ALLOWED_WRITE_ORIGINS?: string;
  DRIFT_ALERT_WEBHOOK_URL?: string;
  ENVIRONMENT?: string;
}
