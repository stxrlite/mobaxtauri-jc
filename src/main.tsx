import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DetachedTerminalView from './components/DetachedTerminalView';
import { Provider } from './components/ui/provider';
import { bootstrapAppearance } from './store/useAppearanceStore';
import { AppProviders } from './ui';
import './index.css';

bootstrapAppearance();

// Pop-out windows load the same bundle with ?detached=<sessionId>.
const detachedSessionId = new URLSearchParams(window.location.search).get('detached');

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Provider defaultTheme="dark">
      <AppProviders>
        {detachedSessionId ? <DetachedTerminalView sessionId={detachedSessionId} /> : <App />}
      </AppProviders>
    </Provider>
  </React.StrictMode>,
);
