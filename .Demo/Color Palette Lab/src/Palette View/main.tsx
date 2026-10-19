import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ColorPaletteLab } from './ColorPaletteLab.tsx';
import './palette.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ColorPaletteLab />
  </StrictMode>,
);
