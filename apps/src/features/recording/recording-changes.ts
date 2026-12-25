type Listener = () => void;

const listeners = new Set<Listener>();
const syncListeners = new Set<Listener>();

export function notifyRecordingChanged() {
  listeners.forEach((listener) => listener());
}

export function onRecordingChanged(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Asks for finished recordings and deletions to be sent to the server.
export function requestSync() {
  syncListeners.forEach((listener) => listener());
}

export function onSyncRequested(listener: Listener) {
  syncListeners.add(listener);
  return () => { syncListeners.delete(listener); };
}
