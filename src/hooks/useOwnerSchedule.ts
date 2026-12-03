import { useState, type FormEvent } from 'react';
import { ownerApi, type OwnerSlot } from '../api/ownerApi';
import { createOwnerSample } from '../lib/ownerSample';
import { localDate } from '../lib/ownerFormat';

export type Edit = { kind: 'close' | 'cancel' | 'move'; slot: OwnerSlot };
export type ScheduleFilter = 'all' | 'booked';

/** Owner dashboard state: unlocking with the access key, listing slots and running schedule changes. */
export function useOwnerSchedule(sampleDemo: boolean) {
  const [sample] = useState(() => (sampleDemo ? createOwnerSample() : null));
  const api = sample?.api ?? ownerApi;
  const [key, setKey] = useState('');
  const [draftKey, setDraftKey] = useState('');
  const [date, setDate] = useState(() => sample?.tomorrow ?? localDate.format(new Date()));
  const [time, setTime] = useState('09:00');
  const [slots, setSlots] = useState<OwnerSlot[]>(() => sample?.initialSlots ?? []);
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const available = slots.filter((slot) => !slot.bookingId);
  const booked = slots.length - available.length;
  const visible = filter === 'all' ? slots : slots.filter((slot) => slot.bookingId);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const provided = draftKey.trim();
      setSlots(await api.list(provided));
      setKey(provided);
      setDraftKey('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not open the dashboard.');
    } finally {
      setBusy(false);
    }
  }

  // Every change reloads the schedule afterwards, so the list always matches the database.
  async function run(work: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await work();
      setEdit(null);
      setDestination('');
      setNotice(success);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not update the schedule.');
    }
    try {
      setSlots(await api.list(key));
    } catch {
      setError((message) =>
        message ? message + ' The schedule could not refresh.' : 'The schedule could not refresh.',
      );
    } finally {
      setBusy(false);
    }
  }

  function beginEdit(kind: Edit['kind'], slot: OwnerSlot) {
    setEdit({ kind, slot });
    setDestination('');
    setError('');
    setNotice('');
  }

  function confirmEdit(event: FormEvent) {
    event.preventDefault();
    if (!edit) return;
    const { kind, slot } = edit;
    if (kind === 'close') void run(() => api.close(key, slot.id), 'Slot closed.');
    if (kind === 'cancel' && slot.bookingId) {
      const bookingId = slot.bookingId;
      void run(() => api.cancel(key, bookingId, slot.id), 'Booking cancelled. The slot is open again.');
    }
    if (kind === 'move' && slot.bookingId && destination) {
      const bookingId = slot.bookingId;
      void run(() => api.move(key, bookingId, slot.id, destination), 'Booking moved. The original slot is open again.');
    }
  }

  function addSlot(event: FormEvent) {
    event.preventDefault();
    void run(() => api.add(key, date, time), 'Slot added.');
  }

  function lockOrReset() {
    setKey('');
    setSlots(sample?.reset() ?? []);
    setEdit(null);
    setDestination('');
    setFilter('all');
    setNotice(sample ? 'Sample schedule reset.' : '');
    setError('');
    if (sample) {
      setDate(sample.tomorrow);
      setTime('09:00');
    }
  }

  return {
    isSample: Boolean(sample),
    unlocked: Boolean(sample) || Boolean(key),
    draftKey,
    setDraftKey,
    date,
    setDate,
    time,
    setTime,
    slots,
    visible,
    available,
    booked,
    filter,
    setFilter,
    edit,
    cancelEdit: () => setEdit(null),
    destination,
    setDestination,
    busy,
    error,
    notice,
    unlock,
    refresh: () => void run(async () => {}, ''),
    beginEdit,
    confirmEdit,
    addSlot,
    lockOrReset,
  };
}
