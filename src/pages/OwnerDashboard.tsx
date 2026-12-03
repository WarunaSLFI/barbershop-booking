import { AddSlotForm } from '../components/AddSlotForm';
import { Masthead } from '../components/Masthead';
import { OwnerSlotRow } from '../components/OwnerSlotRow';
import { useOwnerSchedule } from '../hooks/useOwnerSchedule';

export function OwnerDashboard({ sampleDemo = false }: { sampleDemo?: boolean } = {}) {
  const owner = useOwnerSchedule(sampleDemo);
  return (
    <main className="shell">
      <Masthead linkHref="/" linkLabel="Customer view" />
      <section className="hero" aria-labelledby="owner-title">
        <p className="eyebrow">02 / THE SHOP</p>
        <h1 id="owner-title">Owner dashboard.</h1>
        <p className="hero-copy">Set your availability and manage upcoming bookings.</p>
      </section>
      {owner.isSample && (
        <p className="booking-notice">
          Sample owner demo. Changes stay on this page and reset when you refresh. They never affect customer bookings.
        </p>
      )}
      {owner.error && (
        <p className="owner-message booking-notice" role="alert">
          {owner.error}
        </p>
      )}
      {owner.notice && (
        <p className="owner-message booking-success" role="status">
          {owner.notice}
        </p>
      )}
      {!owner.unlocked ? (
        <form className="panel owner-auth" onSubmit={owner.unlock}>
          <h2>Unlock the dashboard</h2>
          <label>
            Owner access key
            <input
              required
              type="password"
              autoComplete="off"
              value={owner.draftKey}
              disabled={owner.busy}
              onChange={(event) => owner.setDraftKey(event.target.value)}
            />
          </label>
          <button type="submit" className="primary" disabled={owner.busy}>
            {owner.busy ? 'Unlocking…' : 'Unlock dashboard'}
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
              <button type="button" className="mini-action" disabled={owner.busy} onClick={owner.refresh}>
                Refresh
              </button>
            </div>
            <div className="owner-filters" aria-label="Schedule view">
              <button
                type="button"
                className="mini-action"
                aria-pressed={owner.filter === 'all'}
                onClick={() => owner.setFilter('all')}
              >
                All slots ({owner.slots.length})
              </button>
              <button
                type="button"
                className="mini-action"
                aria-pressed={owner.filter === 'booked'}
                onClick={() => owner.setFilter('booked')}
              >
                Bookings ({owner.booked})
              </button>
            </div>
            {owner.visible.length === 0 ? (
              <p className="empty owner-row">No {owner.filter === 'all' ? 'upcoming slots' : 'upcoming bookings'}.</p>
            ) : (
              <ul className="owner-list">
                {owner.visible.map((slot) => (
                  <OwnerSlotRow
                    key={slot.id}
                    slot={slot}
                    edit={owner.edit}
                    available={owner.available}
                    destination={owner.destination}
                    busy={owner.busy}
                    onBeginEdit={owner.beginEdit}
                    onDestination={owner.setDestination}
                    onConfirm={owner.confirmEdit}
                    onCancelEdit={owner.cancelEdit}
                  />
                ))}
              </ul>
            )}
          </section>
          <AddSlotForm
            date={owner.date}
            time={owner.time}
            busy={owner.busy}
            isSample={owner.isSample}
            onDate={owner.setDate}
            onTime={owner.setTime}
            onSubmit={owner.addSlot}
            onLockOrReset={owner.lockOrReset}
          />
        </div>
      )}
    </main>
  );
}
