import type { BookingAction } from '../hooks/useBooking';
import type { ConfirmedBooking } from '../lib/bookingSession';
import { labelDate, type BookingDay, type Slot } from '../lib/schedule';

type Props = {
  day: BookingDay | undefined;
  slot: Slot | undefined;
  confirmed: ConfirmedBooking | null;
  checking: boolean;
  action: BookingAction;
  askCancel: boolean;
  cancelled: boolean;
  notice: string;
  onConfirm: () => void;
  onStartCancel: () => void;
  onKeepBooking: () => void;
  onConfirmCancel: () => void;
};

export function AppointmentSummary(props: Props) {
  const { day, slot, confirmed, checking, action, askCancel, cancelled, notice } = props;
  return (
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
            <button type="button" className="primary danger" disabled={action !== null} onClick={props.onConfirmCancel}>
              {action === 'cancelling' ? 'Cancelling…' : 'Yes, cancel booking'}
            </button>
            <button type="button" className="secondary" disabled={action !== null} onClick={props.onKeepBooking}>
              Keep booking
            </button>
          </div>
        ) : (
          <button type="button" className="secondary" disabled={checking} onClick={props.onStartCancel}>
            Cancel booking
          </button>
        )
      ) : (
        <button type="button" className="primary" disabled={!slot || action !== null} onClick={props.onConfirm}>
          {action === 'booking' ? 'Saving booking…' : 'Confirm booking'}
        </button>
      )}
      <p className="demo-note">Saved to the local database. No real appointment is made.</p>
    </aside>
  );
}
