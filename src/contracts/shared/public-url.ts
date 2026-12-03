import { z } from "zod";
import { validatePublicSourceUrl } from "~/domain/privacy/url-policy";

// Preserve public path prefixes, including /v1 and /openai/v1.
export const publicDirectoryUrlSchema = z
  .string()
  .transform((value, context) => {
    const result = validatePublicSourceUrl(value, { rejectQueryAndHash: true });
    if (!result.ok) {
      context.addIssue({ code: "custom", message: result.reason });
      return z.NEVER;
    }
    const url = new URL(result.value);
    const hostname = url.hostname.replace(/\.$/, "");
    const reservedHost =
      /(^|\.)(example\.(com|org|net)|example|invalid|test)$/i;
    if (url.protocol !== "https:" || reservedHost.test(hostname)) {
      context.addIssue({
        code: "custom",
        message: "Directory URLs require a real public HTTPS host",
      });
      return z.NEVER;
    }
    return result.value;
  });
