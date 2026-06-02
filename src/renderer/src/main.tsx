import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import '../css/reset.css';
import '../css/app.css';
import '../css/kanban.css';
import '../css/calendar.css';
import '../css/habits.css';

import ErrorBoundary from './components/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
