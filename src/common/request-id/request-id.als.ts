import { AsyncLocalStorage } from 'async_hooks';

/** Per-request correlation context (Design §7.2). */
export type RequestIdStore = { requestId: string };

export const requestIdAls = new AsyncLocalStorage<RequestIdStore>();

export function getRequestId(): string | undefined {
  return requestIdAls.getStore()?.requestId;
}
