import { useState, type FormEvent } from 'react';
import { createOwnerSample } from './ownerSample';
import { ownerApi, type OwnerSlot } from './ownerApi';
import { SHOP_TIME_ZONE } from './schedule';

const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: SHOP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const slotLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: SHOP_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});
const label = (slot: OwnerSlot) => slotLabel.format(new Date(slot.startsAt));
const hours = Array.from(
  { length: 48 },
  (_, index) => String(Math.floor(index / 2)).padStart(2, '0') + ':' + (index % 2 ? '30' : '00'),
);
type Edit = { kind: 'close' | 'cancel' | 'move'; slot: OwnerSlot };

export function OwnerDashboard({ sampleDemo = false }: { sampleDemo?: boolean } = {}) {
  const [sample] = useState(() => (sampleDemo ? createOwnerSample() : null));
  const api = sample?.api ?? ownerApi;
  const [key, setKey] = useState('');
  const [draftKey, setDraftKey] = useState('');
  const [date, setDate] = useState(() => sample?.tomorrow ?? localDate.format(new Date()));
  const [time, setTime] = useState('09:00');
  const [slots, setSlots] = useState<OwnerSlot[]>(() => sample?.initialSlots ?? []);
  const [filter, setFilter] = useState<'all' | 'booked'>('all');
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

  return (
    <main className="shell">
      <header className="masthead">
        <div className="identity">
          <span className="monogram" aria-hidden="true">
            B
          </span>{' '}
          Barbershop Booking
        </div>
        <a className="view-link" href="/">
          Customer view
        </a>
      </header>
      <section className="hero" aria-labelledby="owner-title">
        <p className="eyebrow">02 / THE SHOP</p>
        <h1 id="owner-title">Owner dashboard.</h1>
        <p className="hero-copy">Set your availability and manage upcoming bookings.</p>
      </section>
      {sample && (
        <p className="booking-notice">
          Sample owner demo. Changes stay on this page and reset when you refresh. They never affect customer bookings.
        </p>
      )}
      {error && (
        <p className="owner-message booking-notice" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="owner-message booking-success" role="status">
          {notice}
        </p>
      )}
      {!sample && !key ? (
        <form className="panel owner-auth" onSubmit={unlock}>
          <h2>Unlock the dashboard</h2>
          <label>
            Owner access key
            <input
              required
              type="password"
              autoComplete="off"
              value={draftKey}
              disabled={busy}
              onChange={(event) => setDraftKey(event.target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Unlocking…' : 'Unlock dashboard'}
          </button>
          <p className="demo-note">Local preview. The key is cleared when you reload or lock the dashboard.</p>
        </form>
      ) : (
        <div className="owner-layout">
          <section className="panel owner-schedule" aria-labelledby="owner-schedule-title">
            <div className="section-lead">
              <div>
                <p className="eyebrow">HELSINKI TIME</p>
                <h2 id="owner-schedule-title">Upcoming schedule</h2>
              </div>
              <button
                type="button"
                className="mini-action"
                disabled={busy}
                onClick={() => void run(async () => {}, '')}
              >
                Refresh
              </button>
            </div>
            <div className="owner-filters" aria-label="Schedule view">
              <button
                type="button"
                className="mini-action"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                All slots ({slots.length})
              </button>
              <button
                type="button"
                className="mini-action"
                aria-pressed={filter === 'booked'}
                onClick={() => setFilter('booked')}
              >
                Bookings ({booked})
              </button>
            </div>
            {visible.length === 0 ? (
              <p className="empty owner-row">No {filter === 'all' ? 'upcoming slots' : 'upcoming bookings'}.</p>
            ) : (
              <ul className="owner-list">
                {visible.map((slot) => (
                  <li key={slot.id} className="owner-row">
                    <div>
                      <strong>{label(slot)}</strong>
                      <span className="owner-status">{slot.bookingId ? 'Booked' : 'Available'}</span>
                    </div>
                    <div className="owner-actions">
                      {slot.bookingId ? (
                        <>
                          <button
                            type="button"
                            className="mini-action"
                            disabled={busy || available.length === 0}
                            onClick={() => beginEdit('move', slot)}
                          >
                            Change time
                          </button>
                          <button
                            type="button"
                            className="mini-action"
                            disabled={busy}
                            onClick={() => beginEdit('cancel', slot)}
                          >
                            Cancel booking
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="mini-action"
                          disabled={busy}
                          onClick={() => beginEdit('close', slot)}
                        >
                          Close slot
                        </button>
                      )}
                    </div>
                    {edit?.slot.id === slot.id && (
                      <form className="owner-edit" onSubmit={confirmEdit}>
                        {edit.kind === 'move' ? (
                          <div>
                            <label htmlFor="owner-destination">New Helsinki time</label>
                            <select
                              id="owner-destination"
                              required
                              disabled={busy}
                              value={destination}
                              onChange={(event) => setDestination(event.target.value)}
                            >
                              <option value="">Choose an available slot</option>
                              {available.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {label(option)}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <p>
                            {edit.kind === 'cancel'
                              ? 'Cancel this booking and reopen the time?'
                              : 'Close this time so customers cannot book it?'}
                          </p>
                        )}
                        <div className="owner-actions">
                          <button
                            type="submit"
                            className="mini-action accent"
                            disabled={busy || (edit.kind === 'move' && !destination)}
                          >
                            {edit.kind === 'move'
                              ? 'Move booking'
                              : edit.kind === 'cancel'
                                ? 'Yes, cancel booking'
                                : 'Yes, close slot'}
                          </button>
                          <button type="button" className="mini-action" disabled={busy} onClick={() => setEdit(null)}>
                            Go back
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel owner-add" aria-labelledby="owner-add-title">
            <p className="eyebrow">30 MIN / HAIRCUT</p>
            <h2 id="owner-add-title">Add a slot</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => api.add(key, date, time), 'Slot added.');
              }}
            >
              <label>
                Date
                <input
                  type="date"
                  required
                  min={localDate.format(new Date())}
                  disabled={busy}
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label htmlFor="owner-new-time">Time</label>
              <select
                id="owner-new-time"
                disabled={busy}
                value={time}
                onChange={(event) => setTime(event.target.value)}
              >
                {hours.map((hour) => (
                  <option key={hour}>{hour}</option>
                ))}
              </select>
              <button type="submit" className="primary" disabled={busy}>
                Add slot
              </button>
            </form>
            <p className="demo-note">Add times for the next 14 days. All times are Helsinki time.</p>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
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
              }}
            >
              {sample ? 'Reset sample schedule' : 'Lock dashboard'}
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
