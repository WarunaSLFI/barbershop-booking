import { useEffect, useRef, useState } from 'react';
import {
  BookingNotCancellable,
  cancelBooking,
  fetchBookingStatus,
  fetchSlots,
  saveBooking,
  SlotUnavailable,
} from './bookingApi';
import { readBooking, rememberBooking, type ConfirmedBooking } from './bookingSession';
import { groupSlots, labelDate, type ApiSlot } from './schedule';

type Availability = { status: 'loading' | 'failed' } | { status: 'ready'; slots: ApiSlot[] };

export function BookingScreen({ hostedDemo = false }: { hostedDemo?: boolean } = {}) {
  const [availability, setAvailability] = useState<Availability>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [dayId, setDayId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(readBooking);
  const [checking, setChecking] = useState(() => Boolean(confirmed));
  const [action, setAction] = useState<'booking' | 'cancelling' | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchSlots(controller.signal).then(
      (slots) => {
        if (!controller.signal.aborted) setAvailability({ status: 'ready', slots });
      },
      () => {
        if (!controller.signal.aborted) setAvailability({ status: 'failed' });
      },
    );
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const saved = readBooking();
    if (!saved) return;
    const controller = new AbortController();
    fetchBookingStatus(saved, controller.signal)
      .then(({ startsAt, cancelled }) => {
        if (controller.signal.aborted) return;
        if (cancelled) {
          setConfirmed(null);
          rememberBooking(null);
          setCancelled(true);
          setAvailability({ status: 'loading' });
          setRefresh((value) => value + 1);
        } else {
          const day = groupSlots([{ id: saved.bookingId, startsAt }])[0];
          const latest = { ...saved, dayId: day.id, time: day.slots[0].time };
          setConfirmed(latest);
          rememberBooking(latest);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('Could not check for changes. Reload to try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, []);

  const days = availability.status === 'ready' ? groupSlots(availability.slots) : [];
  const day = days.find((item) => item.id === dayId) ?? days[0];
  const slot = day?.slots.find((item) => item.id === selectedId);
  const controlsLocked = action !== null || Boolean(confirmed);

  function refreshSlots() {
    setSelectedId(null);
    setAvailability({ status: 'loading' });
    setRefresh((value) => value + 1);
  }

  function updateConfirmation(booking: ConfirmedBooking | null) {
    setConfirmed(booking);
    rememberBooking(booking);
  }

  async function confirmBooking() {
    if (!day || !slot || inFlight.current) return;
    inFlight.current = true;
    setAction('booking');
    setNotice('');
    setCancelled(false);
    try {
      const cancellation = await saveBooking(slot.id);
      updateConfirmation({ ...cancellation, dayId: day.id, time: slot.time });
      setAvailability((current) =>
        current.status === 'ready'
          ? { status: 'ready', slots: current.slots.filter((item) => item.id !== slot.id) }
          : current,
      );
      setSelectedId(null);
    } catch (error) {
      setNotice(
        error instanceof SlotUnavailable
          ? 'That time is no longer available. Please choose another.'
          : 'We couldn’t verify the booking. Check the refreshed times before trying again.',
      );
      refreshSlots();
    } finally {
      inFlight.current = false;
      setAction(null);
    }
  }

  async function confirmCancellation() {
    if (!confirmed || inFlight.current) return;
    inFlight.current = true;
    setAction('cancelling');
    setNotice('');
    try {
      await cancelBooking(confirmed);
      updateConfirmation(null);
      setCancelled(true);
      setAskCancel(false);
      refreshSlots();
    } catch (error) {
      if (error instanceof BookingNotCancellable) {
        setNotice('This booking is no longer available to cancel.');
        updateConfirmation(null);
        setAskCancel(false);
        refreshSlots();
      } else {
        setNotice('Couldn’t verify the cancellation. Please try again.');
      }
    } finally {
      inFlight.current = false;
      setAction(null);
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
        {hostedDemo ? (
          <a className="view-link" href="/owner-demo">
            Try as owner
          </a>
        ) : (
          <a className="view-link" href="/owner">
            Owner view
          </a>
        )}
      </header>

      <section className="hero" aria-labelledby="page-title">
        <p className="eyebrow">01 / THE APPOINTMENT</p>
        <h1 id="page-title">Book a haircut.</h1>
        <p className="hero-copy">Pick a day and find a time that works for you.</p>
      </section>

      {hostedDemo && (
        <p className="booking-notice">
          Portfolio demo only. All times are sample slots; no real appointments are made.
        </p>
      )}
      <div className="booking-layout">
        <section className="panel availability" aria-labelledby="times-title">
          <div className="section-lead">
            <div>
              <p className="eyebrow">THE SCHEDULE</p>
              <h2 id="times-title">Choose a time</h2>
            </div>
            <span className="timezone">Helsinki time</span>
          </div>
          {availability.status === 'loading' ? (
            <p className="empty" role="status">
              Loading available times…
            </p>
          ) : availability.status === 'failed' ? (
            <>
              <p className="empty" role="alert">
                Couldn’t load the schedule.
              </p>
              <button type="button" className="primary" onClick={refreshSlots}>
                Try again
              </button>
            </>
          ) : !day ? (
            <p className="empty" role="status">
              No times available in the next two weeks.
            </p>
          ) : (
            <>
              <fieldset disabled={controlsLocked}>
                <legend>Day</legend>
                <div className="days">
                  {days.map((item) => (
                    <button
                      className="date-button"
                      key={item.id}
                      type="button"
                      aria-pressed={day.id === item.id}
                      aria-label={labelDate(item.id)}
                      onClick={() => {
                        setDayId(item.id);
                        setSelectedId(null);
                      }}
                    >
                      <span>{item.weekday}</span>
                      <strong>{item.date}</strong>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset disabled={controlsLocked}>
                <legend>Time</legend>
                <div className="times">
                  {day.slots.map((item) => (
                    <button
                      className="time-button"
                      key={item.id}
                      type="button"
                      aria-pressed={selectedId === item.id}
                      onClick={() => {
                        setSelectedId(item.id);
                        setNotice('');
                      }}
                    >
                      {item.time}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          )}
        </section>

        <aside className="panel summary" aria-labelledby="summary-title">
          <p className="eyebrow">30 MIN / HAIRCUT</p>
          <h2 id="summary-title">Your appointment</h2>
          <div className="selection" aria-live="polite">
            {checking ? (
              <span>Checking your booking…</span>
            ) : confirmed ? (
              <>
                <strong>Booking confirmed</strong>
                <span>
                  {labelDate(confirmed.dayId)} at {confirmed.time}
                </span>
              </>
            ) : day && slot ? (
              <>
                <strong>{labelDate(day.id)}</strong>
                <span>{slot.time} · Helsinki time</span>
              </>
            ) : (
              <span>Pick an available time to continue.</span>
            )}
          </div>
          {notice && (
            <p className="booking-notice" role="alert">
              {notice}
            </p>
          )}
          {cancelled && (
            <p className="booking-success" role="status">
              Booking cancelled.
            </p>
          )}
          {confirmed ? (
            askCancel ? (
              <div className="cancel-actions">
                <p>Cancel this appointment and release the time?</p>
                <button
                  type="button"
                  className="primary danger"
                  disabled={action !== null}
                  onClick={confirmCancellation}
                >
                  {action === 'cancelling' ? 'Cancelling…' : 'Yes, cancel booking'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={action !== null}
                  onClick={() => {
                    setAskCancel(false);
                    setNotice('');
                  }}
                >
                  Keep booking
                </button>
              </div>
            ) : (
              <button type="button" className="secondary" disabled={checking} onClick={() => setAskCancel(true)}>
                Cancel booking
              </button>
            )
          ) : (
            <button type="button" className="primary" disabled={!slot || action !== null} onClick={confirmBooking}>
              {action === 'booking' ? 'Saving booking…' : 'Confirm booking'}
            </button>
          )}
          <p className="demo-note">Saved to the local database. No real appointment is made.</p>
        </aside>
      </div>
    </main>
  );
}
