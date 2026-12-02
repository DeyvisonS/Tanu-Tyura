import {
  postServiceWorkerMessage,
  type ServiceWorkerReply,
} from "./serviceWorkerClient.ts";

type ServiceWorkerMessenger = (
  worker: ServiceWorker,
  message: object,
  timeoutMs?: number,
) => Promise<ServiceWorkerReply | null>;

export type ServiceWorkerBootstrapOptions = {
  baseUrl: string;
  isDevelopment: boolean;
  serviceWorkers?: ServiceWorkerContainer;
  origin?: string;
  resourceUrls?: string[];
  timeoutMs?: number;
  sendMessage?: ServiceWorkerMessenger;
};

const withTimeout = <T,>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T,
): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), timeoutMs)),
  ]);

export const prepareServiceWorker = async ({
  baseUrl,
  isDevelopment,
  serviceWorkers = navigator.serviceWorker,
  origin = window.location.origin,
  resourceUrls = performance.getEntriesByType("resource").map((entry) => entry.name),
  timeoutMs = 12000,
  sendMessage = postServiceWorkerMessage,
}: ServiceWorkerBootstrapOptions): Promise<ServiceWorkerRegistration | null> => {
  if (isDevelopment || !serviceWorkers) return null;

  try {
    await serviceWorkers.register(`${baseUrl}sw.js`, {
      scope: baseUrl,
      updateViaCache: "none",
    });

    const registration = await withTimeout(
      serviceWorkers.ready,
      timeoutMs,
      null as unknown as ServiceWorkerRegistration,
    );
    if (!registration?.active) return null;

    await withTimeout(
      new Promise<void>((resolve) => {
        if (serviceWorkers.controller) return resolve();
        const handleControllerChange = () => {
          serviceWorkers.removeEventListener("controllerchange", handleControllerChange);
          resolve();
        };
        serviceWorkers.addEventListener("controllerchange", handleControllerChange, { once: true });
      }),
      timeoutMs,
      undefined,
    );

    const publicAssetHosts = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);
    const publicResourceUrls = resourceUrls.filter((value) => {
      const resourceUrl = new URL(value, origin);
      return resourceUrl.origin === origin || publicAssetHosts.has(resourceUrl.hostname);
    });
    const worker = serviceWorkers.controller ?? registration.active;
    if (!worker) return null;

    const preparation = await sendMessage(
      worker,
      {
        type: "CACHE_APP_RESOURCES",
        urls: publicResourceUrls,
      },
      timeoutMs,
    );
    if (!preparation?.ok || !preparation.ready) return null;
    return registration;
  } catch (error) {
    console.error("[Tanu-Tyura] Falha ao preparar o Service Worker", error);
    return null;
  }
};
