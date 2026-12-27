import { pinoHttp } from "pino-http";
import { logger } from "../lib/logger.js";

export function safeRequestPath(url: string) {
  return (url.split("?")[0] ?? "/").replace(/\/[a-f0-9]{64}(?=\/|$)/gi, "/[redacted]");
}

export const httpLogger = pinoHttp({
  logger,
  serializers: {
    req: req => ({ id: req.id, method: req.method, path: safeRequestPath(req.url || "/") }),
    res: res => ({ statusCode: res.statusCode }),
  },
  customSuccessMessage: () => "Request completed",
  customErrorMessage: () => "Request failed",
});
