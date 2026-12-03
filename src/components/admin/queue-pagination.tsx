import { useTranslations } from "next-intl";
import type { AdminObservationQueueResponse } from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { QueueSelect } from "./queue-filter-bar";
import { adminTestIds as ids } from "./test-ids";

export function QueuePagination({ pagination, total, disabled, onPage, onSize }: {
  pagination: AdminObservationQueueResponse["pagination"];
  total: number;
  disabled: boolean;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const t = useTranslations("Admin");
  const { page, pageSize, totalPages, hasNextPage, hasPrevPage } = pagination;
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])].filter((value) => value >= 1 && value <= totalPages);
  return <nav aria-label={t("pagination.label")} className="flex flex-wrap items-center justify-center gap-2 border-t pt-3 md:justify-between">
    <div className="hidden items-center gap-3 md:flex">
      <QueueSelect label={t("pagination.perPage")} value={String(pageSize)}
        disabled={disabled} onChange={(value) => onSize(Number(value))}
        testId={ids.paginationSize} options={[["20", "20"], ["50", "50"]]} />
      <span className="font-mono text-xs tabular-nums text-muted-foreground">{t("filters.resultSummary", {
        from: total ? (page - 1) * pageSize + 1 : 0, to: Math.min(page * pageSize, total), total,
      })}</span>
    </div>
    <div className="flex items-center gap-1.5">
      <Button variant="outline" size="sm" disabled={disabled || !hasPrevPage} data-testid={ids.paginationPrev} onClick={() => onPage(page - 1)}>{t("pagination.prev")}</Button>
      <span className="px-1 font-mono text-xs md:hidden">{t("pagination.pageOf", { page, total: totalPages })}</span>
      {pages.map((number, index) => <span className="hidden items-center gap-1 md:inline-flex" key={number}>
        {index > 0 && number - pages[index - 1] > 1 && <span aria-hidden="true">…</span>}
        <Button variant={number === page ? "secondary" : "ghost"} size="icon-sm" disabled={disabled}
          aria-current={number === page ? "page" : undefined}
          aria-label={t("pagination.pageNumber", { page: number })}
          data-testid={ids.paginationPage(number)} onClick={() => onPage(number)}>{number}</Button>
      </span>)}
      <Button variant="outline" size="sm" disabled={disabled || !hasNextPage} data-testid={ids.paginationNext} onClick={() => onPage(page + 1)}>{t("pagination.next")}</Button>
    </div>
  </nav>;
}
