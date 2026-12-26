'use client';

// Last-resort boundary when the root layout itself fails. Plain markup only: no app components,
// no error text and no digest are shown (SEC-11).
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          margin: 0,
          background: '#F5F7FA',
          color: '#172033',
        }}
      >
        <main
          style={{ maxWidth: 480, margin: '0 auto', padding: '96px 16px', textAlign: 'center' }}
        >
          <h1 style={{ fontSize: 24 }}>Something went wrong</h1>
          <p style={{ color: '#4B5568' }}>
            The request could not be completed. Try again, and contact your administrator if it
            keeps happening.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 24,
              minHeight: 44,
              padding: '0 16px',
              border: 0,
              borderRadius: 8,
              background: '#4169F5',
              color: '#fff',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
