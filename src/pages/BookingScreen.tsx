import { AppointmentSummary } from '../components/AppointmentSummary';
import { Masthead } from '../components/Masthead';
import { SlotPicker } from '../components/SlotPicker';
import { useBooking } from '../hooks/useBooking';

export function BookingScreen({ hostedDemo = false }: { hostedDemo?: boolean } = {}) {
  const booking = useBooking();
  return (
    <main className="shell">
      <Masthead
        linkHref={hostedDemo ? '/owner-demo' : '/owner'}
        linkLabel={hostedDemo ? 'Try as owner' : 'Owner view'}
      />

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
        <SlotPicker
          status={booking.status}
          days={booking.days}
          day={booking.day}
          selectedId={booking.selectedId}
          locked={booking.controlsLocked}
          onRetry={booking.refreshSlots}
          onChooseDay={booking.chooseDay}
          onChooseTime={booking.chooseTime}
        />
        <AppointmentSummary
          day={booking.day}
          slot={booking.slot}
          confirmed={booking.confirmed}
          checking={booking.checking}
          action={booking.action}
          askCancel={booking.askCancel}
          cancelled={booking.cancelled}
          notice={booking.notice}
          onConfirm={booking.confirmBooking}
          onStartCancel={booking.startCancel}
          onKeepBooking={booking.keepBooking}
          onConfirmCancel={booking.confirmCancellation}
        />
      </div>
    </main>
  );
}
