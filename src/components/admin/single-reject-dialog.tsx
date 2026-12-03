import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { maxAdminReasonLength } from "~/contracts/admin/observation-queue";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { adminTestIds as ids } from "./test-ids";

export function SingleRejectDialog({ domain, busy, error, reason, onReason, onClose, onSubmit }: {
  domain: string | null;
  busy: boolean;
  error: string;
  reason: string;
  onReason: (reason: string) => void;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const t = useTranslations("Admin");
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:max-w-md">
      <DialogTitle>{t("rejectDialog.title")}</DialogTitle>
      <DialogDescription>{t("rejectDialog.description", { domain: domain ?? t("queue.unknownDomain") })}</DialogDescription>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        if (!reason.trim() || reason.trim().length > maxAdminReasonLength) {
          setInvalid(true);
          input.current?.focus();
        } else onSubmit(reason.trim());
      }}>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{t("rejectDialog.presetsLabel")}</p>
          <div className="flex flex-wrap gap-2">{(t.raw("rejectDialog.presets") as string[]).map((preset) =>
            <Button key={preset} type="button" variant="outline" size="sm" disabled={busy}
              onClick={() => { onReason(preset); setInvalid(false); }}>{preset}</Button>)}</div>
        </div>
        <label className="block space-y-2 text-sm font-medium">
          <span>{t("rejectDialog.reasonLabel")}</span>
          <textarea ref={input} data-testid={ids.rejectReasonInput} aria-invalid={invalid} maxLength={maxAdminReasonLength} rows={4}
            value={reason} disabled={busy} onChange={(event) => { onReason(event.target.value); setInvalid(false); }}
            placeholder={t("rejectDialog.reasonPlaceholder")}
            className="block w-full rounded-lg border bg-transparent p-3 focus-visible:outline-2 focus-visible:outline-focus" />
        </label>
        {invalid && <p role="alert" className="text-sm text-danger">{t("rejectDialog.reasonRequired")}</p>}
        {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-3 text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" type="button" disabled={busy} onClick={onClose}>{t("rejectDialog.cancel")}</Button>
          <Button variant="destructive" data-testid={ids.rejectConfirm} disabled={busy}>
            {busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}
            {t(busy ? "rejectDialog.submitting" : "rejectDialog.confirm")}
          </Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
