import { useEffect, useRef, useState } from 'react';
import { fetchSlots, saveBooking, SlotUnavailable } from './bookingApi';
import { groupSlots, labelDate, type ApiSlot } from './schedule';

type Choice = { dayId: string; time: string };
type Availability =
  | { status: 'loading' | 'failed' }
  | { status: 'ready'; slots: ApiSlot[] };

export function BookingScreen() {
  const [availability, setAvailability] = useState<Availability>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [dayId, setDayId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Choice | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchSlots(controller.signal).then(
      (slots) => { if (!controller.signal.aborted) setAvailability({ status: 'ready', slots }); },
      () => { if (!controller.signal.aborted) setAvailability({ status: 'failed' }); },
    );
    return () => controller.abort();
  }, [refresh]);

  const days = availability.status === 'ready' ? groupSlots(availability.slots) : [];
  const day = days.find((item) => item.id === dayId) ?? days[0];
  const slot = day?.slots.find((item) => item.id === selectedId);
  const controlsLocked = saving || Boolean(confirmed);

  function refreshSlots() {
    setSelectedId(null);
    setAvailability({ status: 'loading' });
    setRefresh((value) => value + 1);
  }

  async function confirmBooking() {
    if (!day || !slot || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setNotice('');
    try {
      await saveBooking(slot.id);
      setConfirmed({ dayId: day.id, time: slot.time });
      setAvailability((current) => current.status === 'ready'
        ? { status: 'ready', slots: current.slots.filter((item) => item.id !== slot.id) }
        : current);
      setSelectedId(null);
    } catch (error) {
      setNotice(error instanceof SlotUnavailable
        ? 'That time is no longer available. Please choose another.'
        : 'We couldn’t verify the booking. Check the refreshed times before trying again.');
      refreshSlots();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <main className="shell">
      <header className="masthead">
        <div className="identity"><span className="monogram" aria-hidden="true">B</span> Barbershop Booking</div>
        <span className="pill"><span aria-hidden="true" /> Local preview</span>
      </header>

      <section className="hero" aria-labelledby="page-title">
        <p className="eyebrow">01 / THE APPOINTMENT</p>
        <h1 id="page-title">Book a haircut.</h1>
        <p className="hero-copy">Pick a day and find a time that works for you.</p>
      </section>

      <div className="booking-layout">
        <section className="panel availability" aria-labelledby="times-title">
          <div className="section-lead">
            <div><p className="eyebrow">THE SCHEDULE</p><h2 id="times-title">Choose a time</h2></div>
            <span className="timezone">Helsinki time</span>
          </div>
          {availability.status === 'loading' ? <p className="empty" role="status">Loading available times…</p>
            : availability.status === 'failed' ? <>
              <p className="empty" role="alert">Couldn’t load the schedule.</p>
              <button type="button" className="primary" onClick={refreshSlots}>Try again</button>
            </> : !day ? <p className="empty" role="status">No times available in the next two weeks.</p>
            : <>
              <fieldset disabled={controlsLocked}>
                <legend>Day</legend>
                <div className="days">
                  {days.map((item) => (
                    <button className="date-button" key={item.id} type="button" aria-pressed={day.id === item.id}
                      aria-label={labelDate(item.id)} onClick={() => { setDayId(item.id); setSelectedId(null); }}>
                      <span>{item.weekday}</span><strong>{item.date}</strong>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset disabled={controlsLocked}>
                <legend>Time</legend>
                <div className="times">
                  {day.slots.map((item) => (
                    <button className="time-button" key={item.id} type="button" aria-pressed={selectedId === item.id}
                      onClick={() => { setSelectedId(item.id); setNotice(''); }}>
                      {item.time}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>}
        </section>

        <aside className="panel summary" aria-labelledby="summary-title">
          <p className="eyebrow">30 MIN / HAIRCUT</p>
          <h2 id="summary-title">Your appointment</h2>
          <div className="selection" aria-live="polite">
            {confirmed ? <><strong>Booking confirmed</strong><span>{labelDate(confirmed.dayId)} at {confirmed.time}</span></>
              : day && slot ? <><strong>{labelDate(day.id)}</strong><span>{slot.time} · Helsinki time</span></>
                : <span>Pick an available time to continue.</span>}
          </div>
          {notice && <p className="booking-notice" role="alert">{notice}</p>}
          {confirmed ? (
            <button type="button" className="primary" onClick={() => { setConfirmed(null); refreshSlots(); }}>
              Back to available times
            </button>
          ) : (
            <button type="button" className="primary" disabled={!slot || saving} onClick={confirmBooking}>
              {saving ? 'Saving booking…' : 'Confirm booking'}
            </button>
          )}
          <p className="demo-note">Saved to the local database. No real appointment is made.</p>
        </aside>
      </div>
    </main>
  );
}
