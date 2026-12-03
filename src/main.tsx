import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lato/latin-400.css';
import '@fontsource/lato/latin-700.css';
import '@fontsource/lato/latin-900.css';
import { BookingScreen } from './BookingScreen';
import { sampleSchedule } from './schedule';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><BookingScreen days={sampleSchedule()} /></StrictMode>,
);
