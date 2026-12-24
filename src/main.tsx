import '@fontsource-variable/geist';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { App } from './App';
import { ServicesProvider, createDemoServices, createLiveServices } from './shell/services';
import './ui/base.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Both are set when the app is built. Without them it runs on sample data.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const services =
  url && key
    ? createLiveServices(url, key, import.meta.env.VITE_VAPID_PUBLIC_KEY)
    : createDemoServices();

// Keeps the app itself on the phone, so it opens with no connection and can show reminders.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Blocked, as in some private windows. The app still works while there is a connection.
    });
  });

createRoot(root).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>
  </StrictMode>,
);
