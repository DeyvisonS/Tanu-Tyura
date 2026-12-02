export type ServiceWorkerReply = {
  ok?: boolean;
  ready?: boolean;
};

export const postServiceWorkerMessage = (
  worker: ServiceWorker,
  message: object,
  timeoutMs = 8000,
): Promise<ServiceWorkerReply | null> =>
  new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (reply: ServiceWorkerReply | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(reply);
    };
    const timeout = window.setTimeout(() => finish(null), timeoutMs);

    channel.port1.onmessage = (event: MessageEvent<ServiceWorkerReply>) => {
      finish(event.data ?? null);
    };
    try {
      worker.postMessage(message, [channel.port2]);
    } catch {
      finish(null);
    }
  });
