import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/lato/latin-900.css';
import { BookingScreen } from './pages/BookingScreen';
import { OwnerDashboard } from './pages/OwnerDashboard';
import './styles.css';

const hostedDemo = import.meta.env.MODE === 'hosted-demo';
const path = location.pathname.replace(/\/$/, '');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {hostedDemo && path === '/owner-demo' ? (
      <OwnerDashboard sampleDemo />
    ) : !hostedDemo && path === '/owner' ? (
      <OwnerDashboard />
    ) : (
      <BookingScreen hostedDemo={hostedDemo} />
    )}
  </StrictMode>,
);
