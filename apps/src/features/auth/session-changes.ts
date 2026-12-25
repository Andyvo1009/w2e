type Listener = () => void;

const listeners = new Set<Listener>();

// Called when the session is confirmed again after the API could not be reached.
export function notifyReconnected() {
  listeners.forEach((listener) => listener());
}

export function onReconnected(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
