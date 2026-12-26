/**
 * Runs once when the server starts. Validates configuration so that a misconfigured deployment
 * fails immediately with a clear message (T1.3) instead of at the first request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('./server/env');
    getEnv();
  }
}
