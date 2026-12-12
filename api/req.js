export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") || "*",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    const url = new URL(request.url);
    const target = url.searchParams.get("url");
    if (!target) {
      return new Response("Please Provide Proxy URL", { status: 400 });
    }

    let targetUrl;
    try {
      targetUrl = new URL(target);
      if (!["http:", "https:"].includes(targetUrl.protocol)) {
        return new Response("Invalid Protocol", { status: 400 });
      }
    } catch {
      return new Response("Invalid URL", { status: 400 });
    }

    try {
      const hasBody = !["GET", "HEAD"].includes(request.method);
      const reqHeaders = new Headers(request.headers);
      const stripExact = new Set([
        "host",
        "origin",
        "referer",
        "forwarded",
        "x-real-ip",
        "x-invocation-id",
        "true-client-ip",
        "connection",
        "keep-alive",
        "transfer-encoding",
        "upgrade"
      ]);
      const stripPrefixes = ["cf-", "x-forwarded-", "x-vercel-", "x-middleware-"];
      for (const key of [...reqHeaders.keys()]) {
        const lower = key.toLowerCase();
        if (stripExact.has(lower) || stripPrefixes.some((p) => lower.startsWith(p))) {
          reqHeaders.delete(key);
        }
      }

      const init = {
        method: request.method,
        headers: reqHeaders,
        redirect: "manual"
      };
      if (hasBody) {
        init.body = request.body;
        init.duplex = "half";
      }

      const req = new Request(targetUrl.toString(), init);
      const response = await fetch(req);
      const resph = new Headers(response.headers);
      resph.delete("content-encoding");
      resph.delete("content-length");
      resph.set("Access-Control-Allow-Origin", "*");
      resph.set("Access-Control-Expose-Headers", "*");

      const location = resph.get("location");
      if (location) {
        const resolved = new URL(location, targetUrl).toString();
        const proxied = new URL(url.origin + url.pathname);
        proxied.searchParams.set("url", resolved);
        resph.set("location", proxied.toString());
      }

      const noBody = [101, 204, 205, 304].includes(response.status);
      return new Response(noBody ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: resph
      });
    } catch (e) {
      return new Response("Error: " + e.message, { status: 500 });
    }
  }
};
