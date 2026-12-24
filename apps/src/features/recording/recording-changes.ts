type Listener = () => void;

const listeners = new Set<Listener>();

export function notifyRecordingChanged() {
  listeners.forEach((listener) => listener());
}

export function onRecordingChanged(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
