type Listener = () => void;

const listeners = new Set<Listener>();

// Call after the user stops sharing steps.
export function notifyStepSharingStopped() {
  listeners.forEach((listener) => listener());
}

export function onStepSharingStopped(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
