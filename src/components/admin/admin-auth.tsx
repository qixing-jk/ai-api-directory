import { Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { adminTestIds as ids } from "./test-ids";

function TokenForm({ reauth = false, error, loading, onSubmit, children }: {
  reauth?: boolean;
  error: string;
  loading: boolean;
  onSubmit: (token: string) => void;
  children?: ReactNode;
}) {
  const t = useTranslations("Admin");
  const [token, setToken] = useState("");
  const [visible, setVisible] = useState(false);
  const tokenId = reauth ? ids.reauthTokenInput : ids.tokenInput;
  return <form data-testid={reauth ? undefined : ids.authForm} className="mt-3 space-y-4" onSubmit={(event) => {
    event.preventDefault();
    if (!loading && token.trim()) onSubmit(token.trim());
  }}>
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={tokenId}>{t("auth.tokenLabel")}</label>
      <div className="relative">
        <Input id={tokenId} data-testid={tokenId} type={visible ? "text" : "password"} autoComplete="current-password"
          placeholder={t("auth.tokenPlaceholder")} value={token} onChange={(event) => setToken(event.target.value)}
          aria-invalid={Boolean(error)} disabled={loading} className="pr-11" />
        <button type="button" aria-label={t(visible ? "auth.hideToken" : "auth.showToken")}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground focus-visible:outline-2 focus-visible:outline-focus"
          onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </div>
    </div>
    {error && <p data-testid={reauth ? undefined : ids.authError} role="alert" className="text-sm text-danger">{error}</p>}
    <div className={reauth ? "flex flex-wrap justify-end gap-2" : ""}>
      {children}
      <Button data-testid={reauth ? ids.reauthSubmit : ids.authSubmit}
        className={reauth ? undefined : "w-full"} disabled={loading || !token.trim()}>
        {loading && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}
        {t(loading ? "auth.submitting" : reauth ? "reauth.submit" : "auth.submit")}
      </Button>
    </div>
  </form>;
}

export function AdminAuthGate({ configured, checking, loading, error, onCheck, onSubmit }: {
  configured: boolean | null;
  checking: boolean;
  loading: boolean;
  error: string;
  onCheck: () => void;
  onSubmit: (token: string) => void;
}) {
  const t = useTranslations("Admin");
  if (configured === null) return <div role="status" aria-label={t("queue.loading")} className="mx-auto mt-12 max-w-md rounded-xl border bg-surface p-8 motion-safe:animate-pulse" />;
  return <section className="mx-auto mt-2 max-w-md rounded-xl border bg-surface p-7 shadow-sm sm:p-8">
    <div className="mb-5 flex size-11 items-center justify-center rounded-lg bg-surface-muted"><KeyRound aria-hidden="true" /></div>
    <h1 className="text-xl font-semibold tracking-tight">{t("auth.title")}</h1>
    {configured ? <>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{t("auth.subtitle")}</p>
      <TokenForm error={error} loading={loading} onSubmit={onSubmit} />
    </> : <>
      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      <div data-testid={ids.unconfiguredBanner} className="mt-6 rounded-lg border border-warning/30 bg-warning/8 p-4">
        <h2 className="text-sm font-medium">{t("auth.serverUnconfiguredTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("auth.serverUnconfiguredDesc")}</p>
        <Button className="mt-4" variant="outline" disabled={checking} onClick={onCheck}>
          {checking ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {t(checking ? "auth.checking" : "auth.recheck")}
        </Button>
      </div>
    </>}
  </section>;
}

export function ReauthDialog({ progress, error, loading, onSubmit, onExit }: {
  progress?: { done: number; remaining: number };
  error: string;
  loading: boolean;
  onSubmit: (token: string) => void;
  onExit: () => void;
}) {
  const t = useTranslations("Admin");
  return <Dialog open>
    <DialogContent data-testid={ids.reauthDialog} showCloseButton={false}
      onEscapeKeyDown={(event) => event.preventDefault()} onInteractOutside={(event) => event.preventDefault()}>
      <DialogTitle>{t("reauth.title")}</DialogTitle>
      <DialogDescription role="alert">{progress
        ? t(progress.done ? "reauth.interrupted" : "reauth.beforeDecision", progress)
        : t("auth.sessionExpired")}</DialogDescription>
      <TokenForm reauth error={error} loading={loading} onSubmit={onSubmit}>
        <Button type="button" variant="outline" data-testid={ids.reauthExit} disabled={loading} onClick={onExit}>{t("reauth.exit")}</Button>
      </TokenForm>
    </DialogContent>
  </Dialog>;
}
