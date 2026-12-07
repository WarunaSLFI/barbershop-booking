import type {
  ApiError,
  MoveBookingRequest,
  OpenSlotRequest,
  OpenSlotResponse,
  OwnerCancelRequest,
  OwnerSlotsResponse,
} from '../../shared/api-contract';

export type { OwnerSlot } from '../../shared/api-contract';

/** Sends `key` as the bearer credential, or no credential when it is null. */
async function request<T>(url: string, key: string | null, method = 'GET', body?: object): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      ...(key === null ? {} : { Authorization: 'Bearer ' + key }),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const issue = (await response.json().catch(() => null)) as Partial<ApiError> | null;
    throw new Error(
      typeof issue?.message === 'string' ? issue.message : 'The owner API did not respond. Please try again.',
    );
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

/** The owner routes under `basePath`. The owner key is sent only when the routes need one. */
function createOwnerApi(basePath: string, withKey: boolean) {
  const send = <T>(key: string, path: string, method?: string, body?: object) =>
    request<T>(basePath + path, withKey ? key : null, method, body);
  return {
    list: async (key: string) => (await send<OwnerSlotsResponse>(key, '/slots')).slots,
    add: (key: string, date: string, time: string) =>
      send<OpenSlotResponse>(key, '/slots', 'POST', { date, time } satisfies OpenSlotRequest),
    close: (key: string, id: string) => send<void>(key, '/slots/' + encodeURIComponent(id), 'DELETE'),
    move: (key: string, id: string, fromSlotId: string, toSlotId: string) =>
      send<void>(key, '/bookings/' + encodeURIComponent(id) + '/move', 'POST', {
        fromSlotId,
        toSlotId,
      } satisfies MoveBookingRequest),
    cancel: (key: string, id: string, slotId: string) =>
      send<void>(key, '/bookings/' + encodeURIComponent(id) + '/cancel', 'POST', {
        slotId,
      } satisfies OwnerCancelRequest),
  };
}

/** The real owner API. Every request carries the owner access key. */
export const ownerApi = createOwnerApi('/api/owner', true);

/** The hosted demo's shared schedule: the same owner routes without a key, plus a reset. */
export const ownerDemoApi = {
  ...createOwnerApi('/api/owner-demo', false),
  reset: () => request<void>('/api/owner-demo/reset', null, 'POST'),
};
