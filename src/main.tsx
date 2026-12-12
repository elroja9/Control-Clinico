import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import PublicBooking from './components/PublicBooking.tsx';
import GestionCitaPublica from './components/GestionCitaPublica.tsx';
import FidelidadTarjetaPublica from './components/FidelidadTarjetaPublica.tsx';
import {FeedbackHost} from './components/ui/Feedback.tsx';
import './index.css';

// /agendar/gestion/<token>: el paciente gestiona su cita (va antes que /agendar, que es la reserva).
const isGestionCita = window.location.pathname.startsWith('/agendar/gestion/');
const isPublicBooking = window.location.pathname.startsWith('/agendar');
// /fidelidad/<token>: tarjeta de sellos del paciente (pública; el token del enlace es la credencial).
const tokenFidelidad = /^\/fidelidad\/([^/]+)\/?$/.exec(window.location.pathname)?.[1] ?? null;

const renderPublico = () => {
  if (tokenFidelidad) return <FidelidadTarjetaPublica token={tokenFidelidad} />;
  if (isGestionCita) return <GestionCitaPublica />;
  return isPublicBooking ? <PublicBooking /> : <App />;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {renderPublico()}
    <FeedbackHost />
  </StrictMode>,
);
