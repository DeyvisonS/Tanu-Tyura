import assert from "node:assert/strict";
import test from "node:test";
import { isOfflineShellReady } from "../src/lib/offlineRuntime.ts";
import { prepareServiceWorker } from "../src/lib/serviceWorkerBootstrap.ts";

const installWindowStub = () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      clearTimeout,
      location: { origin: "https://app.test" },
      setTimeout,
    },
  });
  return () => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  };
};

const createServiceWorkerContainer = (
  ready: Promise<ServiceWorkerRegistration>,
) => {
  const worker = {} as ServiceWorker;
  const registration = { active: worker } as ServiceWorkerRegistration;
  const registrations: Array<{ scriptURL: string; scope?: string }> = [];
  const serviceWorkers = {
    controller: worker,
    ready,
    register: async (scriptURL: string, options?: RegistrationOptions) => {
      registrations.push({ scriptURL, scope: options?.scope });
      return registration;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as ServiceWorkerContainer;
  return { registrations, serviceWorkers, worker };
};

test("bootstrap exige ok e ready antes de confirmar preparação", async () => {
  const restoreWindow = installWindowStub();
  try {
    const worker = {} as ServiceWorker;
    const registration = { active: worker } as ServiceWorkerRegistration;
    const { registrations, serviceWorkers } = createServiceWorkerContainer(
      Promise.resolve(registration),
    );

    const rejected = await prepareServiceWorker({
      baseUrl: "/tanu/",
      isDevelopment: false,
      origin: "https://app.test",
      resourceUrls: ["https://app.test/tanu/assets/index-ABCDEFGH.js"],
      serviceWorkers,
      sendMessage: async () => ({ ok: false, ready: true }),
      timeoutMs: 10,
    });
    assert.equal(rejected, null);
    assert.deepEqual(registrations, [{
      scriptURL: "/tanu/sw.js",
      scope: "/tanu/",
    }]);

    const accepted = await prepareServiceWorker({
      baseUrl: "/tanu/",
      isDevelopment: false,
      origin: "https://app.test",
      resourceUrls: ["https://app.test/tanu/assets/index-ABCDEFGH.js"],
      serviceWorkers,
      sendMessage: async (_activeWorker, message) => {
        assert.deepEqual(message, {
          type: "CACHE_APP_RESOURCES",
          urls: ["https://app.test/tanu/assets/index-ABCDEFGH.js"],
        });
        return { ok: true, ready: true };
      },
      timeoutMs: 10,
    });
    assert.equal(accepted, registration);
  } finally {
    restoreWindow();
  }
});

test("bootstrap encerra por timeout sem bloquear a aplicação", async () => {
  const restoreWindow = installWindowStub();
  try {
    const { serviceWorkers } = createServiceWorkerContainer(
      new Promise<ServiceWorkerRegistration>(() => undefined),
    );
    const startedAt = Date.now();
    const result = await prepareServiceWorker({
      baseUrl: "/",
      isDevelopment: false,
      serviceWorkers,
      timeoutMs: 5,
    });

    assert.equal(result, null);
    assert.ok(Date.now() - startedAt < 500);
  } finally {
    restoreWindow();
  }
});

class FakePort {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  peer?: FakePort;

  close() {}

  postMessage(data: unknown) {
    queueMicrotask(() => this.peer?.onmessage?.({ data }));
  }
}

class FakeMessageChannel {
  port1 = new FakePort();
  port2 = new FakePort();

  constructor() {
    this.port1.peer = this.port2;
    this.port2.peer = this.port1;
  }
}

const withBrowserMessagingStubs = async (
  worker: { postMessage: (message: object, ports: FakePort[]) => void },
  callback: () => Promise<void>,
) => {
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const previousChannel = Object.getOwnPropertyDescriptor(globalThis, "MessageChannel");
  const restoreWindow = installWindowStub();
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        controller: worker,
        ready: Promise.resolve({ active: worker }),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    },
  });
  Object.defineProperty(globalThis, "MessageChannel", {
    configurable: true,
    value: FakeMessageChannel,
  });

  try {
    await callback();
  } finally {
    restoreWindow();
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (previousChannel) Object.defineProperty(globalThis, "MessageChannel", previousChannel);
    else Reflect.deleteProperty(globalThis, "MessageChannel");
  }
};

test("offlineRuntime confirma prontidão pela resposta do MessageChannel", async () => {
  await withBrowserMessagingStubs(
    {
      postMessage: (_message, ports) => {
        ports[0].postMessage({ ready: true });
      },
    },
    async () => {
      assert.equal(await isOfflineShellReady(20), true);
    },
  );
});

test("offlineRuntime retorna falso quando o MessageChannel expira", async () => {
  await withBrowserMessagingStubs(
    { postMessage: () => undefined },
    async () => {
      assert.equal(await isOfflineShellReady(5), false);
    },
  );
});
