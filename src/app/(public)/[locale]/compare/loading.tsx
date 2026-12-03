export default function ComparisonLoading() {
  return (
    <main className="mx-auto w-full max-w-[76rem] px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      <div className="h-3 w-32 rounded-sm bg-surface-muted" />
      <div className="mt-6 h-9 w-52 rounded-md bg-surface-muted" />
      <div className="mt-4 h-4 w-full max-w-xl rounded-sm bg-surface-muted" />
      <div className="mt-6 grid grid-cols-2 border-y sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="space-y-2 px-3 py-3">
            <div className="h-2.5 w-20 rounded-sm bg-surface-muted" />
            <div className="h-4 w-14 rounded-sm bg-surface-muted" />
          </div>
        ))}
      </div>
      <div className="mt-5 flex gap-2">
        <div className="h-8 w-24 rounded-md bg-surface-muted" />
        <div className="h-8 w-28 rounded-md bg-surface-muted" />
        <div className="h-8 w-24 rounded-md bg-surface-muted" />
      </div>
      <div className="mt-8 grid grid-cols-[10.5rem_1fr_1fr_1fr] gap-x-4">
        <div />
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="space-y-2 py-3">
            <div className="h-4 w-28 rounded-sm bg-surface-muted" />
            <div className="h-3 w-20 rounded-sm bg-surface-muted" />
            <div className="h-3 w-32 rounded-sm bg-surface-muted" />
          </div>
        ))}
        {Array.from({ length: 6 }, (_, row) => (
          <div key={`row-${row}`} className="col-span-4 grid grid-cols-subgrid gap-x-4 border-t py-3">
            <div className="h-3 w-24 rounded-sm bg-surface-muted" />
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="h-3 w-28 rounded-sm bg-surface-muted" />
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
