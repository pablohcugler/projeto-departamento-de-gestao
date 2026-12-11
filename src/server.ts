import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type WorkerEnvironment = Record<string, unknown>;
type RequestWithCloudflareRuntime = Request & {
  runtime?: {
    cloudflare?: {
      env?: WorkerEnvironment;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
};

const SERVER_BINDING_NAMES = [
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET_KEY",
  "RH_INTERCORRENCIA_PUBLIC_RATE_SECRET",
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

// The Worker entrypoint is the only layer that receives Cloudflare's env argument.
// Forward these bindings into the request runtime consumed by Nitro/TanStack and
// process.env consumed by the generated Supabase server client.
function attachWorkerEnvironment(request: Request, rawEnv: unknown): Request {
  if (!rawEnv || typeof rawEnv !== "object") return request;

  const workerEnv = rawEnv as WorkerEnvironment;
  const requestWithRuntime = request as RequestWithCloudflareRuntime;
  const currentRuntime = requestWithRuntime.runtime ?? {};
  const currentCloudflare = currentRuntime.cloudflare ?? {};
  const nextRuntime = {
    ...currentRuntime,
    cloudflare: {
      ...currentCloudflare,
      env: workerEnv,
    },
  };

  try {
    Object.defineProperty(requestWithRuntime, "runtime", {
      configurable: true,
      enumerable: false,
      writable: true,
      value: nextRuntime,
    });
  } catch {
    try {
      requestWithRuntime.runtime = nextRuntime;
    } catch {
      // Nitro may provide a non-configurable runtime accessor; process.env below
      // remains the fallback for server functions and generated server clients.
    }
  }

  if (typeof process !== "undefined" && process.env) {
    for (const name of SERVER_BINDING_NAMES) {
      const value = workerEnv[name];
      if (typeof value === "string" && value.length > 0) {
        try {
          process.env[name] = value;
        } catch {
          // Some runtimes expose a read-only process.env; direct request bindings
          // remain available through request.runtime.cloudflare.env.
        }
      }
    }
  }

  return requestWithRuntime;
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
      const requestWithBindings = attachWorkerEnvironment(request, env);
      const handler = await getServerEntry();
      const response = await handler.fetch(requestWithBindings, env, ctx);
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
