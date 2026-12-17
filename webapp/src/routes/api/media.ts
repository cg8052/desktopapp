import { createFileRoute } from "@tanstack/react-router";

function publicHttps(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)
  ) {
    return null;
  }
  return url;
}

async function proxy(request: Request): Promise<Response> {
  const target = publicHttps(new URL(request.url).searchParams.get("u") ?? "");
  if (!target) return new Response("Bad media link", { status: 400 });
  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);
  headers.set(
    "user-agent",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  );
  headers.set("accept", "*/*");
  let upstream: Response;
  try {
    upstream = await fetch(target, { headers, redirect: "follow" });
  } catch {
    return new Response("Could not reach that file", { status: 502 });
  }
  if (!publicHttps(upstream.url)) return new Response("Bad media link", { status: 400 });
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok && upstream.status !== 206) {
    return new Response("Could not load that file", { status: 502 });
  }
  if (!type.startsWith("video/") && !type.startsWith("image/")) {
    return new Response("That link is not a picture or video", { status: 415 });
  }
  const out = new Headers();
  out.set("content-type", type);
  out.set("accept-ranges", upstream.headers.get("accept-ranges") ?? "bytes");
  out.set("cache-control", "public, max-age=3600");
  for (const name of ["content-length", "content-range"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export const Route = createFileRoute("/api/media")({
  server: {
    handlers: {
      GET: ({ request }) => proxy(request),
    },
  },
});
