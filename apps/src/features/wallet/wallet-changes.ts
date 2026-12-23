type Listener = () => void;

const listeners = new Set<Listener>();

// Call after an action that can change the balance, such as a step sync or a redemption.
export function notifyWalletChanged() {
  listeners.forEach((listener) => listener());
}

export function onWalletChanged(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
