import { act } from '@testing-library/react-native';
import { AppState } from 'react-native';

type Listener = (state: 'active') => void;
const listeners = new Set<Listener>();

export function resetAppState() {
  listeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    listeners.add(listener as Listener);
    return { remove: () => { listeners.delete(listener as Listener); } } as ReturnType<typeof AppState.addEventListener>;
  });
}

// The user comes back to the app.
export function reopenApp() {
  return act(async () => { listeners.forEach((listener) => listener('active')); });
}
