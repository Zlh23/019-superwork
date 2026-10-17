import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ControlFlowPanel } from './ControlFlowPanel.tsx';
import './app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlFlowPanel />
  </StrictMode>
);
