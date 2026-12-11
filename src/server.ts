import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { handleRhPublicWorkerRequest } from "./lib/intercorrencias-publicas.worker";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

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
      const url = new URL(request.url);
      if (url.pathname === "/api/public/rh-intercorrencia/health" && request.method === "GET") {
        const bindings = env && typeof env === "object" ? env as Record<string, unknown> : {};
        const status = {
          runtimeBindingsAvailable: Object.keys(bindings).length > 0,
          turnstileSecretConfigured: typeof bindings.TURNSTILE_SECRET_KEY === "string" && bindings.TURNSTILE_SECRET_KEY.length > 0,
          supabaseSecretConfigured: (
            typeof bindings.SUPABASE_SECRET_KEY === "string" && bindings.SUPABASE_SECRET_KEY.length > 0
          ) || (
            typeof bindings.SUPABASE_SERVICE_ROLE_KEY === "string" && bindings.SUPABASE_SERVICE_ROLE_KEY.length > 0
          ),
          supabaseUrlConfigured: typeof bindings.SUPABASE_URL === "string" && bindings.SUPABASE_URL.length > 0,
        };
        return new Response(JSON.stringify(status), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
      if (url.pathname === "/api/public/rh-intercorrencia") {
        return await handleRhPublicWorkerRequest(request, env);
      }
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
