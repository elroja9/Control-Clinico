import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';
import type { Patient } from '../data/mockData';
import { buscarPersonas } from '../utils/buscarPersona';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { Input, controlBase, controlInvalid } from './ui/Input';
import { cx } from './ui/cx';

// Tope de resultados mostrados: con muchas personas se pide afinar la búsqueda en vez de pintar todo.
const MAX_RESULTADOS = 50;

export interface SelectorPersonaProps {
  id: string;
  personas: Patient[];
  value: number | null;
  onChange: (p: Patient) => void;
  /** Término en singular con mayúscula inicial (p. ej. "Paciente"). */
  singular: string;
  /** Término en plural con mayúscula inicial (p. ej. "Pacientes"). */
  plural: string;
  invalid?: boolean;
  disabled?: boolean;
  'aria-describedby'?: string;
}

interface ContenidoProps {
  id: string;
  personas: Patient[];
  value: number | null;
  singular: string;
  plural: string;
  onElegir: (p: Patient) => void;
}

/** Se monta solo con el emergente abierto, así la búsqueda arranca vacía cada vez. */
function ContenidoSelector({ id, personas, value, singular, plural, onElegir }: ContenidoProps) {
  const [consulta, setConsulta] = useState('');
  const [activo, setActivo] = useState(0);
  const listaId = `${id}-lista`;
  const opId = (p: Patient) => `${id}-op-${p.id}`;

  const resultados = useMemo(() => buscarPersonas(personas, consulta), [personas, consulta]);
  const visibles = resultados.slice(0, MAX_RESULTADOS);
  const activa = visibles[activo];

  useEffect(() => {
    if (activa) document.getElementById(opId(activa))?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, activa?.id]);

  const onKeyDown = (e: any) => {
    // Solo Enter y flechas: Tab y Escape deben llegar a useDialog (listener nativo en document).
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setActivo(i => Math.min(i + 1, visibles.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setActivo(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (activa) onElegir(activa);
    }
  };

  const q = consulta.trim();

  return (
    <>
      <div className="sticky top-0 z-10 bg-surface pt-4 sm:pt-5 pb-3">
        <Input
          type="search"
          data-autofocus
          role="combobox"
          aria-label="Buscar por nombre o cédula"
          aria-expanded="true"
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={activa ? opId(activa) : undefined}
          autoComplete="off"
          placeholder="Buscar por nombre o cédula"
          leadingIcon={<Search />}
          value={consulta}
          onChange={(e: any) => { setConsulta(e.target.value); setActivo(0); }}
          onKeyDown={onKeyDown}
        />
      </div>

      {visibles.length > 0 && (
        <ul id={listaId} role="listbox" aria-label={plural} className="border border-border rounded-control divide-y divide-border overflow-hidden">
          {visibles.map((p, i) => {
            const elegida = p.id === value;
            return (
              <li
                key={p.id}
                id={opId(p)}
                role="option"
                aria-selected={elegida}
                onClick={() => onElegir(p)}
                onMouseEnter={() => setActivo(i)}
                className={cx(
                  'min-h-11 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer',
                  i === activo && 'bg-surface-muted'
                )}
              >
                <span className="min-w-0">
                  <span className="block font-bold text-fg truncate">{p.nombreCompleto}</span>
                  <span className="block text-xs text-fg-muted truncate">{p.identificacion || 'Sin identificación'}</span>
                </span>
                {elegida && <Check className="w-4 h-4 text-success shrink-0" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}

      {resultados.length === 0 && (
        <p role="status" className="px-1 py-3 text-sm text-fg-muted">
          {personas.length === 0
            ? `Aún no hay ${plural.toLowerCase()} registrados.`
            : `Ningún ${singular.toLowerCase()} coincide con «${q}». Regístrelo primero en ${plural}.`}
        </p>
      )}
      {resultados.length > MAX_RESULTADOS && (
        <p role="status" className="pt-3 text-xs text-fg-muted">
          Se muestran los primeros {MAX_RESULTADOS} de {resultados.length}. Afine la búsqueda para ver más.
        </p>
      )}
    </>
  );
}

/** Selector emergente de paciente/cliente con búsqueda por nombre o cédula. */
export default function SelectorPersona({
  id, personas, value, onChange, singular, plural, invalid, disabled, 'aria-describedby': describedBy
}: SelectorPersonaProps) {
  const [abierto, setAbierto] = useState(false);
  const [brand, setBrand] = useState('');

  const elegida = value != null ? personas.find(p => p.id === value) : undefined;
  const texto = elegida
    ? (elegida.identificacion ? `${elegida.nombreCompleto} (${elegida.identificacion})` : elegida.nombreCompleto)
    : `Seleccione un ${singular.toLowerCase()}`;

  const abrir = (e: any) => {
    // El portal cuelga de body y pierde la variable --brand del contenedor: se copia al abrir.
    setBrand(getComputedStyle(e.currentTarget).getPropertyValue('--brand').trim());
    setAbierto(true);
  };

  return (
    <>
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={abrir}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-labelledby={`${id}-label ${id}`}
        aria-describedby={describedBy}
        className={cx(controlBase, invalid && controlInvalid, 'px-3.5 flex items-center justify-between gap-2 text-left')}
      >
        <span className={cx('min-w-0 truncate', !elegida && 'text-fg-subtle')}>{texto}</span>
        <Search className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden="true" />
      </button>

      {abierto && createPortal(
        <div style={brand ? ({ '--brand': brand } as any) : undefined}>
          <ResponsiveModal
            open
            onClose={() => setAbierto(false)}
            size="md"
            title={`Seleccionar ${singular.toLowerCase()}`}
            icon={<Search />}
            bodyClassName="px-4 sm:px-5 pb-4 sm:pb-5"
          >
            <ContenidoSelector
              id={id}
              personas={personas}
              value={value}
              singular={singular}
              plural={plural}
              onElegir={p => { onChange(p); setAbierto(false); }}
            />
          </ResponsiveModal>
        </div>,
        document.body
      )}
    </>
  );
}
