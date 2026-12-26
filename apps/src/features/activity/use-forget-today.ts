import { useEffect } from 'react';

import { forgetToday } from './today-store';

// Removes the saved steps and points once nobody is signed in: after signing out, deleting the
// account, or when the session has ended.
export function useForgetToday(signedOut: boolean) {
  useEffect(() => {
    if (signedOut) forgetToday();
  }, [signedOut]);
}
