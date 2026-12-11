import "./lib/error-capture";

import { env as cloudflareEnv } from "cloudflare:workers";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type WorkerEnvironment = Record<string, unknown>;

const SERVER_BINDING_NAMES = [
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "RH_INTERCORRENCIA_PUBLIC_RATE_SECRET",
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

// Cloudflare's supported env module is the source of truth for Worker bindings.
// The fetch argument is retained as a fallback for adapters that pass env directly.
// Copy only the required server-side values into process.env for generated server
// integrations such as the Supabase admin client. Never serialize these values.
function synchronizeWorkerBindings(rawEnv: unknown) {
  if (typeof process === "undefined" || !process.env) return;

  const importedEnv = cloudflareEnv as unknown as WorkerEnvironment;
  const passedEnv =
    rawEnv && typeof rawEnv === "object"
      ? (rawEnv as WorkerEnvironment)
      : {};

  for (const name of SERVER_BINDING_NAMES) {
    const importedValue = importedEnv[name];
    const passedValue = passedEnv[name];
    const value =
      (typeof importedValue === "string" && importedValue.trim() ? importedValue : undefined) ??
      (typeof passedValue === "string" && passedValue.trim() ? passedValue : undefined);

    if (value) {
      process.env[name] = value;
    }
  }
}

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      synchronizeWorkerBindings(env);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
