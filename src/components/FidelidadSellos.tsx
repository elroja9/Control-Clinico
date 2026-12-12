import { Check, Gift } from 'lucide-react';
import { COLOR_FONDO_RESPALDO, COLOR_TEXTO_RESPALDO } from '../utils/fidelidad';

interface FidelidadSellosProps {
  sellos: number;
  requeridos: number;
  colorFondo?: string | null;
  colorTexto?: string | null;
  /** Círculos más pequeños (vista previa y listas). */
  compacto?: boolean;
}

/** Tarjeta de sellos: un círculo por sello requerido; el último es el regalo. Los colores vienen del programa. */
export function FidelidadSellos({ sellos, requeridos, colorFondo, colorTexto, compacto = false }: FidelidadSellosProps) {
  const fondo = colorFondo || COLOR_FONDO_RESPALDO;
  const texto = colorTexto || COLOR_TEXTO_RESPALDO;
  const tam = compacto ? 'w-8 h-8' : 'w-11 h-11 sm:w-12 sm:h-12';
  const icono = compacto ? 'w-4 h-4' : 'w-5 h-5';
  const total = Math.max(2, requeridos);

  return (
    <ol
      className="flex flex-wrap gap-2 justify-center"
      style={{ color: texto }}
      aria-label={`${Math.min(sellos, total)} de ${total} sellos`}
    >
      {Array.from({ length: total }, (_, i) => {
        const esPremio = i === total - 1;
        const lleno = i < sellos;
        return (
          <li
            key={i}
            className={`${tam} rounded-full flex items-center justify-center shrink-0 border-2`}
            style={
              lleno
                ? { backgroundColor: texto, borderColor: texto, color: fondo }
                : { borderColor: texto, borderStyle: 'dashed', opacity: 0.7 }
            }
          >
            {lleno ? (
              esPremio ? <Gift className={icono} aria-hidden="true" /> : <Check className={icono} strokeWidth={3} aria-hidden="true" />
            ) : esPremio ? (
              <Gift className={icono} aria-hidden="true" />
            ) : (
              <span className={compacto ? 'text-[10px] font-semibold' : 'text-xs font-semibold'}>{i + 1}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
