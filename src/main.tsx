import '@fontsource-variable/geist';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { App } from './App';
import { ServicesProvider, createDemoServices } from './shell/services';
import './ui/base.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// There is no server yet, so every build runs on sample data.
const services = createDemoServices();

createRoot(root).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>
  </StrictMode>,
);
