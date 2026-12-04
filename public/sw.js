const CACHE_PREFIX = "tanu-tyura-shell-";
const RELEASE_CACHE_PREFIX = `${CACHE_PREFIX}release-`;
const METADATA_CACHE_NAME = `${CACHE_PREFIX}metadata`;
const APP_ROOT = new URL("./", self.registration.scope).toString();
const ACTIVE_CACHE_URL = new URL("__pwa__/active-cache", self.registration.scope).toString();
const PENDING_CACHE_URL = new URL("__pwa__/pending-cache", self.registration.scope).toString();
const REQUIRED_ASSETS_URL = new URL("__pwa__/required-assets", self.registration.scope).toString();
const MANIFEST_URL = new URL("manifest.webmanifest", self.registration.scope).toString();
const ESSENTIAL_ASSET_URLS = [
  MANIFEST_URL,
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
].map((value) => new URL(value, self.registration.scope).toString());
const PUBLIC_ASSET_HOSTS = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);
const PUBLIC_BUILD_ASSET_PATTERN = /^assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:css|js|mjs|woff2?|ttf|otf)$/i;
const SENSITIVE_QUERY_PARAMETERS = new Set([
  "token",
  "access_token",
  "code",
  "signature",
  "key",
  "api_key",
  "apikey",
]);
const PRIVATE_PATH_PATTERN = /\/(?:api|auth|rest|rpc|functions|storage|admin|profile|profiles|downloads?)(?:\/|$)/i;

const getHeader = (headers, name) => headers?.get?.(name) ?? null;

const hasPrivateRequestData = (request) =>
  Boolean(getHeader(request.headers, "authorization"))
  || Boolean(getHeader(request.headers, "x-api-key"))
  || Boolean(getHeader(request.headers, "apikey"))
  || Boolean(getHeader(request.headers, "cookie"));

const hasSensitiveQuery = (url) =>
  [...url.searchParams.keys()].some((name) =>
    SENSITIVE_QUERY_PARAMETERS.has(name.toLowerCase())
  );

const isPrivateUrl = (url) =>
  PRIVATE_PATH_PATTERN.test(url.pathname) || hasSensitiveQuery(url);

const scopePath = new URL(self.registration.scope).pathname;
const isPublicBuildAsset = (url) => {
  if (url.search) return false;
  const relativePath = url.pathname.slice(scopePath.length);
  return PUBLIC_BUILD_ASSET_PATTERN.test(relativePath);
};

const isPublicAssetUrl = (url) => {
  if (isPrivateUrl(url)) return false;
  if (PUBLIC_ASSET_HOSTS.has(url.hostname)) return true;
  if (url.origin !== self.location.origin) return false;
  return ESSENTIAL_ASSET_URLS.includes(url.toString()) || isPublicBuildAsset(url);
};

const isHandledRequest = (request, url) => {
  if (request.method !== "GET" || hasPrivateRequestData(request)) return false;
  if (request.mode === "navigate") {
    return url.origin === self.location.origin
      && url.pathname.startsWith(scopePath)
      && !isPrivateUrl(url);
  }
  if (!isPublicAssetUrl(url)) return false;
  if (url.origin !== self.location.origin) {
    return request.destination === "font" || request.destination === "style";
  }
  return true;
};

const isCacheableResponse = (request, url, response) => {
  if (!response || hasPrivateRequestData(request) || isPrivateUrl(url)) return false;
  if (response.type === "opaque") {
    return PUBLIC_ASSET_HOSTS.has(url.hostname)
      && (request.destination === "font" || request.destination === "style");
  }
  if (!response.ok || response.status === 206 || response.redirected) return false;

  const cacheControl = getHeader(response.headers, "cache-control")?.toLowerCase() ?? "";
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
  if (getHeader(response.headers, "set-cookie")) return false;

  if (request.mode === "navigate") {
    return getHeader(response.headers, "content-type")?.toLowerCase().includes("text/html") === true;
  }
  return isPublicAssetUrl(url);
};

// Same-origin build assets are immutable, public files. Some hosting layers
// attach `Vary: Origin` even to these files; Cache.put(url, response) stores a
// synthetic request without Origin, so a later browser request can miss.
// Normalize only these known-public same-origin assets before storing them.
const responseForCache = (request, url, response) => {
  if (
    response.type === "opaque"
    || url.origin !== self.location.origin
    || !isPublicAssetUrl(url)
  ) return response;

  const headers = new Headers(response.headers);
  const vary = headers.get("vary");

  if (vary) {
    const remaining = vary
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value && value.toLowerCase() !== "origin");

    if (remaining.length) {
      headers.set("vary", remaining.join(", "));
    } else {
      headers.delete("vary");
    }
  }

  return new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const requestFor = (url, destination = "") => ({
  url: url.toString(),
  method: "GET",
  mode: destination === "document" ? "navigate" : "same-origin",
  destination,
  headers: new Headers(),
});

const responseHasExpectedType = (url, response) => {
  if (!response || (!response.ok && response.type !== "opaque")) return false;
  if (response.type === "opaque") return PUBLIC_ASSET_HOSTS.has(url.hostname);

  const contentType = getHeader(response.headers, "content-type")?.toLowerCase() ?? "";
  if (url.toString() === APP_ROOT) return contentType.includes("text/html");
  if (/\.css$/i.test(url.pathname)) return contentType.includes("text/css");
  if (/\.(?:js|mjs)$/i.test(url.pathname)) {
    return contentType.includes("javascript") || contentType.includes("ecmascript");
  }
  if (/\.webmanifest$/i.test(url.pathname)) {
    return contentType.includes("json") || contentType.includes("manifest");
  }
  if (/\.(?:png|jpe?g|gif|webp|svg|ico)$/i.test(url.pathname)) {
    return contentType.startsWith("image/");
  }
  return true;
};

const fetchAndStore = async (cache, value, destination = "") => {
  const url = value instanceof URL ? value : new URL(value, APP_ROOT);
  const inferredDestination = destination
    || (url.hostname === "fonts.googleapis.com" ? "style" : "")
    || (url.hostname === "fonts.gstatic.com" ? "font" : "");
  const request = requestFor(url, inferredDestination);
  const allowed = inferredDestination === "document"
    ? isHandledRequest(request, url)
    : isPublicAssetUrl(url);
  if (!allowed) return false;

  const response = await fetch(url.toString(), {
    cache: "reload",
    credentials: url.origin === self.location.origin ? "same-origin" : "omit",
  });
  if (
    !isCacheableResponse(request, url, response)
    || !responseHasExpectedType(url, response)
  ) {
    throw new Error(`Resposta inválida para recurso público: ${url.pathname}`);
  }
  await cache.put(url.toString(), responseForCache(request, url, response));
  return true;
};

const shellAssetUrls = (html) => [
  ...new Set(
    [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => new URL(match[1], APP_ROOT))
      .filter((url) => url.origin === self.location.origin && isPublicAssetUrl(url))
      .map((url) => url.toString()),
  ),
];

const readTextEntry = async (cache, key) => {
  const response = await cache.match(key);
  return response ? response.text() : null;
};

const readRequiredUrls = async (cache) => {
  const response = await cache.match(REQUIRED_ASSETS_URL);
  if (!response) return null;
  try {
    const values = await response.json();
    return Array.isArray(values) && values.every((value) => typeof value === "string")
      ? values
      : null;
  } catch {
    return null;
  }
};

const readActiveCacheName = async () => {
  const metadata = await caches.open(METADATA_CACHE_NAME);
  return readTextEntry(metadata, ACTIVE_CACHE_URL);
};

const validateShellCache = async (cacheName) => {
  if (!cacheName) return false;
  const cache = await caches.open(cacheName);
  const requiredUrls = await readRequiredUrls(cache);
  if (!Array.isArray(requiredUrls) || !requiredUrls.includes(APP_ROOT)) return false;
  if (!ESSENTIAL_ASSET_URLS.every((url) => requiredUrls.includes(url))) return false;

  const responses = await Promise.all(requiredUrls.map(async (value) => {
    if (typeof value !== "string") return false;
    const url = new URL(value);
    const response = await cache.match(value);
    return responseHasExpectedType(url, response);
  }));
  if (!responses.every(Boolean)) return false;

  const shellResponse = await cache.match(APP_ROOT);
  const html = await shellResponse.text();
  const referencedAssets = shellAssetUrls(html);
  return referencedAssets.every((url) => requiredUrls.includes(url));
};

const hasReadyShell = async () => validateShellCache(await readActiveCacheName());

const createCandidateCacheName = () =>
  `${RELEASE_CACHE_PREFIX}${Date.now()}-${crypto.randomUUID()}`;

const cacheApplicationShell = async () => {
  const candidateCacheName = createCandidateCacheName();
  const candidate = await caches.open(candidateCacheName);

  try {
    const shellResponse = await fetch(APP_ROOT, {
      cache: "reload",
      credentials: "same-origin",
    });
    const shellRequest = requestFor(new URL(APP_ROOT), "document");
    if (
      !isCacheableResponse(shellRequest, new URL(APP_ROOT), shellResponse)
      || !responseHasExpectedType(new URL(APP_ROOT), shellResponse)
    ) {
      throw new Error("Não foi possível obter um shell público válido.");
    }

    const html = await shellResponse.clone().text();
    const essentialUrls = [...new Set([
      APP_ROOT,
      ...shellAssetUrls(html),
      ...ESSENTIAL_ASSET_URLS,
    ])];
    await candidate.put(APP_ROOT, responseForCache(shellRequest, new URL(APP_ROOT), shellResponse));
    await Promise.all(
      essentialUrls
        .filter((url) => url !== APP_ROOT)
        .map((url) => fetchAndStore(candidate, url)),
    );
    await candidate.put(REQUIRED_ASSETS_URL, new Response(
      JSON.stringify(essentialUrls),
      { headers: { "content-type": "application/json" } },
    ));

    if (!await validateShellCache(candidateCacheName)) {
      throw new Error("O cache candidato não contém um shell completo.");
    }

    const metadata = await caches.open(METADATA_CACHE_NAME);
    await metadata.put(PENDING_CACHE_URL, new Response(candidateCacheName));
  } catch (error) {
    await caches.delete(candidateCacheName);
    throw error;
  }
};

self.addEventListener("install", (event) => {
  event.waitUntil(cacheApplicationShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const metadata = await caches.open(METADATA_CACHE_NAME);
    const candidateCacheName = await readTextEntry(metadata, PENDING_CACHE_URL);
    if (!await validateShellCache(candidateCacheName)) {
      if (candidateCacheName) await caches.delete(candidateCacheName);
      throw new Error("O novo cache não contém um shell offline completo.");
    }

    await metadata.put(ACTIVE_CACHE_URL, new Response(candidateCacheName));
    await metadata.delete(PENDING_CACHE_URL);

    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) =>
          name.startsWith(CACHE_PREFIX)
          && name !== METADATA_CACHE_NAME
          && name !== candidateCacheName
        )
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

const reply = (event, value) => {
  event.ports?.[0]?.postMessage(value);
};

self.addEventListener("message", (event) => {
  if (event.data?.type === "CHECK_OFFLINE_READY") {
    event.waitUntil(hasReadyShell().then((ready) => reply(event, { ready })));
    return;
  }
  if (event.data?.type !== "CACHE_APP_RESOURCES" || !Array.isArray(event.data.urls)) return;

  event.waitUntil((async () => {
    const activeCacheName = await readActiveCacheName();
    if (!await validateShellCache(activeCacheName)) {
      reply(event, { ok: false, ready: false });
      return;
    }

    const cache = await caches.open(activeCacheName);
    const requiredUrls = await readRequiredUrls(cache);
    if (!requiredUrls) {
      reply(event, { ok: false, ready: false });
      return;
    }
    const urls = event.data.urls
      .map((value) => new URL(value, APP_ROOT))
      .filter((url) => url.toString() !== APP_ROOT)
      .filter((url) => !requiredUrls.includes(url.toString()))
      .filter(isPublicAssetUrl);
    const results = await Promise.all(urls.map(async (url) => {
      try {
        return await fetchAndStore(cache, url);
      } catch {
        return false;
      }
    }));
    reply(event, {
      ok: results.every(Boolean),
      ready: await validateShellCache(activeCacheName),
    });
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (!isHandledRequest(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const activeCacheName = await readActiveCacheName();
      const cache = activeCacheName ? await caches.open(activeCacheName) : null;
      try {
        const response = await fetch(request);
        if (isCacheableResponse(request, url, response)) return response;
        return (await cache?.match(APP_ROOT)) || response;
      } catch {
        return (await cache?.match(APP_ROOT)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const activeCacheName = await readActiveCacheName();
    const cache = activeCacheName ? await caches.open(activeCacheName) : null;
    const cached = await cache?.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (cache && isCacheableResponse(request, url, response)) {
        await cache.put(request, responseForCache(request, url, response));
      }
      return response;
    } catch {
      return Response.error();
    }
  })());
});
