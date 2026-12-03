import { useState } from 'react';
import { labelDate, type BookingDay } from './schedule';

type Choice = { dayId: string; time: string };

export function BookingScreen({ days }: { days: BookingDay[] }) {
  const [dayId, setDayId] = useState(days[0]?.id ?? '');
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Choice | null>(null);
  const day = days.find((item) => item.id === dayId);
  const slot = day?.slots.find((item) => item.time === selectedTime && item.available);

  function chooseDay(id: string) {
    setDayId(id);
    setSelectedTime(null);
  }

  return (
    <main className="shell">
      <header className="masthead">
        <div className="identity"><span className="monogram" aria-hidden="true">B</span> Barbershop Booking</div>
        <span className="pill"><span aria-hidden="true" /> Sample schedule</span>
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
          <fieldset>
            <legend>Day</legend>
            <div className="days">
              {days.map((item) => (
                <button className="date-button" key={item.id} type="button" aria-pressed={dayId === item.id}
                  aria-label={labelDate(item.id)} disabled={Boolean(confirmed)} onClick={() => chooseDay(item.id)}>
                  <span>{item.weekday}</span><strong>{item.date}</strong>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Time</legend>
            {day?.slots.some((item) => item.available) ? (
              <div className="times">
                {day.slots.map((item) => (
                  <button className="time-button" key={item.time} type="button" aria-pressed={selectedTime === item.time}
                    disabled={!item.available || Boolean(confirmed)} onClick={() => setSelectedTime(item.time)}>
                    {item.time}
                  </button>
                ))}
              </div>
            ) : <p className="empty" role="status">No times available. Try another day.</p>}
          </fieldset>
        </section>

        <aside className="panel summary" aria-labelledby="summary-title">
          <p className="eyebrow">30 MIN / HAIRCUT</p>
          <h2 id="summary-title">Your appointment</h2>
          <div className="selection" aria-live="polite">
            {confirmed ? <><strong>Sample booking confirmed</strong><span>{labelDate(confirmed.dayId)} at {confirmed.time}</span></>
              : day && slot ? <><strong>{labelDate(day.id)}</strong><span>{slot.time} · Helsinki time</span></>
                : <span>Pick an available time to continue.</span>}
          </div>
          {confirmed ? (
            <button type="button" className="primary" onClick={() => { setConfirmed(null); setSelectedTime(null); }}>
              Reset sample booking
            </button>
          ) : (
            <button type="button" className="primary" disabled={!slot || !day}
              onClick={() => { if (day && slot) setConfirmed({ dayId: day.id, time: slot.time }); }}>
              Confirm sample booking
            </button>
          )}
          <p className="demo-note">Preview only. No real appointment is made.</p>
        </aside>
      </div>
    </main>
  );
}
