import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DetachedTerminalView from './components/DetachedTerminalView';
import { bootstrapAppearance } from './store/useAppearanceStore';
import { AppProviders } from './ui';
import './index.css';

bootstrapAppearance();

// Pop-out windows load the same bundle with ?detached=<sessionId>.
const detachedSessionId = new URLSearchParams(window.location.search).get('detached');

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AppProviders>
      {detachedSessionId ? <DetachedTerminalView sessionId={detachedSessionId} /> : <App />}
    </AppProviders>
  </React.StrictMode>,
);
