import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const APP_ROOT = "https://app.test/base/";
const METADATA_CACHE = "tanu-tyura-shell-metadata";
const ACTIVE_CACHE_URL = `${APP_ROOT}__pwa__/active-cache`;

class MemoryCache {
  entries = new Map<string, Response>();

  async put(key: string | Request, response: Response) {
    this.entries.set(typeof key === "string" ? key : key.url, response.clone());
  }

  async match(key: string | Request) {
    return this.entries.get(typeof key === "string" ? key : key.url)?.clone();
  }

  async delete(key: string | Request) {
    return this.entries.delete(typeof key === "string" ? key : key.url);
  }
}

const createHarness = async (
  fetchImplementation: (input: string | Request | { url: string }) => Promise<Response>,
) => {
  const listeners = new Map<string, (event: any) => void>();
  const stores = new Map<string, MemoryCache>();
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new MemoryCache());
      return stores.get(name)!;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const serviceWorker = {
    registration: { scope: APP_ROOT },
    location: new URL(`${APP_ROOT}sw.js`),
    clients: { claim: async () => undefined },
    skipWaiting: async () => undefined,
    addEventListener: (type: string, listener: (event: any) => void) => {
      listeners.set(type, listener);
    },
  };
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, {
    self: serviceWorker,
    caches,
    fetch: fetchImplementation,
    crypto: webcrypto,
    URL,
    Headers,
    Request,
    Response,
    Set,
    Promise,
    Date,
    console,
  });

  const dispatchExtendable = async (type: string, event: Record<string, unknown> = {}) => {
    let completion = Promise.resolve();
    listeners.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => {
        completion = promise.then(() => undefined);
      },
    });
    await completion;
  };
  const dispatchFetch = async (request: Record<string, unknown>) => {
    let responsePromise: Promise<Response> | undefined;
    listeners.get("fetch")?.({
      request,
      respondWith: (promise: Promise<Response>) => {
        responsePromise = promise;
      },
    });
    return responsePromise ? responsePromise : null;
  };
  const activeCacheName = async () => {
    const metadata = await caches.open(METADATA_CACHE);
    const response = await metadata.match(ACTIVE_CACHE_URL);
    return response?.text() ?? null;
  };
  const activeCache = async () => {
    const name = await activeCacheName();
    assert.ok(name);
    return caches.open(name);
  };

  return {
    activeCache,
    activeCacheName,
    caches,
    dispatchExtendable,
    dispatchFetch,
    stores,
  };
};

const htmlResponse = (body: string) => new Response(body, {
  status: 200,
  headers: { "content-type": "text/html; charset=utf-8" },
});

const publicResponse = (value: string) => {
  const url = new URL(value, APP_ROOT);
  if (url.toString() === APP_ROOT) {
    return htmlResponse(
      '<script src="./assets/index-ABCDEFGH.js"></script>'
      + '<link rel="stylesheet" href="./assets/index-ABCDEFGH.css">',
    );
  }
  if (url.pathname.endsWith(".js")) {
    return new Response("javascript", {
      status: 200,
      headers: { "content-type": "application/javascript" },
    });
  }
  if (url.pathname.endsWith(".css")) {
    return new Response("css", {
      status: 200,
      headers: { "content-type": "text/css" },
    });
  }
  if (url.pathname.endsWith(".webmanifest")) {
    return new Response("{}", {
      status: 200,
      headers: { "content-type": "application/manifest+json" },
    });
  }
  return new Response("image", {
    status: 200,
    headers: { "content-type": url.pathname.endsWith(".svg") ? "image/svg+xml" : "image/png" },
  });
};

const installAndActivate = async (
  harness: Awaited<ReturnType<typeof createHarness>>,
) => {
  await harness.dispatchExtendable("install");
  await harness.dispatchExtendable("activate");
};

const postMessage = async (
  harness: Awaited<ReturnType<typeof createHarness>>,
  data: object,
) => {
  const messages: unknown[] = [];
  await harness.dispatchExtendable("message", {
    data,
    ports: [{ postMessage: (message: unknown) => messages.push(message) }],
  });
  return messages[0] as { ok?: boolean; ready?: boolean };
};

test("manifesto PWA contém os campos e ícones obrigatórios", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  );

  assert.equal(manifest.name, "Tanu-Tyura");
  assert.equal(manifest.short_name, "Tanu-Tyura");
  assert.equal(manifest.lang, "pt-BR");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.theme_color);
  assert.ok(manifest.background_color);
  assert.deepEqual(
    manifest.icons.map((icon: { sizes: string }) => icon.sizes),
    ["192x192", "512x512"],
  );
  for (const icon of manifest.icons as Array<{ src: string; sizes: string }>) {
    const file = await readFile(new URL(`../public/${icon.src.replace("./", "")}`, import.meta.url));
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(file.readUInt32BE(16), width);
    assert.equal(file.readUInt32BE(20), height);
  }
});

test("instala em subdiretório e reabre o shell armazenado sem internet", async () => {
  let online = true;
  const harness = await createHarness(async (input) => {
    if (!online) throw new Error("offline");
    return publicResponse(typeof input === "string" ? input : input.url);
  });

  await installAndActivate(harness);
  const cache = await harness.activeCache();
  assert.ok(await cache.match(`${APP_ROOT}manifest.webmanifest`));
  assert.ok(await cache.match(`${APP_ROOT}icons/icon-192.png`));
  assert.ok(await cache.match(`${APP_ROOT}assets/index-ABCDEFGH.js`));

  online = false;
  const response = await harness.dispatchFetch({
    url: `${APP_ROOT}modulos`,
    method: "GET",
    mode: "navigate",
    destination: "document",
    headers: new Headers(),
  });
  assert.equal(response?.status, 200);
  assert.match(await response!.text(), /index-ABCDEFGH\.js/);
});

test("falha de nova instalação nunca remove o cache ativo, sem depender de versão manual", async () => {
  let failNewAsset = false;
  const harness = await createHarness(async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (failNewAsset && url.endsWith("index-ABCDEFGH.js")) {
      return new Response("erro", { status: 503 });
    }
    return publicResponse(url);
  });
  await installAndActivate(harness);
  const previousName = await harness.activeCacheName();
  const previousCache = await harness.activeCache();
  const previousHtml = await (await previousCache.match(APP_ROOT))!.text();

  failNewAsset = true;
  await assert.rejects(harness.dispatchExtendable("install"));

  assert.equal(await harness.activeCacheName(), previousName);
  assert.equal(await (await previousCache.match(APP_ROOT))!.text(), previousHtml);
  assert.equal(harness.stores.has(previousName!), true);
});

test("navegação com HTML novo e asset quebrado não sobrescreve o shell ativo", async () => {
  let deploymentChanged = false;
  const harness = await createHarness(async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (deploymentChanged && url === APP_ROOT) {
      return htmlResponse('<script src="./assets/new-IJKLMNOP.js"></script>');
    }
    if (deploymentChanged && url.endsWith("new-IJKLMNOP.js")) {
      return new Response("erro", { status: 503 });
    }
    return publicResponse(url);
  });
  await installAndActivate(harness);
  const cache = await harness.activeCache();
  const previousHtml = await (await cache.match(APP_ROOT))!.text();

  deploymentChanged = true;
  const navigation = await harness.dispatchFetch({
    url: APP_ROOT,
    method: "GET",
    mode: "navigate",
    destination: "document",
    headers: new Headers(),
  });
  assert.match(await navigation!.text(), /new-IJKLMNOP/);
  await harness.dispatchFetch({
    url: `${APP_ROOT}assets/new-IJKLMNOP.js`,
    method: "GET",
    mode: "same-origin",
    destination: "script",
    headers: new Headers(),
  });

  assert.equal(await (await cache.match(APP_ROOT))!.text(), previousHtml);
  assert.equal(await cache.match(`${APP_ROOT}assets/new-IJKLMNOP.js`), undefined);
});

test("CACHE_APP_RESOURCES ignora a raiz e falha sem alterar o HTML ativo", async () => {
  let deploymentChanged = false;
  const harness = await createHarness(async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith("broken-QRSTUVWX.js")) return new Response("erro", { status: 500 });
    if (deploymentChanged && url.endsWith("index-ABCDEFGH.js")) {
      return new Response("javascript alterado", {
        status: 200,
        headers: { "content-type": "application/javascript" },
      });
    }
    return publicResponse(url);
  });
  await installAndActivate(harness);
  const cache = await harness.activeCache();
  const previousHtml = await (await cache.match(APP_ROOT))!.text();
  const previousJavaScript = await (
    await cache.match(`${APP_ROOT}assets/index-ABCDEFGH.js`)
  )!.text();

  deploymentChanged = true;
  const reply = await postMessage(harness, {
    type: "CACHE_APP_RESOURCES",
    urls: [
      APP_ROOT,
      `${APP_ROOT}assets/index-ABCDEFGH.js`,
      `${APP_ROOT}assets/broken-QRSTUVWX.js`,
    ],
  });

  assert.equal(reply.ok, false);
  assert.equal(reply.ready, true);
  assert.equal(await (await cache.match(APP_ROOT))!.text(), previousHtml);
  assert.equal(
    await (await cache.match(`${APP_ROOT}assets/index-ABCDEFGH.js`))!.text(),
    previousJavaScript,
  );
});

test("CHECK_OFFLINE_READY rejeita shell sem JavaScript ou CSS essencial", async () => {
  const harness = await createHarness(async (input) =>
    publicResponse(typeof input === "string" ? input : input.url)
  );
  await installAndActivate(harness);
  const cache = await harness.activeCache();

  await cache.delete(`${APP_ROOT}assets/index-ABCDEFGH.js`);
  assert.equal((await postMessage(harness, { type: "CHECK_OFFLINE_READY" })).ready, false);

  await cache.put(
    `${APP_ROOT}assets/index-ABCDEFGH.js`,
    publicResponse(`${APP_ROOT}assets/index-ABCDEFGH.js`),
  );
  await cache.delete(`${APP_ROOT}assets/index-ABCDEFGH.css`);
  assert.equal((await postMessage(harness, { type: "CHECK_OFFLINE_READY" })).ready, false);
});

test("não armazena recurso personalizado da mesma origem mesmo com HTTP 200", async () => {
  const harness = await createHarness(async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.includes("avatar-QRSTUVWX.png")) {
      return new Response("perfil", {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    }
    return publicResponse(url);
  });
  await installAndActivate(harness);
  const cache = await harness.activeCache();

  const reply = await postMessage(harness, {
    type: "CACHE_APP_RESOURCES",
    urls: [`${APP_ROOT}assets/avatar-QRSTUVWX.png`],
  });

  assert.equal(reply.ok, true);
  assert.equal(cache.entries.has(`${APP_ROOT}assets/avatar-QRSTUVWX.png`), false);
});

test("não armazena asset com parâmetros sensíveis", async () => {
  const harness = await createHarness(async (input) =>
    publicResponse(typeof input === "string" ? input : input.url)
  );
  await installAndActivate(harness);
  const cache = await harness.activeCache();
  const personalizedUrl = `${APP_ROOT}assets/index-ABCDEFGH.js?usuario=123`;
  const sensitiveUrl = `${APP_ROOT}assets/index-ABCDEFGH.js?access_token=segredo`;

  await postMessage(harness, {
    type: "CACHE_APP_RESOURCES",
    urls: [sensitiveUrl, personalizedUrl],
  });

  assert.equal(cache.entries.has(sensitiveUrl), false);
  assert.equal(cache.entries.has(personalizedUrl), false);
});

test("não armazena Supabase, resposta inválida ou request autenticado", async () => {
  const harness = await createHarness(async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith("broken-QRSTUVWX.js")) return new Response("erro", { status: 500 });
    return publicResponse(url);
  });
  await installAndActivate(harness);
  const cache = await harness.activeCache();

  await postMessage(harness, {
    type: "CACHE_APP_RESOURCES",
    urls: [
      "https://project.supabase.co/rest/v1/perfil",
      `${APP_ROOT}assets/broken-QRSTUVWX.js`,
    ],
  });
  assert.equal(cache.entries.has("https://project.supabase.co/rest/v1/perfil"), false);
  assert.equal(cache.entries.has(`${APP_ROOT}assets/broken-QRSTUVWX.js`), false);

  const authenticated = await harness.dispatchFetch({
    url: `${APP_ROOT}assets/account-ABCDEFGH.js`,
    method: "GET",
    mode: "same-origin",
    destination: "script",
    headers: new Headers({ authorization: "Bearer privado" }),
  });
  assert.equal(authenticated, null);
});

test("mantém cache adicional para assets públicos com hash", async () => {
  const harness = await createHarness(async (input) =>
    publicResponse(typeof input === "string" ? input : input.url)
  );
  await installAndActivate(harness);
  const lazyUrl = `${APP_ROOT}assets/lazy-QRSTUVWX.js`;

  const reply = await postMessage(harness, {
    type: "CACHE_APP_RESOURCES",
    urls: [lazyUrl],
  });

  assert.equal(reply.ok, true);
  assert.equal(reply.ready, true);
  assert.ok(await (await harness.activeCache()).match(lazyUrl));
});

test("normaliza Vary: Origin em assets públicos same-origin para recuperação offline", async () => {
  let online = true;
  const harness = await createHarness(async (input) => {
    if (!online) throw new Error("offline");
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith(".css")) {
      return new Response("body { color: red; }", {
        status: 200,
        headers: {
          "content-type": "text/css",
          "vary": "Origin",
          "access-control-allow-origin": "https://app.test",
        },
      });
    }
    return publicResponse(url);
  });

  await installAndActivate(harness);
  const cache = await harness.activeCache();
  const cssUrl = `${APP_ROOT}assets/index-ABCDEFGH.css`;
  const storedCss = await cache.match(cssUrl);

  assert.ok(storedCss);
  assert.equal(storedCss.headers.get("vary"), null);
  assert.match(await storedCss.text(), /color: red/);

  online = false;
  const response = await harness.dispatchFetch({
    url: cssUrl,
    method: "GET",
    mode: "same-origin",
    destination: "style",
    headers: new Headers({ origin: "https://app.test" }),
  });

  assert.equal(response?.status, 200);
  assert.match(await response!.text(), /color: red/);
});
