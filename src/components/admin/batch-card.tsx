import { CheckCircle2, LoaderCircle, ShieldAlert } from "lucide-react";
import { useId } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { adminQueueSources, type AdminObservationBatch } from "~/contracts/admin/observation-queue";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { CopyControl } from "~/components/directory/copy-control";
import { SelectionCheckbox } from "./batch-selection";
import { adminTestIds as ids } from "./test-ids";

export function BatchCard({ batch, selected, selectionDisabled, busy, locked, failure, onToggle, onApprove, onReject }: {
  batch: AdminObservationBatch;
  selected: boolean;
  selectionDisabled: boolean;
  busy: boolean;
  locked: boolean;
  failure?: "blocked" | "temporary";
  onToggle: (range: boolean) => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const t = useTranslations("Admin");
  const format = useFormatter();
  const complianceId = useId();
  const { batchId, display, summary, zeroSecretCheck: safe, status, review } = batch;
  const domain = display.domain ?? t("queue.unknownDomain");
  const timestamp = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium", timeStyle: "short" });
  const pending = status === "pending";
  const source = adminQueueSources.find((source) => source === batch.source);
  return <article data-testid={ids.batchCard(batchId)}
    className={`flex min-w-0 rounded-xl border bg-surface ${selected ? "bg-brand/5 ring-1 ring-inset ring-brand/80" : ""} ${safe ? "" : "border-danger/30"}`}>
    {pending && <div className="pt-1 sm:pt-2">
      <SelectionCheckbox checked={selected} data-testid={ids.batchCheckbox(batchId)} disabled={selectionDisabled}
        aria-label={t("selection.checkboxLabel", { domain })} aria-describedby={complianceId} onToggle={onToggle} />
    </div>}
    <div className={`min-w-0 flex-1 p-3 sm:p-5 ${pending ? "pl-0 sm:pl-0" : ""}`}>
      {failure && <p className={`mb-2 text-xs font-medium ${failure === "blocked" ? "text-danger" : "text-warning"}`}>{t(`receipt.${failure}Inline`)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 font-semibold break-words">{display.names.join(", ") || domain}</h2>
        <Badge variant="outline" className="max-w-full font-mono text-xs">
          {source ? t(`filters.sources.${source}`) : batch.source}
        </Badge>
        {!pending && <Badge variant="outline">{t(`queue.${status}`)}</Badge>}
        <span id={complianceId} className={`inline-flex items-center gap-1.5 text-xs sm:ml-auto ${safe ? "text-success" : "text-danger"}`}>
          {safe ? <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" /> : <ShieldAlert size={14} className="shrink-0" aria-hidden="true" />}
          {t(safe ? "queue.zeroSecretPass" : "queue.zeroSecretFail")}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="font-mono tabular-nums text-muted-foreground">{t("queue.contents", {
          sites: summary.siteCandidates, endpoints: summary.endpointCandidates,
          models: summary.modelCandidates + summary.modelRouteCandidates, prices: summary.priceCandidates,
        })}</span>
        {summary.riskReviewItems > 0 && <span className="text-warning">{t("queue.riskItems", { count: summary.riskReviewItems })}</span>}
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 border-t pt-3 text-xs sm:grid-cols-2 lg:grid-cols-[1.1fr_0.7fr_1fr_1.6fr]">
        <div><dt className="text-muted-foreground">{t("queue.domainLabel")}</dt><dd className="mt-1 font-mono break-all">{domain}</dd></div>
        <div><dt className="text-muted-foreground">{t("queue.siteTypeLabel")}</dt><dd className="mt-1 font-mono break-words">{display.siteTypes.join(", ") || "—"}</dd></div>
        <div><dt className="text-muted-foreground">{t("queue.submittedAtLabel")}</dt><dd className="mt-1 font-mono tabular-nums">{timestamp(batch.generatedAt)}</dd></div>
        <div><dt className="text-muted-foreground">{t("queue.endpointsLabel")}</dt><dd className="mt-1 space-y-1 font-mono">
          {display.endpoints.map(({ url, kind }, index) => {
            const id = `${batchId}-${index}`;
            return <div key={id} className="flex min-w-0 items-center gap-1">
              <span className="min-w-0 truncate" title={url}>{kind} · {url}</span>
              <CopyControl text={url} kind="address" testId={ids.endpointCopy(id)} compact />
            </div>;
          })}
        </dd></div>
      </dl>
      {review && <p className="mt-3 border-t pt-3 text-xs break-words text-muted-foreground">{timestamp(review.reviewedAt)} · {review.reason}</p>}
      {pending && <div className="mt-3 flex flex-wrap justify-end gap-2 border-t pt-3">
        {!safe && <span className="mr-auto self-center text-xs text-danger">{t("queue.noSecretHint")}</span>}
        <Button size="sm" variant="outline" disabled={locked || busy} data-testid={ids.rejectButton(batchId)} onClick={onReject}>
          {t(failure === "blocked" ? "receipt.switchToReject" : "queue.reject")}
        </Button>
        <Button size="sm" disabled={locked || busy || !safe || failure === "blocked"} data-testid={ids.approveButton(batchId)} onClick={onApprove}>
          {busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}
          {t(busy ? "queue.approving" : "queue.approve")}
        </Button>
      </div>}
    </div>
  </article>;
}
