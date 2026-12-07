import { useEffect, useState, type FormEvent } from 'react';
import { ownerApi, ownerDemoApi, type OwnerSlot } from '../api/ownerApi';
import { localDate } from '../lib/ownerFormat';

export type Edit = { kind: 'close' | 'cancel' | 'move'; slot: OwnerSlot };
export type ScheduleFilter = 'all' | 'booked';

/** Tomorrow in shop time. The demo's sample schedule starts there. */
function tomorrow() {
  const today = Date.parse(localDate.format(new Date()) + 'T00:00:00Z');
  return new Date(today + 86_400_000).toISOString().slice(0, 10);
}

const message = (issue: unknown, fallback: string) => (issue instanceof Error ? issue.message : fallback);

/**
 * Owner dashboard state: listing slots and running schedule changes. The real dashboard
 * unlocks with the owner access key; the hosted demo opens its shared demo schedule.
 */
export function useOwnerSchedule(demo: boolean) {
  const api = demo ? ownerDemoApi : ownerApi;
  const [key, setKey] = useState('');
  const [draftKey, setDraftKey] = useState('');
  const [date, setDate] = useState(() => (demo ? tomorrow() : localDate.format(new Date())));
  const [time, setTime] = useState('09:00');
  const [slots, setSlots] = useState<OwnerSlot[]>([]);
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [destination, setDestination] = useState('');
  // The demo needs no key, so it loads its schedule straight away.
  const [loading, setLoading] = useState(demo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const available = slots.filter((slot) => !slot.bookingId);
  const booked = slots.length - available.length;
  const visible = filter === 'all' ? slots : slots.filter((slot) => slot.bookingId);

  useEffect(() => {
    if (!demo) return;
    let active = true;
    ownerDemoApi
      .list('')
      .then(
        (list) => {
          if (active) setSlots(list);
        },
        (issue: unknown) => {
          if (active) setError(message(issue, 'Could not load the demo schedule.'));
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [demo]);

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
      setError(message(issue, 'Could not open the dashboard.'));
    } finally {
      setBusy(false);
    }
  }

  // Every change reloads the schedule afterwards, so the list always matches the database.
  async function run(work: () => Promise<unknown>, success: string) {
    if (busy || loading) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await work();
      setEdit(null);
      setDestination('');
      setNotice(success);
    } catch (issue) {
      setError(message(issue, 'Could not update the schedule.'));
    }
    try {
      setSlots(await api.list(key));
    } catch {
      setError((current) =>
        current ? current + ' The schedule could not refresh.' : 'The schedule could not refresh.',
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

  function lock() {
    setKey('');
    setSlots([]);
    setEdit(null);
    setDestination('');
    setFilter('all');
    setNotice('');
    setError('');
  }

  function resetDemo() {
    setFilter('all');
    setDate(tomorrow());
    setTime('09:00');
    void run(() => ownerDemoApi.reset(), 'Demo schedule reset.');
  }

  return {
    isDemo: demo,
    unlocked: demo || Boolean(key),
    loading,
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
    busy: busy || loading,
    error,
    notice,
    unlock,
    refresh: () => void run(async () => {}, ''),
    beginEdit,
    confirmEdit,
    addSlot,
    lockOrReset: demo ? resetDemo : lock,
  };
}
