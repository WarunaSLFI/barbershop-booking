export type OwnerSlot = { id: string; startsAt: string; bookingId: string | null };

async function request<T>(key: string, path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch('/api/owner' + path, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + key,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const issue = await response.json().catch(() => null);
    throw new Error(
      typeof issue?.message === 'string' ? issue.message : 'The owner API did not respond. Please try again.',
    );
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

export const ownerApi = {
  list: async (key: string) => (await request<{ slots: OwnerSlot[] }>(key, '/slots')).slots,
  add: (key: string, date: string, time: string) => request(key, '/slots', 'POST', { date, time }),
  close: (key: string, id: string) => request(key, '/slots/' + encodeURIComponent(id), 'DELETE'),
  move: (key: string, id: string, fromSlotId: string, toSlotId: string) =>
    request(key, '/bookings/' + encodeURIComponent(id) + '/move', 'POST', { fromSlotId, toSlotId }),
  cancel: (key: string, id: string, slotId: string) =>
    request(key, '/bookings/' + encodeURIComponent(id) + '/cancel', 'POST', { slotId }),
};
