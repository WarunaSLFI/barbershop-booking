import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/lato/latin-900.css';
import { BookingScreen } from './BookingScreen';
import { OwnerDashboard } from './OwnerDashboard';
import './styles.css';

const hostedDemo = import.meta.env.MODE === 'hosted-demo';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{!hostedDemo && location.pathname.replace(/\/$/, '') === '/owner' ? <OwnerDashboard /> : <BookingScreen hostedDemo={hostedDemo} />}</StrictMode>,
);
