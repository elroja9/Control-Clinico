import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { consultarContribuyente, identificacionValidaParaFactura, type ActividadContribuyente } from '../utils/facturacion';
import { extraerCodigoActividad, normalizarCodigoActividad } from '../utils/codigoActividad';
import { Input } from './ui/Input';
import { Select } from './ui/Select';

interface ActividadEmpresaFieldProps {
  id: string;
  /** Tipo y número de identificación de la empresa (con ambos válidos se habilita la consulta). */
  tipoIdentificacion: string | null | undefined;
  identificacion: string | null | undefined;
  /** Texto guardado: el código (8610.0) solo o seguido de su descripción. */
  value: string;
  onChange: (texto: string) => void;
  /** Si la actividad elegida trae un IVA sugerido por Hacienda. Sin él, no se toca el IVA. */
  onIva?: (iva: number) => void;
  /** Razón social digitada; si Hacienda la escribe distinta se ofrece usar la suya. */
  razonSocial?: string;
  onUsarNombre?: (nombre: string) => void;
  /** Usa la consulta sin sesión (registro de una empresa nueva). */
  publico?: boolean;
  label: string;
  hint?: string;
  invalid?: boolean;
}

const comparable = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Actividad económica de la empresa emisora. Se puede escribir a mano; además, el botón «Consultar en
 * Hacienda» lista las actividades activas de la cédula para elegir una. La consulta es solo al pulsar el
 * botón: Hacienda pide no automatizar las consultas a su registro.
 */
export default function ActividadEmpresaField({
  id, tipoIdentificacion, identificacion, value, onChange, onIva, razonSocial, onUsarNombre, publico, label, hint, invalid
}: ActividadEmpresaFieldProps) {
  const [actividades, setActividades] = useState<ActividadContribuyente[]>([]);
  const [nombre, setNombre] = useState('');
  const [consultado, setConsultado] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [avisoIva, setAvisoIva] = useState('');
  // Cada consulta lleva un número: una respuesta tardía de otra cédula se descarta.
  const consulta = useRef(0);
  // El valor y los callbacks se leen por ref: la respuesta llega después de que el padre se re-renderice.
  const valorRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onIvaRef = useRef(onIva);
  valorRef.current = value;
  onChangeRef.current = onChange;
  onIvaRef.current = onIva;

  const numero = String(identificacion ?? '').replace(/\D/g, '');
  const puedeConsultar = identificacionValidaParaFactura(tipoIdentificacion, identificacion);

  // La lista era de otro contribuyente: se descarta al cambiar el tipo o la cédula.
  useEffect(() => {
    consulta.current++;
    setActividades([]);
    setNombre('');
    setConsultado(false);
    setBuscando(false);
    setError('');
    setAvisoIva('');
  }, [tipoIdentificacion, numero]);

  const aplicarActividad = (a: ActividadContribuyente) => {
    onChangeRef.current(`${a.codigo} (${a.descripcion})`);
    if (a.ivaSugerido != null) {
      onIvaRef.current?.(a.ivaSugerido);
      setAvisoIva(`IVA ${a.ivaSugerido.toLocaleString('es-CR')} % según la actividad; puede cambiarlo.`);
    } else {
      setAvisoIva('');
    }
  };

  const consultar = () => {
    if (!puedeConsultar || buscando) return;
    const mia = ++consulta.current;
    setBuscando(true);
    setError('');
    setAvisoIva('');
    consultarContribuyente(numero, { publico })
      .then(res => {
        if (mia !== consulta.current) return;
        setActividades(res.actividades);
        setNombre(res.nombre);
        setConsultado(true);
        // Una sola actividad se preselecciona, pero sin pisar un código válido ya escrito.
        const codigoActual = extraerCodigoActividad(valorRef.current);
        if (res.actividades.length === 1 && (!codigoActual || normalizarCodigoActividad(codigoActual) === null)) {
          aplicarActividad(res.actividades[0]);
        }
      })
      .catch((err: any) => {
        if (mia !== consulta.current) return;
        setError(`${err.message || 'No se pudo consultar Hacienda.'} Puede escribir el código a mano (formato 8610.0).`);
      })
      .finally(() => { if (mia === consulta.current) setBuscando(false); });
  };

  const codigoActual = extraerCodigoActividad(value);
  const seleccionada = actividades.find(a => a.codigo === codigoActual);
  const nombreDistinto = nombre !== '' && !!onUsarNombre && comparable(nombre) !== comparable(razonSocial ?? '');
  const ayudaId = `${id}-ayuda`;
  const etiqueta = 'block text-fg text-xs font-semibold mb-1.5';

  return (
    <div>
      <label htmlFor={id} className={etiqueta}>{label}</label>
      <div className="flex items-start gap-2">
        <Input id={id} value={value} invalid={invalid} placeholder="ej. 8610.0" wrapperClassName="flex-1 min-w-0"
          aria-describedby={ayudaId}
          onChange={(e: any) => onChange(e.target.value)} />
        <button type="button" onClick={consultar} disabled={!puedeConsultar || buscando}
          aria-describedby={ayudaId}
          className="min-h-11 px-3 text-xs font-semibold text-brand underline disabled:opacity-50 disabled:no-underline inline-flex items-center gap-1.5">
          {buscando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Consultar en Hacienda
        </button>
      </div>

      <p id={ayudaId} className="text-xs text-fg-muted mt-1">
        {puedeConsultar
          ? (hint ?? 'Escríbala a mano o consúltela en Hacienda con la cédula.')
          : 'Para consultar en Hacienda, elija el tipo de identificación y escriba una cédula válida.'}
      </p>

      <div role="status" aria-live="polite">
        {buscando && <p className="text-xs text-fg-muted mt-1">Consultando Hacienda…</p>}
        {consultado && actividades.length === 0 && (
          <p className="text-xs text-fg-muted mt-1">Hacienda no devolvió actividades activas: escriba el código a mano (formato 8610.0).</p>
        )}
        {avisoIva && <p className="text-xs text-fg-muted mt-1">{avisoIva}</p>}
      </div>
      {error && <p role="alert" className="text-xs text-danger mt-1">{error}</p>}

      {actividades.length > 0 && (
        <div className="mt-2">
          <label htmlFor={`${id}-lista`} className={etiqueta}>Actividades activas en Hacienda</label>
          <Select id={`${id}-lista`} value={seleccionada ? seleccionada.codigo : ''}
            onChange={(e: any) => {
              const elegida = actividades.find(a => a.codigo === e.target.value);
              if (elegida) aplicarActividad(elegida);
            }}>
            <option value="" disabled>Elija una actividad</option>
            {actividades.map(a => <option key={a.codigo} value={a.codigo}>{a.codigo} · {a.descripcion}</option>)}
          </Select>
        </div>
      )}

      {nombreDistinto && (
        <button type="button" onClick={() => onUsarNombre?.(nombre)}
          className="min-h-11 mt-1 text-xs font-semibold text-brand underline text-left">
          Usar “{nombre}”
        </button>
      )}
    </div>
  );
}
