import { createRoot } from 'react-dom/client';

import { App } from './app';
import './styles/admin.css';

// A page that the browser kept in memory could show data after a sign-out.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) window.location.reload();
});

createRoot(document.getElementById('root')!).render(<App />);
