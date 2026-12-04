export default function ModelLoading() {
  return (
    <main className="mx-auto w-full max-w-[76rem] px-4 py-8 sm:px-6" aria-hidden="true">
      <div className="motion-safe:animate-pulse">
        <div className="h-3 w-36 rounded bg-surface-muted" />
        <div className="mt-4 h-8 w-64 rounded bg-surface-muted" />
        <div className="mt-2 h-4 w-full max-w-2xl rounded bg-surface-muted" />
        <div className="mt-6 flex flex-wrap gap-2">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-9 w-32 rounded-md bg-surface-muted" />)}
        </div>
        <div className="mt-6 divide-y border-y">
          {[1, 2, 3, 4, 5, 6].map((item) => (
            <div key={item} className="grid gap-3 py-5 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_1fr_auto]">
              <div className="h-9 rounded bg-surface-muted" />
              <div className="h-8 rounded bg-surface-muted" />
              <div className="h-8 rounded bg-surface-muted" />
              <div className="h-8 rounded bg-surface-muted" />
              <div className="h-8 w-20 rounded bg-surface-muted" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
