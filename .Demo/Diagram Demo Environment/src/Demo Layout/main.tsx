import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ControlFlowView } from './ControlFlowView.tsx';
import './app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="workbench-pane">
      <ControlFlowView />
    </div>
  </StrictMode>
);
