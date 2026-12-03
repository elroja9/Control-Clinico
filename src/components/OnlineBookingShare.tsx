import React, { useState } from 'react';
import { Company } from '../data/mockData';
import { Share2, Copy, ExternalLink, Check, Calendar } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, cx } from './ui';
import { buttonSizes, buttonVariants } from './ui/Button';
import { normalizarReservasEnLinea } from '../utils/reservasEnLinea';

interface OnlineBookingShareProps {
  company: Company;
}

export default function OnlineBookingShare({ company }: OnlineBookingShareProps) {
  const [copiado, setCopiado] = useState(false);
  const bookingUrl = `${window.location.origin}/agendar?clinica=${company.id}`;
  const reservas = normalizarReservasEnLinea(company.reservasEnLinea);
  const desactivadas = reservas === 'NINGUNA';

  const handleCopiar = () => {
    navigator.clipboard.writeText(bookingUrl);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  const handleCompartir = () => {
    if ((navigator as any).share) {
      (navigator as any).share({
        title: `Agendar cita en ${company.nombreComercial}`,
        text: `Reserva tu cita en línea con ${company.nombreComercial}`,
        url: bookingUrl
      }).catch(() => {});
    } else {
      handleCopiar();
    }
  };

  return (
    <div className="max-w-2xl">
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Calendar className="w-5 h-5 text-brand-ink" aria-hidden="true" />
              Reservas en línea
            </span>
          }
          description={`Comparte este enlace con tus ${company.perfilCompania === 'Legal' ? 'clientes' : 'pacientes'} para que agenden su cita por su cuenta, sin necesidad de llamar.`}
        />
        <CardBody className="space-y-5">
          {desactivadas && (
            <p role="status" className="text-sm text-warning bg-warning-soft border border-warning/25 rounded-control p-3">
              Las reservas en línea están desactivadas. Quien abra este enlace no podrá agendar. Puede activarlas en Personalizar.
            </p>
          )}
          {reservas === 'SOLO_CONSULTORIO' && (
            <p className="text-sm text-fg-muted">Este enlace solo acepta citas en consultorio.</p>
          )}
          {reservas === 'SOLO_DOMICILIO' && (
            <p className="text-sm text-fg-muted">Este enlace solo acepta citas a domicilio.</p>
          )}
          <div className="bg-surface-muted rounded-control p-4">
            <span className="block text-fg-muted text-caption font-semibold uppercase tracking-wide mb-1.5 break-words">Enlace de {company.nombreComercial}</span>
            <a
              href={bookingUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-body text-brand-ink break-all underline-offset-2 hover:underline"
            >
              {bookingUrl}
            </a>
          </div>

          {/* En móvil: Copiar (acción principal) a todo el ancho y las otras dos lado a lado. */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <Button
              variant="primary"
              className="col-span-2"
              onClick={handleCopiar}
              disabled={desactivadas}
              icon={copiado ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
            >
              {copiado ? 'Copiado' : 'Copiar enlace'}
            </Button>
            <Button variant="outline" onClick={handleCompartir} disabled={desactivadas} icon={<Share2 className="w-4 h-4" aria-hidden="true" />}>
              Compartir
            </Button>
            <a
              href={bookingUrl}
              target="_blank"
              rel="noreferrer"
              className={cx(
                'inline-flex items-center justify-center rounded-control font-semibold whitespace-nowrap transition-colors',
                buttonVariants.ghost,
                buttonSizes.md
              )}
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Ver página
            </a>
          </div>
          <p className="sr-only" role="status">{copiado ? 'Enlace copiado al portapapeles' : ''}</p>
        </CardBody>
      </Card>
    </div>
  );
}
