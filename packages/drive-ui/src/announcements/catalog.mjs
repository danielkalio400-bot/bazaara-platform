// These are reviewed product scripts. Never insert PINs, balances or personal data.
const item = (text, title, cue = 'update', priority = 50, category = 'trip') =>
  Object.freeze({ text, title, cue, priority, category });

export const CATALOG = Object.freeze({
  'rider.searching': item('', 'Finding your driver', 'search', 20),
  'rider.driver_on_way': item('Your driver is on the way.', 'Driver on the way'),
  'rider.no_driver': item('No drivers are available nearby. Please try again shortly.', 'No driver available', 'cancel', 85),
  'rider.pickup_pin': item('Share your pickup PIN only after confirming your driver and vehicle details.', 'Pickup PIN reminder', 'reminder', 45),
  'rider.driver_changed': item('A new driver has been assigned. Please check your updated driver and vehicle details.', 'Driver details updated', 'update', 75),
  'rider.arrived_5': item('Your driver has arrived at your pickup location. You have five minutes of free waiting time.', 'Driver arrived', 'arrival', 90, 'waiting'),
  'rider.arrived_7': item('Your driver has arrived at your pickup location. You have seven minutes of free waiting time.', 'Driver arrived', 'arrival', 90, 'waiting'),
  'rider.arrived': item('Your driver is at your pickup location. Please check your remaining free waiting time in the app.', 'Driver arrived', 'arrival', 90, 'waiting'),
  'rider.one_minute': item('You have one minute of free waiting time remaining.', 'One free minute remaining', 'reminder', 70, 'waiting'),
  'rider.waiting_charges': item('Your free waiting time has ended. Authorized waiting charges now apply.', 'Free waiting time ended', 'reminder', 75, 'waiting'),
  'rider.waiting_authorization': item('Your free waiting time has ended. Check the app to authorize additional waiting.', 'Free waiting time ended', 'reminder', 75, 'waiting'),
  'rider.trip_started': item('Your trip has started. Enjoy your ride with Bazaara. Make sure you put on your seat belts for road safety.', 'Trip started', 'start', 80),
  'rider.approaching_destination': item('You are approaching your destination. Please check that you have all your belongings.', 'Approaching your destination', 'reminder', 55),
  'rider.completion_pin': item('Share your completion PIN once you have reached your destination.', 'Completion PIN reminder', 'reminder', 65),
  'rider.trip_completed': item('You have arrived at your destination. Thank you for riding with Bazaara.', 'Trip completed', 'complete', 95),
  'rider.ride_cancelled': item('Your ride has been cancelled.', 'Ride cancelled', 'cancel', 100),
  'rider.driver_cancelled': item('Your driver has cancelled the ride.', 'Driver cancelled', 'cancel', 100),
  'rider.replacement_search': item('We are finding another driver for you.', 'Finding another driver', 'search', 80),
  'driver.new_request': item('New ride request. Check the pickup location and fare.', 'New ride request', 'request', 85, 'request'),
  'driver.reached_pickup': item('You have reached the pickup location. Mark your arrival when safely parked.', 'Near your pickup', 'reminder', 60),
  'driver.at_pickup': item('Arrival confirmed. Enter the rider’s pickup PIN when they are ready to start the trip.', 'Arrival confirmed', 'arrival', 90, 'waiting'),
  'driver.one_minute': item('One minute of free waiting time remains.', 'One free minute remaining', 'reminder', 70, 'waiting'),
  'driver.waiting_charges': item('The free waiting period has ended. Authorized waiting charges now apply.', 'Free waiting time ended', 'reminder', 75, 'waiting'),
  'driver.waiting_authorization': item('The free waiting period has ended. Additional waiting requires the rider’s authorization.', 'Free waiting time ended', 'reminder', 75, 'waiting'),
  'driver.trip_started': item('The pickup PIN is verified. Your trip has started.', 'Trip started', 'start', 80),
  'driver.destination_changed': item('The rider has updated the destination. Check your route.', 'Destination updated', 'update', 85),
  'driver.completion_pin': item('When safely stopped at the destination, enter the rider’s completion PIN to finish the trip.', 'Completion PIN required', 'reminder', 65),
  'driver.trip_completed': item('Your trip is complete.', 'Trip completed', 'complete', 95),
  'driver.payment_received': item('Trip payment received. Your earnings have been updated.', 'Payment confirmed', 'complete', 60, 'earnings'),
  'driver.ride_cancelled': item('This trip has been cancelled.', 'Trip cancelled', 'cancel', 100),
  'driver.rider_cancelled': item('The rider has cancelled this trip.', 'Rider cancelled', 'cancel', 100),
  'system.test': item('Bazaara Drive announcements are ready.', 'Sound test', 'arrival', 100),
});

export const DEFAULT_PREFERENCES = Object.freeze({ voice: true, sounds: true, volume: 0.7 });
export function normalizePreferences(raw) {
  return {
    voice: typeof raw?.voice === 'boolean' ? raw.voice : true,
    sounds: typeof raw?.sounds === 'boolean' ? raw.sounds : true,
    volume: typeof raw?.volume === 'number' && Number.isFinite(raw.volume) ? Math.min(1, Math.max(0, raw.volume)) : 0.7,
  };
}

export const CUE_NOTES = Object.freeze({
  search: [392, 494], update: [440, 554], arrival: [523, 659, 784],
  reminder: [494, 622], start: [440, 554, 659], complete: [523, 659, 880],
  cancel: [494, 392], request: [587, 740, 587],
});
