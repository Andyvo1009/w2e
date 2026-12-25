import { Component, type ReactNode } from 'react';

type GlobalErrors = { ErrorUtils?: { reportFatalError: (error: unknown) => void } };

// React Native does not tell the crash reporter about an error while drawing a screen. This passes it on as
// a fatal error, which is reported and then closes the app as before.
export class CrashBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    const { ErrorUtils } = globalThis as GlobalErrors;
    if (!ErrorUtils) throw error; // the web preview
    ErrorUtils.reportFatalError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
