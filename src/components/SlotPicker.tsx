import { labelDate, type BookingDay } from '../lib/schedule';

type Props = {
  status: 'loading' | 'failed' | 'ready';
  days: BookingDay[];
  day: BookingDay | undefined;
  selectedId: string | null;
  locked: boolean;
  onRetry: () => void;
  onChooseDay: (id: string) => void;
  onChooseTime: (id: string) => void;
};

export function SlotPicker({ status, days, day, selectedId, locked, onRetry, onChooseDay, onChooseTime }: Props) {
  return (
    <section className="panel availability" aria-labelledby="times-title">
      <div className="section-lead">
        <div>
          <p className="eyebrow">THE SCHEDULE</p>
          <h2 id="times-title">Choose a time</h2>
        </div>
        <span className="timezone">Helsinki time</span>
      </div>
      {status === 'loading' ? (
        <p className="empty" role="status">
          Loading available times…
        </p>
      ) : status === 'failed' ? (
        <>
          <p className="empty" role="alert">
            Couldn’t load the schedule.
          </p>
          <button type="button" className="primary" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : !day ? (
        <p className="empty" role="status">
          No times available in the next two weeks.
        </p>
      ) : (
        <>
          <fieldset disabled={locked}>
            <legend>Day</legend>
            <div className="days">
              {days.map((item) => (
                <button
                  className="date-button"
                  key={item.id}
                  type="button"
                  aria-pressed={day.id === item.id}
                  aria-label={labelDate(item.id)}
                  onClick={() => onChooseDay(item.id)}
                >
                  <span>{item.weekday}</span>
                  <strong>{item.date}</strong>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset disabled={locked}>
            <legend>Time</legend>
            <div className="times">
              {day.slots.map((item) => (
                <button
                  className="time-button"
                  key={item.id}
                  type="button"
                  aria-pressed={selectedId === item.id}
                  onClick={() => onChooseTime(item.id)}
                >
                  {item.time}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </section>
  );
}
