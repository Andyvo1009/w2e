/**
 * Loads a page from the server. Signing in and out go through this, so nothing stays
 * in memory and only the sign-in page runs under the policy that allows Google.
 */
export function leaveTo(path: string) {
  window.location.replace(path);
}
