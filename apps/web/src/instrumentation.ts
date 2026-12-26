/**
 * Runs once when the server starts. Validates configuration so that a misconfigured deployment
 * fails immediately with a clear message (T1.3) instead of at the first request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('./server/env');
    getEnv();

    if (process.env.ENABLE_SCHEDULER === 'true' && process.env.NODE_ENV !== 'test') {
      const { runDailyReminderJob } = await import('./server/notifications-service');
      const timer = setInterval(() => {
        void runDailyReminderJob().catch(() => {
          // Errors are logged internally / reflected on failed notification deliveries.
        });
      }, 3_600_000);
      timer.unref?.();
    }
  }
}
