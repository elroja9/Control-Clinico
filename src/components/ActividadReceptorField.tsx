import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { consultarContribuyente, identificacionValidaParaFactura, type ActividadContribuyente } from '../utils/facturacion';
import { Input } from './ui/Input';
import { Select } from './ui/Select';

interface ActividadReceptorFieldProps {
  id: string;
  /** Tipo y número de identificación del cliente (si son válidos se consulta Hacienda). */
  tipoIdentificacion: string | null | undefined;
  identificacion: string | null | undefined;
  /** Código de actividad, formato 8610.0 ('' si no hay). */
  value: string;
  onChange: (codigo: string) => void;
  /** Texto de la etiqueta (incluye si es opcional u obligatoria). */
  label: string;
  invalid?: boolean;
}

/**
 * Actividad económica del cliente como receptor: consulta Hacienda con su identificación, lista las
 * actividades activas en un selector (y elige sola si hay una única); si Hacienda no responde, deja
 * escribir el código (formato 8610.0) a mano.
 */
export default function ActividadReceptorField({ id, tipoIdentificacion, identificacion, value, onChange, label, invalid }: ActividadReceptorFieldProps) {
  const [actividades, setActividades] = useState<ActividadContribuyente[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  const ultimaBusqueda = useRef('');
  // El valor y el callback se leen por ref: la consulta solo depende de la identificación.
  const valorRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valorRef.current = value;
  onChangeRef.current = onChange;

  const numero = String(identificacion ?? '').replace(/\D/g, '');
  const identificacionValida = identificacionValidaParaFactura(tipoIdentificacion, identificacion);

  const consultar = (forzar: boolean) => {
    if (!identificacionValida || (!forzar && ultimaBusqueda.current === numero)) return () => {};
    let vigente = true;
    ultimaBusqueda.current = numero;
    setBuscando(true);
    setAviso('');
    consultarContribuyente(numero)
      .then(({ actividades: activas }) => {
        if (!vigente) return;
        setActividades(activas);
        if (activas.length === 0) setAviso('Hacienda no devolvió actividades activas: escriba el código con el formato 8610.0.');
        else if (activas.length === 1 && !valorRef.current) onChangeRef.current(activas[0].codigo);
      })
      .catch((err: any) => {
        if (!vigente) return;
        ultimaBusqueda.current = ''; // permite reintentar
        setAviso(`${err.message} Escriba el código con el formato 8610.0.`);
      })
      .finally(() => { if (vigente) setBuscando(false); });
    return () => { vigente = false; };
  };

  // Sin consulta automática: Hacienda pide no automatizar las consultas a su registro, así que solo
  // se consulta cuando el usuario pulsa «Consultar en Hacienda» (igual que el ERP). Al cambiar la
  // identificación se descarta la lista anterior, que era de otro contribuyente.
  useEffect(() => {
    setActividades([]);
    setAviso('');
    ultimaBusqueda.current = '';
  }, [tipoIdentificacion, numero]);

  const etiqueta = 'block text-fg text-xs font-semibold mb-1.5';
  // Una actividad ya guardada que Hacienda no lista ahora sigue visible en el selector.
  const faltaEnLista = value !== '' && !actividades.some(a => a.codigo === value);

  return (
    <div>
      <label htmlFor={id} className={etiqueta}>{label}</label>
      <div className="flex items-start gap-2">
        {actividades.length > 0 ? (
          <Select id={id} value={value} invalid={invalid} onChange={(e: any) => onChange(e.target.value)} wrapperClassName="flex-1 min-w-0">
            <option value="">Sin indicar</option>
            {faltaEnLista && <option value={value}>{value}</option>}
            {actividades.map(a => <option key={a.codigo} value={a.codigo}>{a.codigo} · {a.descripcion}</option>)}
          </Select>
        ) : (
          <Input id={id} inputMode="decimal" maxLength={6} value={value} invalid={invalid} placeholder="ej. 8610.0" wrapperClassName="flex-1 min-w-0"
            onChange={(e: any) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
            leadingIcon={buscando ? <Loader2 className="animate-spin" /> : <Search />} />
        )}
        {identificacionValida && (
          <button type="button" onClick={() => consultar(true)} disabled={buscando}
            className="min-h-11 px-3 text-xs font-semibold text-brand underline disabled:opacity-50">
            Consultar en Hacienda
          </button>
        )}
      </div>
      {aviso && <p className="text-xs text-fg-muted mt-1">{aviso}</p>}
    </div>
  );
}
