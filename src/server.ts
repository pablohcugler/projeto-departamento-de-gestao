import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import {
  getRhPublicWorkerHealth,
  handleRhPublicWorkerRequest,
} from "./lib/intercorrencias-publicas.worker";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

type RequestWithCloudflareRuntime = Request & {
  runtime?: {
    cloudflare?: {
      env?: unknown;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
};

function getRequestCloudflareEnv(request: Request): unknown {
  const runtime = (request as RequestWithCloudflareRuntime).runtime;
  const runtimeEnv = runtime?.cloudflare?.env;
  return runtimeEnv && typeof runtimeEnv === "object" ? runtimeEnv : undefined;
}

function getRelevantBindingNames(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.keys(value).filter((name) =>
    /TURNSTILE|SUPABASE|RH_INTERCORRENCIA/i.test(name),
  ).sort();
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
      const url = new URL(request.url);
      // Nitro's Cloudflare preset calls this server entry with the Request only.
      // Cloudflare bindings are attached to request.runtime.cloudflare.env.
      const requestEnv = getRequestCloudflareEnv(request);
      const runtimeEnv = requestEnv ?? env;
      if (url.pathname === "/api/public/rh-intercorrencia/health" && request.method === "GET") {
        const status = {
          ...getRhPublicWorkerHealth(runtimeEnv),
          requestCloudflareRuntimeAvailable: Boolean((request as RequestWithCloudflareRuntime).runtime?.cloudflare),
          requestCloudflareEnvAvailable: requestEnv !== undefined,
          runtimeBindingNames: getRelevantBindingNames(runtimeEnv),
          requestRuntimeBindingNames: getRelevantBindingNames(requestEnv),
          fetchArgumentBindingNames: getRelevantBindingNames(env),
          processEnvBindingNames: getRelevantBindingNames(
            typeof process !== "undefined" ? process.env : undefined,
          ),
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
        return await handleRhPublicWorkerRequest(request, runtimeEnv);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, runtimeEnv, ctx);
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
