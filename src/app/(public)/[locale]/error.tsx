"use client";

import { useTranslations } from "next-intl";
import { Button } from "~/components/ui/button";
import { directoryTestIds as ids } from "~/components/directory/test-ids";

export default function PublicError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Directory");

  return (
    <main
      data-testid={ids.unavailable}
      className="mx-auto flex min-h-[60vh] max-w-3xl flex-col justify-center px-6 py-16"
    >
      <h1 className="text-3xl font-semibold tracking-tight">
        {t("errorTitle")}
      </h1>
      <p className="mt-3 text-muted-foreground">{t("errorDescription")}</p>
      <div className="mt-6">
        <Button data-testid={ids.retry} type="button" onClick={reset}>
          {t("tryAgain")}
        </Button>
      </div>
    </main>
  );
}
