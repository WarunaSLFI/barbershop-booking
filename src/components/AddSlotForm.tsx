import type { FormEvent } from 'react';
import { halfHours, localDate } from '../lib/ownerFormat';

type Props = {
  date: string;
  time: string;
  busy: boolean;
  isSample: boolean;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onLockOrReset: () => void;
};

export function AddSlotForm({ date, time, busy, isSample, onDate, onTime, onSubmit, onLockOrReset }: Props) {
  return (
    <section className="panel owner-add" aria-labelledby="owner-add-title">
      <p className="eyebrow">30 MIN / HAIRCUT</p>
      <h2 id="owner-add-title">Add a slot</h2>
      <form onSubmit={onSubmit}>
        <label>
          Date
          <input
            type="date"
            required
            min={localDate.format(new Date())}
            disabled={busy}
            value={date}
            onChange={(event) => onDate(event.target.value)}
          />
        </label>
        <label htmlFor="owner-new-time">Time</label>
        <select id="owner-new-time" disabled={busy} value={time} onChange={(event) => onTime(event.target.value)}>
          {halfHours.map((hour) => (
            <option key={hour}>{hour}</option>
          ))}
        </select>
        <button type="submit" className="primary" disabled={busy}>
          Add slot
        </button>
      </form>
      <p className="demo-note">Add times for the next 14 days. All times are Helsinki time.</p>
      <button type="button" className="secondary" disabled={busy} onClick={onLockOrReset}>
        {isSample ? 'Reset sample schedule' : 'Lock dashboard'}
      </button>
    </section>
  );
}
