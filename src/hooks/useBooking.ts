import type { AvailableSlot } from '../../shared/api-contract';
import { useEffect, useRef, useState } from 'react';
import {
  BookingNotCancellable,
  cancelBooking,
  fetchBookingStatus,
  fetchSlots,
  saveBooking,
  SlotUnavailable,
} from '../api/bookingApi';
import { readBooking, rememberBooking, type ConfirmedBooking } from '../lib/bookingSession';
import { groupSlots } from '../lib/schedule';

type Availability = { status: 'loading' | 'failed' } | { status: 'ready'; slots: AvailableSlot[] };
export type BookingAction = 'booking' | 'cancelling' | null;

/** Customer booking flow: loads open slots, books one, and cancels it with the saved token. */
export function useBooking() {
  const [availability, setAvailability] = useState<Availability>({ status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [dayId, setDayId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(readBooking);
  const [checking, setChecking] = useState(() => Boolean(confirmed));
  const [action, setAction] = useState<BookingAction>(null);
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

  // A saved booking may have been moved or cancelled by the owner since the last visit.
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

  function chooseDay(id: string) {
    setDayId(id);
    setSelectedId(null);
  }

  function chooseTime(id: string) {
    setSelectedId(id);
    setNotice('');
  }

  function keepBooking() {
    setAskCancel(false);
    setNotice('');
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

  return {
    status: availability.status,
    days,
    day,
    slot,
    selectedId,
    confirmed,
    checking,
    action,
    askCancel,
    cancelled,
    notice,
    controlsLocked,
    chooseDay,
    chooseTime,
    refreshSlots,
    confirmBooking,
    startCancel: () => setAskCancel(true),
    keepBooking,
    confirmCancellation,
  };
}
