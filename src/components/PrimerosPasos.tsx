import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ArrowRight, X, ListChecks, AlertCircle, RefreshCw, CheckCircle2, ChevronDown } from 'lucide-react';
import type { Company, HaciendaConfig, Servicio, User } from '../data/mockData';
import type { SeccionId } from './CompanySettings';
import { Button } from './ui/Button';
import { extraerCodigoActividad, normalizarCodigoActividad } from '../utils/codigoActividad';
import { terminoPersona } from '../utils/terminoPersona';
import { terminosEmpresa } from '../utils/terminosEmpresa';

/** A dónde lleva la fila de un paso: una pestaña y, si es configuración, la sección exacta. */
export interface DestinoPaso {
  tab: 'patients' | 'casos' | 'agenda' | 'facturacion' | 'branding';
  seccion?: SeccionId;
}

interface PrimerosPasosProps {
  company: Company;
  currentUser: User;
  /** Usuarios de la empresa (activos o no; aquí se cuentan solo los activos). */
  usuarios: User[];
  servicios: Servicio[];
  totalClientes: number;
  totalCasos: number;
  totalCitas: number;
  /** Comprobantes válidos: quien llama excluye los RECHAZADA y ERROR. */
  totalFacturas: number;
  onIr: (destino: DestinoPaso) => void;
}

interface Paso {
  id: string;
  titulo: string;
  descripcion: string;
  hecho: boolean;
  nota?: string;
  /** No cuenta para completar la guía. */
  opcional?: boolean;
  destino: DestinoPaso;
}

// Preferencias de interfaz (no son datos de negocio): por empresa y usuario, en este navegador.
const claveOculta = (idCompania: number, idUsuario: number) => `cc_primeros_pasos_oculta_${idCompania}_${idUsuario}`;
const claveCompletada = (idCompania: number, idUsuario: number) => `cc_primeros_pasos_completada_${idCompania}_${idUsuario}`;

function leerPreferencia(clave: string): boolean {
  try {
    return localStorage.getItem(clave) === '1';
  } catch {
    return false;
  }
}

function guardarPreferencia(clave: string, valor: boolean) {
  try {
    if (valor) localStorage.setItem(clave, '1');
    else localStorage.removeItem(clave);
  } catch {
    // Sin almacenamiento: la preferencia solo dura mientras la pantalla esté abierta.
  }
}

const contenedor = 'bg-surface rounded-card border border-border shadow-xs p-5 sm:p-6';

/** Guía de primeros pasos del dashboard (todos los perfiles; App decide a quién se la muestra). Se calcula con
 *  datos ya cargados en App; solo consulta la configuración de Hacienda (GET /api/hacienda-config/:idCompania).
 *  Se monta con key={idCompania-idUsuario} para que las preferencias se relean al cambiar de sesión. */
export default function PrimerosPasos({
  company,
  currentUser,
  usuarios,
  servicios,
  totalClientes,
  totalCasos,
  totalCitas,
  totalFacturas,
  onIr
}: PrimerosPasosProps) {
  const esLegal = company.perfilCompania === 'Legal';
  const persona = terminoPersona(company.perfilCompania);
  // Legal trae su término del servidor; los demás perfiles usan el neutro «empresa»
  const empresa = terminosEmpresa(company)?.empresa ?? 'empresa';

  const [oculta, setOculta] = useState(() => leerPreferencia(claveOculta(company.id, currentUser.id)));
  // Una vez cerrado el aviso de «todo listo» no se vuelve a mostrar nada (ni se consulta Hacienda).
  const [completadaVista, setCompletadaVista] = useState(() => leerPreferencia(claveCompletada(company.id, currentUser.id)));
  const [hacienda, setHacienda] = useState<HaciendaConfig | null>(null);
  const [haciendaConsultada, setHaciendaConsultada] = useState(false);
  const [haciendaFallo, setHaciendaFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [listosAbiertos, setListosAbiertos] = useState(false);

  // Dónde poner el foco tras ocultar/mostrar la guía (el elemento cambia de rama, así que se pide y se aplica después de pintar)
  const [pedirFoco, setPedirFoco] = useState<'mostrar' | 'titulo' | null>(null);
  const botonMostrarRef = useRef<HTMLButtonElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!pedirFoco) return;
    (pedirFoco === 'mostrar' ? botonMostrarRef.current : tituloRef.current)?.focus();
    setPedirFoco(null);
  }, [pedirFoco, oculta]);

  useEffect(() => {
    if (completadaVista) return;
    let vigente = true;
    setHaciendaConsultada(false);
    setHaciendaFallo(false);
    fetch(`/api/hacienda-config/${company.id}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('sin respuesta'))))
      .then((data: HaciendaConfig) => { if (vigente) setHacienda(data && data.ambiente ? data : null); })
      .catch(() => { if (vigente) { setHacienda(null); setHaciendaFallo(true); } })
      .finally(() => { if (vigente) setHaciendaConsultada(true); });
    return () => { vigente = false; };
  }, [company.id, intento, completadaVista]);

  const pasos = useMemo<Paso[]>(() => {
    // Empresas viejas pueden traer campos sin definir: nada de esto debe romper el dashboard
    const actividadValida = normalizarCodigoActividad(extraerCodigoActividad(company.actividadEconomica)) !== null;
    const datosFiscales = (company.razonSocial ?? '').trim() !== '' && (company.identificacion ?? '').trim() !== '' && actividadValida;
    const ubicacion = !!(company.provincia && company.canton && company.distrito) && (company.otrasSenas ?? '').trim().length >= 5;
    const servicioListo = servicios.some(s =>
      s.idCompania === company.id && s.activo && /^\d{13}$/.test(s.codigoCabys ?? '') && (s.precio > 0 || s.precioVariable === true));
    const enPruebas = hacienda?.ambiente === 'PRUEBAS_LOCAL';
    // En pruebas locales no hacen falta credenciales; en SANDBOX/PRODUCCION sí (usuario ATV, contraseña y certificado).
    const facturacionLista = !!hacienda && (enPruebas || ((hacienda.usuarioAtv ?? '').trim() !== '' && !!hacienda.tienePasswordAtv && !!hacienda.tieneCertificado));
    const horarioListo = Object.values(company.horarioAtencion ?? {}).some(d => !!d?.abre && !!d?.cierra);
    const equipo = usuarios.filter(u => u.idCompania === company.id && u.activo).length > 1;

    return [
      {
        id: 'datos-fiscales',
        titulo: 'Datos fiscales',
        descripcion: 'Razón social, identificación y una actividad económica válida.',
        hecho: datosFiscales,
        destino: { tab: 'branding', seccion: 'empresa' }
      },
      {
        id: 'ubicacion',
        titulo: 'Ubicación fiscal',
        descripcion: 'Provincia, cantón, distrito y otras señas: Hacienda las exige en cada comprobante.',
        hecho: ubicacion,
        destino: { tab: 'branding', seccion: 'empresa' }
      },
      {
        id: 'servicios',
        titulo: 'Servicios y tarifas',
        descripcion: 'Al menos un servicio activo con código CABYS y precio (o precio variable).',
        hecho: servicioListo,
        destino: { tab: 'branding', seccion: 'servicios' }
      },
      {
        id: 'facturacion-electronica',
        titulo: 'Facturación electrónica',
        descripcion: 'Ambiente de Hacienda de su empresa.',
        hecho: facturacionLista,
        nota: enPruebas ? 'Modo de pruebas: no se envía a Hacienda.' : undefined,
        destino: { tab: 'branding', seccion: 'hacienda' }
      },
      {
        id: 'horario',
        titulo: 'Horario de atención',
        descripcion: `Los días y horas en que atiende; ${esLegal ? 'las citas' : 'las reservas y citas'} se ofrecen solo dentro de él.`,
        hecho: horarioListo,
        destino: { tab: 'branding', seccion: 'horarios' }
      },
      {
        id: 'equipo',
        titulo: 'Equipo',
        descripcion: 'Agregue a las demás personas que trabajarán en su empresa.',
        hecho: equipo,
        opcional: true,
        destino: { tab: 'branding', seccion: 'usuarios' }
      },
      {
        id: 'primer-cliente',
        titulo: `Primer ${persona.minuscula}`,
        descripcion: esLegal ? 'Registre a su primer cliente para abrirle casos.' : `Registre a su primer ${persona.minuscula} para empezar su expediente.`,
        hecho: totalClientes > 0,
        destino: { tab: 'patients' }
      },
      esLegal
        ? {
            id: 'primer-caso',
            titulo: 'Primer caso',
            descripcion: 'Abra el expediente de un caso para controlar plazos, documentos y honorarios.',
            hecho: totalCasos > 0,
            destino: { tab: 'casos' }
          }
        : {
            id: 'primera-cita',
            titulo: 'Primera cita',
            descripcion: 'Agende una cita en el calendario.',
            hecho: totalCitas > 0,
            destino: { tab: 'agenda' }
          },
      {
        id: 'primera-factura',
        titulo: 'Primera factura (puede ser de prueba)',
        descripcion: 'Emita su primer comprobante electrónico.',
        hecho: totalFacturas > 0,
        destino: { tab: 'facturacion' }
      }
    ];
  }, [company, hacienda, servicios, usuarios, totalClientes, totalCasos, totalCitas, totalFacturas, esLegal, persona.minuscula]);

  if (completadaVista) return null;

  // Mientras se consulta Hacienda: esqueleto (evita que la guía aparezca y desaparezca de golpe)
  if (!haciendaConsultada) {
    return (
      <section className={contenedor} aria-busy="true" aria-label="Cargando los primeros pasos">
        <div className="h-5 w-40 rounded bg-surface-muted animate-pulse" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map(i => <div key={i} className="h-12 rounded-control bg-surface-muted animate-pulse" />)}
        </div>
      </section>
    );
  }

  const requeridos = pasos.filter(p => !p.opcional);
  const listos = requeridos.filter(p => p.hecho).length;
  const todoListo = listos === requeridos.length && !haciendaFallo;

  const cambiarOculta = (valor: boolean) => {
    setOculta(valor);
    guardarPreferencia(claveOculta(company.id, currentUser.id), valor);
    setPedirFoco(valor ? 'mostrar' : 'titulo');
  };

  // Con todo listo se felicita una sola vez y la guía desaparece al cerrar el aviso.
  if (todoListo) {
    const cerrar = () => {
      setCompletadaVista(true);
      guardarPreferencia(claveCompletada(company.id, currentUser.id), true);
    };
    return (
      <section className={`${contenedor} flex flex-col sm:flex-row sm:items-center justify-between gap-3`} aria-labelledby="primeros-pasos-listo">
        <p id="primeros-pasos-listo" role="status" className="flex items-start gap-3 text-body font-semibold text-fg">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-success" aria-hidden="true" />
          <span>Todo está listo para trabajar en su {empresa}.</span>
        </p>
        <Button variant="secondary" size="sm" className="self-start sm:self-auto shrink-0" onClick={cerrar}>Cerrar</Button>
      </section>
    );
  }

  if (oculta) {
    return (
      <p className="text-xs text-fg-muted">
        <button
          ref={botonMostrarRef}
          type="button"
          onClick={() => cambiarOculta(false)}
          className="inline-flex items-center gap-1.5 min-h-11 px-1 underline underline-offset-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-brand rounded-control"
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          Mostrar la guía de primeros pasos ({listos} de {requeridos.length} listos)
        </button>
      </p>
    );
  }

  const porcentaje = Math.round((listos / requeridos.length) * 100);
  const pendientes = pasos.filter(p => !p.hecho);
  const terminados = pasos.filter(p => p.hecho);

  // Cada fila completa es el botón (objetivo táctil de al menos 44 px)
  const fila = (p: Paso) => (
    <li key={p.id}>
      <button
        type="button"
        onClick={() => onIr(p.destino)}
        aria-label={`${p.titulo}: ${p.hecho ? 'listo' : 'pendiente'}. Ir`}
        className="w-full min-h-14 py-3 flex items-center gap-3 text-left rounded-control hover:bg-surface-muted/60 transition-colors focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span
          className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center border ${p.hecho ? 'bg-success text-white border-success' : 'border-border-strong text-transparent'}`}
          aria-hidden="true"
        >
          <Check className="w-3.5 h-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-fg">
            {p.titulo}
            {p.opcional && <span className="ml-2 text-caption font-medium text-fg-subtle">Opcional</span>}
          </span>
          <span className="block text-xs text-fg-muted">{p.descripcion}</span>
          {p.hecho && p.nota && <span className="block text-xs text-fg-muted mt-0.5">{p.nota}</span>}
        </span>
        <span className="shrink-0 inline-flex items-center gap-1 text-sm font-semibold text-brand-ink" aria-hidden="true">
          Ir <ArrowRight className="w-4 h-4" />
        </span>
      </button>
    </li>
  );

  return (
    <section aria-labelledby="primeros-pasos-titulo" className={contenedor}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="primeros-pasos-titulo" ref={tituloRef} tabIndex={-1} className="text-heading font-semibold tracking-tight text-fg focus:outline-hidden">Primeros pasos</h2>
          <p className="text-body text-fg-muted mt-0.5">Deje todo listo en su empresa para atender y facturar.</p>
        </div>
        <Button variant="ghost" size="sm" className="shrink-0 -mr-2" onClick={() => cambiarOculta(true)} icon={<X className="w-4 h-4" aria-hidden="true" />}>
          Ocultar guía
        </Button>
      </div>

      {haciendaFallo && (
        <div role="alert" className="mt-4 p-3 rounded-control bg-warning-soft border border-warning/25 text-warning text-sm flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
          <span className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            No se pudo consultar la configuración de Hacienda; el paso de facturación electrónica puede no estar al día.
          </span>
          <Button variant="outline" size="sm" className="self-start shrink-0" onClick={() => setIntento(n => n + 1)} icon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}>
            Reintentar
          </Button>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="Progreso de los primeros pasos"
          aria-valuemin={0}
          aria-valuemax={requeridos.length}
          aria-valuenow={listos}
          aria-valuetext={`${listos} de ${requeridos.length} listos`}
          className="flex-1 h-2 rounded-full bg-surface-muted overflow-hidden"
        >
          <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${porcentaje}%` }} />
        </div>
        <span className="text-sm font-semibold text-fg tabular-nums shrink-0">{listos} de {requeridos.length} listos</span>
      </div>

      {/* Pendientes primero; los pasos ya listos quedan plegados */}
      <ol className="mt-3 divide-y divide-border">
        {pendientes.map(fila)}
      </ol>

      {terminados.length > 0 && (
        <div className="mt-2 border-t border-border pt-1">
          <button
            type="button"
            onClick={() => setListosAbiertos(v => !v)}
            aria-expanded={listosAbiertos}
            aria-controls="primeros-pasos-listos"
            className="min-h-11 px-1 inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg rounded-control focus-visible:outline-2 focus-visible:outline-brand"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${listosAbiertos ? 'rotate-180' : ''}`} aria-hidden="true" />
            {listosAbiertos ? 'Ocultar' : 'Ver'} {terminados.length} {terminados.length === 1 ? 'paso listo' : 'pasos listos'}
          </button>
          <ol id="primeros-pasos-listos" hidden={!listosAbiertos} className="divide-y divide-border">
            {terminados.map(fila)}
          </ol>
        </div>
      )}
    </section>
  );
}
