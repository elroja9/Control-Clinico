import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MapPin, Navigation, AlertCircle, ExternalLink } from 'lucide-react';
import { loadGoogleMapsScript } from '../../utils/loadGoogleMaps';
import { controlBase } from './Input';
import { cx } from './cx';

export interface LugarSeleccionado {
  direccion: string;
  lat: number;
  lng: number;
}

export interface BuscadorLugarProps {
  id: string;
  label?: string;
  /** Texto visible en el campo. */
  value: string;
  lat: number | null | undefined;
  lng: number | null | undefined;
  /**
   * Se llama al teclear. El padre debe limpiar lat/lng aquí: el texto y las coordenadas
   * no pueden divergir.
   */
  onTextoCambia: (texto: string) => void;
  onSeleccionar: (lugar: LugarSeleccionado) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Muestra el botón "Usar mi ubicación actual" (geolocalización del dispositivo). */
  permitirUbicacionActual?: boolean;
  required?: boolean;
  /** Mensaje de error del padre (p. ej. validación al guardar). */
  error?: string;
}

const MAX_DIRECCION = 255;
const TEXTO_UBICACION_DISPOSITIVO = 'Ubicación compartida desde el dispositivo';

/** Texto de la dirección: "Nombre, dirección" salvo que la dirección ya empiece por el nombre. */
function textoDeLugar(place: any, respaldo: string): string {
  const nombre: string = place?.name ?? '';
  const direccion: string = place?.formatted_address ?? '';
  let texto = respaldo;
  if (nombre && direccion && !direccion.startsWith(nombre)) texto = `${nombre}, ${direccion}`;
  else if (direccion) texto = direccion;
  else if (nombre) texto = nombre;
  return texto.slice(0, MAX_DIRECCION);
}

/**
 * Buscador de lugares con Google Places Autocomplete. El Autocomplete se crea en un efecto
 * ligado al montaje del <input>, así funciona cada vez que el componente se vuelve a montar.
 */
export function BuscadorLugar({
  id,
  label,
  value,
  lat,
  lng,
  onTextoCambia,
  onSeleccionar,
  placeholder = 'Escriba y elija una sugerencia de la lista',
  disabled = false,
  permitirUbicacionActual = false,
  required = false,
  error
}: BuscadorLugarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [mapsListo, setMapsListo] = useState(false);
  const [errorCarga, setErrorCarga] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState('');
  const [ubicando, setUbicando] = useState(false);
  const ayudaId = useId();

  // El callback vigente se lee desde una ref: el Autocomplete no se recrea en cada render.
  const onSeleccionarRef = useRef(onSeleccionar);
  onSeleccionarRef.current = onSeleccionar;

  const tieneCoordenadas = lat != null && lng != null;

  // Carga del script de Google Maps (el mismo que usa la reserva en línea)
  useEffect(() => {
    let cancelado = false;
    fetch('/api/public/config')
      .then(res => res.json())
      .then(data => loadGoogleMapsScript(data.googleMapsApiKey))
      .then(() => { if (!cancelado) setMapsListo(true); })
      .catch(() => { if (!cancelado) setErrorCarga(true); });
    return () => { cancelado = true; };
  }, []);

  // Autocomplete atado al <input> montado
  useEffect(() => {
    const input = inputRef.current;
    const google = (window as any).google;
    if (!mapsListo || !input || !google?.maps?.places) return;
    const autocomplete = new google.maps.places.Autocomplete(input, {
      fields: ['name', 'formatted_address', 'geometry', 'place_id']
    });
    autocomplete.addListener('place_changed', () => {
      const place = autocomplete.getPlace();
      const ubicacion = place?.geometry?.location;
      // Enter con texto libre: Google devuelve un lugar sin geometría, no se toma como ubicado
      if (!ubicacion) return;
      onSeleccionarRef.current({
        direccion: textoDeLugar(place, input.value),
        lat: ubicacion.lat(),
        lng: ubicacion.lng()
      });
    });
    return () => {
      google.maps.event.clearInstanceListeners(autocomplete);
    };
  }, [mapsListo]);

  const usarUbicacionActual = () => {
    setErrorUbicacion('');
    const fallo = () => {
      setUbicando(false);
      setErrorUbicacion('No se pudo obtener su ubicación. Busque la dirección manualmente.');
    };
    if (!navigator.geolocation) { fallo(); return; }
    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        const terminar = (direccion: string) => {
          setUbicando(false);
          onSeleccionarRef.current({ direccion: direccion.slice(0, MAX_DIRECCION), lat: latitude, lng: longitude });
        };
        const Geocoder = (window as any).google?.maps?.Geocoder;
        if (!Geocoder) { terminar(TEXTO_UBICACION_DISPOSITIVO); return; }
        try {
          new Geocoder().geocode({ location: { lat: latitude, lng: longitude } }, (resultados: any[] | null, estado: string) => {
            const direccion = estado === 'OK' ? resultados?.[0]?.formatted_address : '';
            terminar(direccion || TEXTO_UBICACION_DISPOSITIVO);
          });
        } catch {
          terminar(TEXTO_UBICACION_DISPOSITIVO);
        }
      },
      fallo,
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const cargando = !mapsListo && !errorCarga;
  const hayTexto = value.trim().length > 0;

  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-fg">
          {label}
          {required && <span className="text-danger" aria-hidden="true"> *</span>}
        </label>
      )}
      <div className="relative">
        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-fg-subtle [&_svg]:w-4 [&_svg]:h-4" aria-hidden="true">
          <MapPin />
        </span>
        <input
          ref={inputRef}
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          maxLength={MAX_DIRECCION}
          onChange={e => { setErrorUbicacion(''); onTextoCambia(e.target.value); }}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
          placeholder={placeholder}
          disabled={disabled}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={ayudaId}
          className={cx(controlBase, 'pl-10 pr-3.5', error && 'border-danger hover:border-danger focus:border-danger')}
        />
      </div>

      <div id={ayudaId} className="space-y-1.5 text-xs" aria-live="polite">
        {cargando && (
          <p className="flex items-center gap-1.5 text-fg-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Cargando buscador…
          </p>
        )}
        {errorCarga && (
          <p role="alert" className="flex items-start gap-1.5 text-danger font-medium">
            <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
            No se pudo cargar el buscador de Google. Revise la conexión e intente de nuevo.
          </p>
        )}
        {error && (
          <p className="flex items-start gap-1.5 text-danger font-medium">
            <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {tieneCoordenadas ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-success font-medium">
            <span>✓ Punto ubicado en el mapa</span>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 min-h-6 text-brand-ink font-semibold hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Ver en Google Maps
            </a>
          </p>
        ) : hayTexto && !errorCarga ? (
          <p className="text-fg-muted">Seleccione una sugerencia de la lista para ubicar el punto.</p>
        ) : null}
        {errorUbicacion && (
          <p role="alert" className="flex items-start gap-1.5 text-danger font-medium">
            <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
            {errorUbicacion}
          </p>
        )}
      </div>

      {permitirUbicacionActual && (
        <button
          type="button"
          onClick={usarUbicacionActual}
          disabled={disabled || ubicando}
          className="min-h-11 px-3.5 rounded-control border border-border-strong bg-surface text-sm font-semibold text-fg hover:bg-surface-muted inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 w-full sm:w-auto focus-visible:outline-2 focus-visible:outline-brand"
        >
          {ubicando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Navigation className="w-4 h-4" aria-hidden="true" />}
          Usar mi ubicación actual
        </button>
      )}
    </div>
  );
}
