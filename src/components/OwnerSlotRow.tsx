import type { FormEvent } from 'react';
import type { OwnerSlot } from '../api/ownerApi';
import type { Edit } from '../hooks/useOwnerSchedule';
import { labelSlot } from '../lib/ownerFormat';

type Props = {
  slot: OwnerSlot;
  edit: Edit | null;
  available: OwnerSlot[];
  destination: string;
  busy: boolean;
  onBeginEdit: (kind: Edit['kind'], slot: OwnerSlot) => void;
  onDestination: (id: string) => void;
  onConfirm: (event: FormEvent) => void;
  onCancelEdit: () => void;
};

export function OwnerSlotRow({
  slot,
  edit,
  available,
  destination,
  busy,
  onBeginEdit,
  onDestination,
  onConfirm,
  onCancelEdit,
}: Props) {
  const editing = edit?.slot.id === slot.id ? edit : null;
  return (
    <li className="owner-row">
      <div>
        <strong>{labelSlot(slot)}</strong>
        <span className="owner-status">{slot.bookingId ? 'Booked' : 'Available'}</span>
      </div>
      <div className="owner-actions">
        {slot.bookingId ? (
          <>
            <button
              type="button"
              className="mini-action"
              disabled={busy || available.length === 0}
              onClick={() => onBeginEdit('move', slot)}
            >
              Change time
            </button>
            <button type="button" className="mini-action" disabled={busy} onClick={() => onBeginEdit('cancel', slot)}>
              Cancel booking
            </button>
          </>
        ) : (
          <button type="button" className="mini-action" disabled={busy} onClick={() => onBeginEdit('close', slot)}>
            Close slot
          </button>
        )}
      </div>
      {editing && (
        <form className="owner-edit" onSubmit={onConfirm}>
          {editing.kind === 'move' ? (
            <div>
              <label htmlFor="owner-destination">New Helsinki time</label>
              <select
                id="owner-destination"
                required
                disabled={busy}
                value={destination}
                onChange={(event) => onDestination(event.target.value)}
              >
                <option value="">Choose an available slot</option>
                {available.map((option) => (
                  <option key={option.id} value={option.id}>
                    {labelSlot(option)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p>
              {editing.kind === 'cancel'
                ? 'Cancel this booking and reopen the time?'
                : 'Close this time so customers cannot book it?'}
            </p>
          )}
          <div className="owner-actions">
            <button
              type="submit"
              className="mini-action accent"
              disabled={busy || (editing.kind === 'move' && !destination)}
            >
              {editing.kind === 'move'
                ? 'Move booking'
                : editing.kind === 'cancel'
                  ? 'Yes, cancel booking'
                  : 'Yes, close slot'}
            </button>
            <button type="button" className="mini-action" disabled={busy} onClick={onCancelEdit}>
              Go back
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
