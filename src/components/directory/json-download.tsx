import type { ReactNode } from "react";
import { Button } from "~/components/ui/button";

export function JsonDownload({
  json,
  filename,
  testId,
  className,
  children,
}: {
  json: string;
  filename: string;
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Button asChild variant="outline" size="sm" className={className}>
      <a
        data-testid={testId}
        download={filename}
        href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}
      >
        {children}
      </a>
    </Button>
  );
}
