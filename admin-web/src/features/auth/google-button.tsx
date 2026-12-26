import { useEffect, useRef } from 'react';

interface GoogleIdentity {
  initialize(options: { client_id: string; ux_mode: 'redirect'; login_uri: string }): void;
  renderButton(parent: HTMLElement, options: Record<string, string>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

const SCRIPT = 'https://accounts.google.com/gsi/client';

/**
 * Google's own button. Google posts the result to /admin/login/google, an address
 * registered with it, and the API answers with the session cookie.
 */
export function GoogleButton({ clientID }: { clientID: string }) {
  const parent = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => {
      if (!window.google || !parent.current) return;
      window.google.accounts.id.initialize({
        client_id: clientID,
        ux_mode: 'redirect',
        login_uri: `${window.location.origin}/admin/login/google`,
      });
      window.google.accounts.id.renderButton(parent.current, {
        type: 'standard',
        size: 'large',
        text: 'signin_with',
        locale: 'vi',
      });
    };
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.addEventListener('load', show);
    document.head.append(script);
    return () => {
      script.removeEventListener('load', show);
      script.remove();
    };
  }, [clientID]);
  return <div ref={parent} />;
}
