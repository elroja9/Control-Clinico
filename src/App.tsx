import { useState, useEffect, useMemo, Fragment, type CSSProperties } from 'react';
import {
  Users,
  Activity,
  Calendar,
  Building2,
  Search,
  Plus,
  Trash2,
  Edit,
  ClipboardList,
  Dumbbell,
  Apple,
  Printer,
  LogOut,
  Lock,
  Menu,
  X,
  UserCircle,
  Share2,
  Receipt,
  Landmark,
  FileSpreadsheet,
  BarChart3,
  Loader2,
  FolderOpen,
  BookOpen,
  FileSearch,
  Gift,
  Inbox,
  Truck,
  ChevronDown,
  type LucideIcon
} from 'lucide-react';
import { notify, confirmar } from './components/ui/Feedback';
import { etiquetaZonaDolor } from './components/PainMapSelector';
import { TIPOS_IDENTIFICACION } from './utils/identificacion';
import { hayVariasEspecialidades } from './utils/especialidades';
import { limpiarDatosLocalesSensibles } from './utils/almacenamientoLocal';
import { SegmentedControl } from './components/ui/SegmentedControl';
import { Avatar } from './components/ui/Avatar';
import { Badge } from './components/ui/Badge';
import { Skeleton } from './components/ui/Skeleton';
import { Button } from './components/ui/Button';
import { IconButton } from './components/ui/IconButton';
import { ResponsiveModal } from './components/ui/ResponsiveModal';
import { Input } from './components/ui/Input';
import { Card } from './components/ui/Card';
import { EmptyState } from './components/ui/EmptyState';
import { StatCard } from './components/ui/StatCard';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell
} from 'recharts';

import {
  defaultCompanies,
  defaultPatients,
  defaultConsultations,
  defaultUsers,
  defaultCitas,
  defaultSmtpConfigs,
  defaultNotificationLogs,
  defaultCalendarBlocks,
  defaultPorcentajesDieta,
  defaultPlantillasDieta,
  defaultServicios,
  Company,
  Patient,
  Consultation,
  User,
  Cita,
  CompaniaSmtpConfig,
  NotificationLog,
  SmtpConfigInput,
  CalendarBlock,
  PorcentajeDieta,
  PlantillaDieta,
  CompanyPayment,
  Servicio,
  Factura,
  CuentaCobrar,
  SaldoFavorCliente,
  Proveedor,
  CuentaPagar,
  CasoLegal
} from './data/mockData';
import { terminoPersona } from './utils/terminoPersona';
import { terminosEmpresa } from './utils/terminosEmpresa';
import CompanySettings, { type SeccionId } from './components/CompanySettings';
import PrimerosPasos, { type DestinoPaso } from './components/PrimerosPasos';
import FacturacionDirectaModal from './components/FacturacionDirectaModal';
import PatientForm from './components/PatientForm';
import ConsultationForm from './components/ConsultationForm';
import ReportView from './components/ReportView';
import LoginView, { type BanderasSesion } from './components/LoginView';
import { normalizarModulos, tabDeAterrizaje, tabPermitidaPorModulos } from './utils/accesoModulos';
import type { ModuloId } from './utils/rolesModulos';
import AgendaCalendar from './components/AgendaCalendar';
import FidelidadPacientePanel from './components/FidelidadPacientePanel';
import { pedirFidelidad, type ConfiguracionFidelidadApi } from './utils/fidelidad';
import SaasAdminPanel from './components/SaasAdminPanel';
import MyProfile from './components/MyProfile';
import CambioContrasenaObligatorio from './components/CambioContrasenaObligatorio';
import OnlineBookingShare from './components/OnlineBookingShare';
import FacturacionManager from './components/FacturacionManager';
import CxCManager from './components/CxCManager';
import ProveedorManager from './components/ProveedorManager';
import CxPManager, { type ImportarXmlResultado } from './components/CxPManager';
import FacturasRecibidasManager from './components/FacturasRecibidasManager';
import type { ImportarXmlPayload } from './components/ImportarComprobanteModal';
import { postConConfirmacionPeriodo } from './utils/periodoCerrado';
import ReportesFiscales from './components/ReportesFiscales';
import ReporteriaClinica from './components/ReporteriaClinica';
import CasosLegalesManager from './components/CasosLegalesManager';
import ManualUsuario from './components/ManualUsuario';
import ParametrosRentaManager from './components/ParametrosRentaManager';
import ConsultasHacienda from './components/hacienda/ConsultasHacienda';

// Recharts pinta con atributos SVG, que no resuelven var(--token): estos hex replican los tokens
// de src/index.css (border, border-strong, fg-subtle, fg, surface-muted, success, warning, danger).
const CHART_COLORS = {
  grid: '#e5e7eb',
  axis: '#cbd5e1',
  tick: '#64748b',
  label: '#0f172a',
  cursor: '#f1f3f6',
  success: '#047857',
  warning: '#b45309',
  danger: '#be123c'
} as const;

type TabId = 'dashboard' | 'patients' | 'consultations' | 'agenda' | 'branding' | 'saas-admin' | 'mi-perfil' | 'reservas-online' | 'facturacion' | 'cxp' | 'cxp-recibidas' | 'proveedores' | 'reportes-fiscales' | 'consultas-hacienda' | 'reporteria' | 'casos' | 'manual';

const TAB_IDS: TabId[] = ['dashboard', 'patients', 'consultations', 'agenda', 'branding', 'saas-admin', 'mi-perfil', 'reservas-online', 'facturacion', 'cxp', 'cxp-recibidas', 'proveedores', 'reportes-fiscales', 'consultas-hacienda', 'reporteria', 'casos', 'manual'];

// Pestañas permitidas al rol Contador (finanzas + perfil + manual).
const TABS_CONTADOR: TabId[] = ['facturacion', 'cxp', 'cxp-recibidas', 'proveedores', 'reportes-fiscales', 'consultas-hacienda', 'mi-perfil', 'manual'];

// Ítems padre del menú (desplegables): id del padre → pestañas hijas. Sirve para expandirlo solo
// cuando la pestaña activa es una de sus hijas.
type GrupoNavId = `grupo-${string}`;
const GRUPOS_NAV: Record<GrupoNavId, TabId[]> = {
  'grupo-cxp': ['cxp', 'cxp-recibidas', 'proveedores']
};

// Orden en que se busca a dónde aterrizar cuando la pestaña pedida no está permitida por los módulos del rol.
const TABS_ATERRIZAJE: TabId[] = ['dashboard', 'patients', 'casos', 'agenda', 'consultations', 'facturacion', 'cxp', 'cxp-recibidas', 'proveedores', 'reportes-fiscales', 'consultas-hacienda', 'reporteria', 'branding', 'reservas-online'];

const SIN_BANDERAS: BanderasSesion = { esSaasAdmin: false, esCompaniaPlataforma: false };

// La pestaña activa vive en el hash (#/agenda): refrescar la página no la pierde, se puede
// enlazar directo a una sección y el botón "Atrás" del navegador vuelve a la anterior.
// null = el hash no trae una pestaña válida (p. ej. recién abierta la app).
const tabDelHash = (): TabId | null => {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (TAB_IDS as string[]).includes(h) ? (h as TabId) : null;
};
const tabFromHash = (): TabId => tabDelHash() ?? 'dashboard';

// Fecha local YYYY-MM-DD (toISOString() usa UTC y en Costa Rica adelanta el día después de las 6 p. m.)
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Suma días a una fecha YYYY-MM-DD en hora local (sin pasar por UTC)
const sumarDiasFecha = (fecha: string, dias: number) => {
  const [y, m, d] = fecha.split('-').map(Number);
  const f = new Date(y, m - 1, d + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};
const fechaCorta = (fecha: string) => fecha.split('-').reverse().join('/');

interface NavItem {
  id: TabId | GrupoNavId;
  label: string;
  /** Título de la barra superior cuando difiere de la etiqueta del menú. */
  titulo?: string;
  icon: LucideIcon;
  iconClass?: string;
  badge?: string | number;
  badgeClass?: string;
  /** Si trae hijos, el ítem es un padre desplegable (no navega por sí mismo). */
  children?: NavItem[];
}

export default function App() {
  // --- Persistent Storage Core (Synced with MySQL Backend) ---
  const [dbStatus, setDbStatus] = useState<{connected: boolean} | null>(null);
  
  const [companies, setCompanies] = useState<Company[]>(() => {
    const local = localStorage.getItem('fisio_companies');
    return local ? JSON.parse(local) : defaultCompanies;
  });

  const [patients, setPatients] = useState<Patient[]>(() => {
    const local = localStorage.getItem('fisio_patients');
    return local ? JSON.parse(local) : defaultPatients;
  });

  const [consultations, setConsultations] = useState<Consultation[]>(() => {
    const local = localStorage.getItem('fisio_consultations');
    return local ? JSON.parse(local) : defaultConsultations;
  });

  const [selectedCompanyId, setSelectedCompanyId] = useState<number>(() => {
    const local = localStorage.getItem('fisio_selected_company_id');
    return local ? parseInt(local) : 1;
  });

  const [users, setUsers] = useState<User[]>(() => {
    const local = localStorage.getItem('fisio_users');
    return local ? JSON.parse(local) : defaultUsers;
  });

  // El usuario actual ya no se restaura desde localStorage: la sesión real vive en una cookie
  // httpOnly firmada por el servidor (ver server/auth.ts) y se recupera vía GET /api/me al
  // montar la app — así un valor de localStorage manipulado no puede simular un login.
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  // Contador: solo finanzas, en solo lectura y sin datos clínicos (el servidor lo hace cumplir).
  const esContador = currentUser?.rol === 'Contador';
  // Banderas calculadas por el servidor (el id de la empresa de plataforma no se conoce aquí).
  const [banderasSesion, setBanderasSesion] = useState<BanderasSesion>(SIN_BANDERAS);
  const esSaasAdmin = !!currentUser && banderasSesion.esSaasAdmin;
  const esCompaniaPlataforma = !!currentUser && banderasSesion.esCompaniaPlataforma;
  // Módulos efectivos del rol (login y /api/me). null = el servidor no los informó: no se filtra nada.
  const haySesion = !!currentUser;
  const modulos: ModuloId[] | null = useMemo(
    () => (haySesion ? normalizarModulos(banderasSesion.modulos) : null),
    [haySesion, banderasSesion.modulos]
  );
  const tieneModulo = (id: ModuloId) => modulos === null || modulos.includes(id);
  const [authChecked, setAuthChecked] = useState(false);

  const [citas, setCitas] = useState<Cita[]>(() => {
    const local = localStorage.getItem('fisio_citas');
    return local ? JSON.parse(local) : defaultCitas;
  });

  const [smtpConfigs, setSmtpConfigs] = useState<CompaniaSmtpConfig[]>(() => {
    const local = localStorage.getItem('fisio_smtp_configs');
    return local ? JSON.parse(local) : defaultSmtpConfigs;
  });

  const [logs, setLogs] = useState<NotificationLog[]>(() => {
    const local = localStorage.getItem('fisio_notification_logs');
    return local ? JSON.parse(local) : defaultNotificationLogs;
  });

  const [calendarBlocks, setCalendarBlocks] = useState<CalendarBlock[]>(() => {
    const local = localStorage.getItem('fisio_calendar_blocks');
    return local ? JSON.parse(local) : defaultCalendarBlocks;
  });

  const [porcentajesDieta, setPorcentajesDieta] = useState<PorcentajeDieta[]>(() => {
    const local = localStorage.getItem('fisio_porcentajes_dieta');
    return local ? JSON.parse(local) : defaultPorcentajesDieta;
  });

  const [plantillasDieta, setPlantillasDieta] = useState<PlantillaDieta[]>(() => {
    const local = localStorage.getItem('fisio_plantillas_dieta');
    return local ? JSON.parse(local) : defaultPlantillasDieta;
  });

  const [servicios, setServicios] = useState<Servicio[]>(() => {
    const local = localStorage.getItem('fisio_servicios');
    return local ? JSON.parse(local) : defaultServicios;
  });

  const [companyPayments, setCompanyPayments] = useState<CompanyPayment[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [cxc, setCxc] = useState<CuentaCobrar[]>([]);
  const [saldosFavor, setSaldosFavor] = useState<SaldoFavorCliente[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [cxp, setCxp] = useState<CuentaPagar[]>([]);
  const [casos, setCasos] = useState<CasoLegal[]>([]);

  // --- Session bootstrap: restores the login from the httpOnly session cookie, if any ---
  useEffect(() => {
    fetch('/api/db-status')
      .then(res => res.json())
      .then(data => setDbStatus(data))
      .catch(err => console.error("Error fetching database status:", err));

    fetch('/api/me')
      .then(res => {
        if (!res.ok) throw new Error("No autenticado");
        return res.json();
      })
      .then(data => {
        setBanderasSesion({ esSaasAdmin: !!data.esSaasAdmin, esCompaniaPlataforma: !!data.esCompaniaPlataforma, modulos: Array.isArray(data.modulos) ? data.modulos : null });
        // El SaaS admin aterriza en Administración SaaS si la URL no trae otra pestaña válida
        // (el listener de hashchange actualiza la pestaña activa).
        if (data.esSaasAdmin && !tabDelHash()) window.location.hash = '/saas-admin';
        setCurrentUser(data.user);
        setSelectedCompanyId(data.user.idCompania);
        if (data.company) {
          setCompanies(prev => prev.some((c: Company) => c.id === data.company.id) ? prev.map((c: Company) => c.id === data.company.id ? data.company : c) : [...prev, data.company]);
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  // Pendientes de la bandeja de comprobantes recibidos (insignia del menú). Se refresca tras
  // importar, descartar o revisar el correo.
  const recargarFacturasCorreoPendientes = () => {
    fetch('/api/facturas-correo/resumen')
      .then(res => { if (!res.ok) throw new Error('API error'); return res.json(); })
      .then(data => { if (typeof data?.pendientes === 'number') setFacturasCorreoPendientes(data.pendientes); })
      .catch(() => console.log('No se pudo cargar el resumen de facturas recibidas'));
  };

  // Carga una lista del servidor. Con 403 (el rol ya no tiene ese módulo) se vacía la lista, que además
  // sobrescribe la copia local, para no dejar datos viejos a la vista. Con error de red o 5xx se conserva
  // el respaldo local, como siempre.
  const cargarListaConRespaldo = (url: string, aplicar: (data: any) => void, vaciar: () => void, etiqueta: string) => {
    fetch(url)
      .then(async res => {
        if (res.status === 403) { vaciar(); return; }
        if (!res.ok) throw new Error("API error");
        aplicar(await res.json());
      })
      .catch(() => console.log(`MySQL offline, using local fallback for ${etiqueta}`));
  };

  // --- Tenant data load: only once there's a logged-in session, since every one of these
  // endpoints now requires auth and is scoped server-side to the current user's company ---
  useEffect(() => {
    // Con contraseña temporal el servidor responde 403 a todo salvo el cambio de contraseña.
    if (!currentUser || currentUser.debeCambiarContrasena) return;

    fetch('/api/companies')
      .then(res => {
        // A 401 here means the session cookie expired (or was revoked) while the app was
        // open — bounce back to the login screen instead of silently running on stale data.
        if (res.status === 401) { limpiarDatosLocalesSensibles(); setCurrentUser(null); throw new Error("Sesión expirada"); }
        if (!res.ok) throw new Error("API error");
        return res.json();
      })
      .then(data => { if (data && data.length > 0) setCompanies(data); })
      .catch(err => console.log("MySQL offline, using local storage fallback for companies"));

    // El Contador no carga nada clínico ni de configuración (el servidor le respondería 403).
    if (!esContador) {
    cargarListaConRespaldo('/api/users', data => { if (data && data.length > 0) setUsers(data); }, () => setUsers([]), 'users');
    cargarListaConRespaldo('/api/patients', data => { if (data && data.length > 0) setPatients(data); }, () => setPatients([]), 'patients');
    cargarListaConRespaldo('/api/consultations', data => { if (data && data.length > 0) setConsultations(data); }, () => setConsultations([]), 'consultations');
    cargarListaConRespaldo('/api/citas', data => { if (data && data.length > 0) setCitas(data); }, () => setCitas([]), 'citas');
    cargarListaConRespaldo('/api/smtp-configs', data => { if (data && data.length > 0) setSmtpConfigs(data); }, () => setSmtpConfigs([]), 'SMTP configs');
    cargarListaConRespaldo('/api/notification-logs', data => { if (data && data.length > 0) setLogs(data); }, () => setLogs([]), 'logs');
    cargarListaConRespaldo('/api/calendar-blocks', data => { if (data && data.length > 0) setCalendarBlocks(data); }, () => setCalendarBlocks([]), 'calendar blocks');
    cargarListaConRespaldo('/api/porcentajes-dieta', data => { if (Array.isArray(data)) setPorcentajesDieta(data); }, () => setPorcentajesDieta([]), 'porcentajes de dieta');
    cargarListaConRespaldo('/api/plantillas-dieta', data => { if (Array.isArray(data)) setPlantillasDieta(data); }, () => setPlantillasDieta([]), 'plantillas de dieta');
    }

    cargarListaConRespaldo('/api/servicios', data => { if (data && data.length > 0) setServicios(data); }, () => setServicios([]), 'servicios');

    fetch('/api/facturas')
      .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
      .then(data => { if (data) setFacturas(data); })
      .catch(err => console.log("MySQL offline, no factura history available"));

    fetch('/api/cxc')
      .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
      .then(data => { if (data) setCxc(data); })
      .catch(err => console.log("MySQL offline, no CxC history available"));

    fetch('/api/saldos-favor')
      .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
      .then(data => { if (data) setSaldosFavor(data); })
      .catch(err => console.log("MySQL offline, no saldos a favor available"));

    // Cuentas por pagar y proveedores solo se piden si el rol tiene alguno de esos módulos (si no, el
    // servidor respondería 403; de todos modos un 403 solo se registra y no interrumpe el arranque).
    if (tieneModulo('cxp') || tieneModulo('cxp-recibidas') || tieneModulo('proveedores')) {
      fetch('/api/proveedores')
        .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
        .then(data => { if (data) setProveedores(data); })
        .catch(err => console.log("MySQL offline, no proveedores available"));

      fetch('/api/cxp')
        .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
        .then(data => { if (data) setCxp(data); })
        .catch(err => console.log("MySQL offline, no CxP history available"));
    }

    if (tieneModulo('cxp-recibidas')) recargarFacturasCorreoPendientes();

    if (!esContador && tieneModulo('casos')) {
      fetch('/api/casos')
        .then(res => { if (!res.ok) throw new Error("API error"); return res.json(); })
        .then(data => { if (Array.isArray(data)) setCasos(data); })
        .catch(err => console.log("No se pudieron cargar los casos legales"));
    }
  }, [currentUser?.id, currentUser?.debeCambiarContrasena]);

  // Citas created externally (public online booking, src/components/PublicBooking.tsx —
  // a separate unauthenticated endpoint) land straight in the DB with no way to notify an
  // already-open tab. Refetch on tab refocus (fast path for "I just came back to check")
  // plus a timer as a safety net for a tab that stays continuously visible.
  useEffect(() => {
    if (!currentUser || currentUser.debeCambiarContrasena || esContador) return;

    const cargarCitas = () => {
      cargarListaConRespaldo('/api/citas', data => { if (data && data.length > 0) setCitas(data); }, () => setCitas([]), 'citas (refresco)');
    };

    const onVisibilityChange = () => { if (document.visibilityState === 'visible') cargarCitas(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = setInterval(cargarCitas, 30000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(intervalId);
    };
  }, [currentUser?.id, currentUser?.debeCambiarContrasena]);

  // Save state updates to LocalStorage as secondary local cache / fallback
  useEffect(() => {
    localStorage.setItem('fisio_companies', JSON.stringify(companies));
  }, [companies]);

  useEffect(() => {
    localStorage.setItem('fisio_patients', JSON.stringify(patients));
  }, [patients]);

  useEffect(() => {
    localStorage.setItem('fisio_consultations', JSON.stringify(consultations));
  }, [consultations]);

  useEffect(() => {
    localStorage.setItem('fisio_citas', JSON.stringify(citas));
  }, [citas]);

  useEffect(() => {
    localStorage.setItem('fisio_calendar_blocks', JSON.stringify(calendarBlocks));
  }, [calendarBlocks]);

  useEffect(() => {
    localStorage.setItem('fisio_porcentajes_dieta', JSON.stringify(porcentajesDieta));
  }, [porcentajesDieta]);

  useEffect(() => {
    localStorage.setItem('fisio_plantillas_dieta', JSON.stringify(plantillasDieta));
  }, [plantillasDieta]);

  useEffect(() => {
    localStorage.setItem('fisio_servicios', JSON.stringify(servicios));
  }, [servicios]);

  useEffect(() => {
    localStorage.setItem('fisio_smtp_configs', JSON.stringify(smtpConfigs));
  }, [smtpConfigs]);

  useEffect(() => {
    localStorage.setItem('fisio_notification_logs', JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    localStorage.setItem('fisio_selected_company_id', selectedCompanyId.toString());
  }, [selectedCompanyId]);

  useEffect(() => {
    localStorage.setItem('fisio_users', JSON.stringify(users));
  }, [users]);

  // Sync selectedCompanyId with logged-in user's company to prevent cross-company viewing
  useEffect(() => {
    if (currentUser && selectedCompanyId !== currentUser.idCompania) {
      setSelectedCompanyId(currentUser.idCompania);
    }
  }, [currentUser, selectedCompanyId]);

  // Active Company Context
  const activeCompany = companies.find(c => c.id === selectedCompanyId) || companies[0];

  // App Navigation Tabs (sincronizadas con el hash de la URL, ver tabFromHash)
  const [activeTabState, setActiveTabState] = useState<TabId>(tabFromHash);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Ítems padre del menú que están desplegados (se abren solos si la pestaña activa es una hija).
  const [gruposNavAbiertos, setGruposNavAbiertos] = useState<string[]>([]);
  // Comprobantes recibidos por correo aún sin importar ni descartar (insignia del submenú).
  const [facturasCorreoPendientes, setFacturasCorreoPendientes] = useState(0);
  // Proveedor elegido en "Ver cuentas": CxPManager lo consume al abrirse.
  const [idProveedorFiltroCxp, setIdProveedorFiltroCxp] = useState<number | null>(null);

  // El Contador solo ve estas pestañas: cualquier otra (hash manual, enlace viejo) cae en Facturación.
  // El servidor además le niega los datos clínicos (lista blanca por rol), esto es solo la capa visual.
  // Un despacho (Legal) no tiene historial de consultas ni reportería: esos enlaces caen en el resumen.
  const legalSinPestana = !!currentUser && activeCompany?.perfilCompania === 'Legal' && (activeTabState === 'consultations' || activeTabState === 'reporteria');
  const tabSegunPerfil: TabId = esContador && !TABS_CONTADOR.includes(activeTabState) ? 'facturacion' : legalSinPestana ? 'dashboard' : activeTabState;
  // Encima de lo anterior, los módulos del rol de la empresa: si la pestaña no está permitida se va a la primera
  // permitida del menú (respetando Contador y perfil Legal) y, si no hay ninguna, a Mi Perfil.
  const esLegalActivo = activeCompany?.perfilCompania === 'Legal';
  const candidatasAterrizaje = TABS_ATERRIZAJE.filter(t =>
    (!esContador || TABS_CONTADOR.includes(t)) &&
    (esLegalActivo ? t !== 'consultations' && t !== 'reporteria' : t !== 'casos')
  );
  const activeTab: TabId = currentUser && modulos !== null ? tabDeAterrizaje<TabId>(tabSegunPerfil, modulos, candidatasAterrizaje) : tabSegunPerfil;
  useEffect(() => {
    if ((esContador || legalSinPestana || modulos !== null) && activeTab !== activeTabState) window.location.hash = `/${activeTab}`;
  }, [esContador, legalSinPestana, modulos, activeTab, activeTabState]);

  // Programa de fidelidad de la clínica (Contador y plataforma no lo usan). Se relee al cambiar de pestaña para que
  // activarlo o apagarlo en Configuración se refleje en la agenda y en los expedientes sin recargar la página.
  const [fidelidadActiva, setFidelidadActiva] = useState(false);
  const [fidelidadPaciente, setFidelidadPaciente] = useState<Patient | null>(null);
  useEffect(() => {
    if (!currentUser || currentUser.debeCambiarContrasena || esContador || esCompaniaPlataforma) { setFidelidadActiva(false); return; }
    let cancelado = false;
    pedirFidelidad<ConfiguracionFidelidadApi>('/api/fidelidad/configuracion')
      .then(cfg => { if (!cancelado) setFidelidadActiva(cfg.fidelidadActiva); })
      .catch(() => { if (!cancelado) setFidelidadActiva(false); });
    return () => { cancelado = true; };
  }, [currentUser?.id, currentUser?.debeCambiarContrasena, esContador, esCompaniaPlataforma, activeTab]);

  // Releer las citas (tras canjear una sesión gratis la cita cambia de estado en el servidor).
  const recargarCitas = () => {
    fetch('/api/citas')
      .then(res => { if (!res.ok) throw new Error('API error'); return res.json(); })
      .then(data => { if (Array.isArray(data)) setCitas(data); })
      .catch(() => console.log('No se pudo refrescar citas'));
  };

  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    if (tabFromHash() !== tab) window.location.hash = `/${tab}`;
    window.scrollTo({ top: 0 });
  };

  // Si la pestaña activa es hija de un ítem padre del menú, se despliega (también con #/cxp-recibidas).
  useEffect(() => {
    const padres = (Object.keys(GRUPOS_NAV) as GrupoNavId[]).filter(g => GRUPOS_NAV[g].includes(activeTab));
    if (padres.length === 0) return;
    setGruposNavAbiertos(prev => (padres.every(p => prev.includes(p)) ? prev : [...prev, ...padres.filter(p => !prev.includes(p))]));
  }, [activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTabState(tabFromHash());
      // "Atrás" desde el reporte de una consulta vuelve a la lista (el reporte es de solo lectura)
      setSelectedReportConsultation(null);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // El menú móvil se cierra con Escape
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMobileMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isMobileMenuOpen]);

  // --- Login and Company Registration Handlers ---
  const handleLoginSuccess = (user: User, company: Company | undefined, banderas: BanderasSesion) => {
    setBanderasSesion(banderas);
    setCurrentUser(user);
    setSelectedCompanyId(user.idCompania);
    if (company) {
      setCompanies(prev => prev.some(c => c.id === company.id) ? prev.map(c => c.id === company.id ? company : c) : [...prev, company]);
    }
    // El SaaS admin aterriza en Administración SaaS; los demás, en el resumen.
    setActiveTab(banderas.esSaasAdmin ? 'saas-admin' : 'dashboard');
  };

  // Registro público de empresa nueva: ninguna de las dos llamadas manda un `id` real (ver
  // LoginView) — el id definitivo lo asigna la base de datos, así que la segunda llamada
  // (crear el admin) usa el id que la primera realmente devolvió, no uno adivinado en el
  // cliente. Ambas respuestas se revisan explícitamente (`res.ok`) porque un 400 (usuario
  // duplicado, etc.) sigue siendo JSON válido y no cae solo en el `catch`.
  const handleRegisterCompany = async (newCompany: Company, newAdminUser: User): Promise<{ ok: boolean; error?: string }> => {
    try {
      const companyRes = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCompany)
      });
      const savedCompany = await companyRes.json();
      if (!companyRes.ok) {
        return { ok: false, error: savedCompany.error || 'No se pudo registrar la empresa.' };
      }
      setCompanies(prev => [...prev, savedCompany]);

      const userRes = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newAdminUser, idCompania: savedCompany.id })
      });
      const savedUser = await userRes.json();
      if (!userRes.ok) {
        return { ok: false, error: savedUser.error || 'No se pudo crear el usuario administrador.' };
      }
      setUsers(prev => [...prev, savedUser]);
      return { ok: true };
    } catch (err: any) {
      console.error("Error registering company to MySQL:", err);
      return { ok: false, error: 'No se pudo conectar con el servidor. Intente de nuevo.' };
    }
  };

  // Devuelve true si se guardó; si no, el formulario de Configuración se queda abierto con el error visible.
  const handleUpdateCompany = (updated: Company): Promise<boolean> =>
    fetch('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated)
    })
    .then(async res => {
      const data = await res.json();
      // Un 500 (p.ej. logo demasiado grande) sigue devolviendo JSON válido — sin este chequeo,
      // el catch de abajo nunca se dispara y el fallo queda invisible: la empresa se actualiza
      // "de forma optimista" en el estado local pero nunca se guardó de verdad en la base de
      // datos, así que el cambio desaparece en el siguiente refresco.
      if (!res.ok) {
        notify.error(data.error || 'No se pudo guardar la empresa.');
        return false;
      }
      setCompanies(prev => prev.map(c => c.id === data.id ? data : c));
      notify.success(data.perfilCompania === 'Legal' ? 'Los datos del despacho se guardaron.' : 'Los datos de la clínica se guardaron.');
      return true;
    })
    .catch(err => {
      console.error("Error updating company in MySQL:", err);
      notify.error('Error de conexión al guardar la empresa.');
      return false;
    });

  // Devuelve la empresa creada (con el id real del servidor) o null si falló
  const handleAddCompany = (newComp: Company): Promise<Company | null> =>
    fetch('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newComp)
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok) {
        notify.error(data.error || 'No se pudo crear la empresa.');
        return null;
      }
      setCompanies(prev => [...prev, data]);
      notify.success('Empresa creada.');
      return data as Company;
    })
    .catch(err => {
      console.error("Error adding company to MySQL:", err);
      notify.error('Error de conexión al crear la empresa.');
      return null;
    });

  const handleLogout = () => {
    fetch('/api/logout', { method: 'POST' }).catch(() => {});
    limpiarDatosLocalesSensibles();
    setCurrentUser(null);
    setBanderasSesion(SIN_BANDERAS);
  };

  // Search & Filtering Queries
  const [patientSearch, setPatientSearch] = useState('');
  const [consultationSearch, setConsultationSearch] = useState('');
  // Filtro de expedientes por especialidad; null = aún no elegido (parte de la especialidad del usuario, o "Todas")
  const [filtroEspecialidad, setFiltroEspecialidad] = useState<string | null>(null);
  const [casosClienteFiltro, setCasosClienteFiltro] = useState<number | null>(null);
  // Caso que se está facturando desde su ficha (abre la facturación directa con cliente y caso)
  const [facturandoCaso, setFacturandoCaso] = useState<CasoLegal | null>(null);
  // Cita pedida desde un caso: la agenda abre el formulario con el cliente y el caso elegidos
  const [citaDesdeCaso, setCitaDesdeCaso] = useState<{ idPaciente: number; idCaso: number | null } | null>(null);
  // Sección de Configuración a la que llevó «Primeros pasos»
  const [seccionConfigInicial, setSeccionConfigInicial] = useState<SeccionId | null>(null);
  // Caso a abrir desde el dashboard (plazos y audiencias)
  const [casoAbrirId, setCasoAbrirId] = useState<number | null>(null);
  // El formulario de Empresa en Configuración tiene cambios sin guardar
  const [configConCambios, setConfigConCambios] = useState(false);

  // Modals and form state
  const [isAddingPatient, setIsAddingPatient] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  
  const [activeConsultationPatient, setActiveConsultationPatient] = useState<Patient | null>(null);
  const [editingConsultation, setEditingConsultation] = useState<Consultation | null>(null);
  // Cita de la agenda desde la que se inició la consulta en curso (para enlazarla al guardar)
  const [citaEnConsulta, setCitaEnConsulta] = useState<number | null>(null);
  const [selectedReportConsultation, setSelectedReportConsultation] = useState<Consultation | null>(null);

  // Filter patients by active company
  const filteredPatientsByCompany = patients.filter(p => p.idCompania === selectedCompanyId);
  const searchedPatients = filteredPatientsByCompany.filter(p =>
    p.nombreCompleto.toLowerCase().includes(patientSearch.toLowerCase()) ||
    p.identificacion.includes(patientSearch)
  );

  // Filter consultations by active company
  const filteredConsultationsByCompany = consultations.filter(c => c.idCompania === selectedCompanyId);
  const consultasBuscadas = filteredConsultationsByCompany.filter(c => {
    const pat = patients.find(p => p.id === c.idPaciente);
    const patientName = pat ? pat.nombreCompleto.toLowerCase() : '';
    return patientName.includes(consultationSearch.toLowerCase()) || c.motivo.toLowerCase().includes(consultationSearch.toLowerCase());
  });

  // Especialidades: el filtro del expediente solo existe si la clínica tiene varias ('' = todas)
  const especialidadesClinica: string[] = activeCompany?.especialidades ?? [];
  const variasEspecialidades = hayVariasEspecialidades(especialidadesClinica);
  const filtroEspecialidadEfectivo = (() => {
    if (!variasEspecialidades) return '';
    const v = filtroEspecialidad ?? currentUser?.especialidad ?? '';
    return especialidadesClinica.includes(v) ? v : '';
  })();
  const searchedConsultations = filtroEspecialidadEfectivo
    ? consultasBuscadas.filter(c => c.tipo === filtroEspecialidadEfectivo)
    : consultasBuscadas;

  // Última consulta de cada paciente por especialidad (tipo)
  const ultimaConsultaPorPacienteYEspecialidad = new Map<number, Map<string, Consultation>>();
  filteredConsultationsByCompany.forEach(c => {
    let porEsp = ultimaConsultaPorPacienteYEspecialidad.get(c.idPaciente);
    if (!porEsp) { porEsp = new Map(); ultimaConsultaPorPacienteYEspecialidad.set(c.idPaciente, porEsp); }
    const previa = porEsp.get(c.tipo);
    if (!previa || c.fecha > previa.fecha) porEsp.set(c.tipo, c);
  });
  // --- Handlers ---
  // Resuelve { ok: true } si el servidor lo guardó. Si lo rechaza (cédula inválida, duplicado, nombre vacío) o no
  // hay conexión, devuelve el mensaje para mostrarlo dentro del formulario, NO inserta nada en memoria y el
  // formulario queda abierto con lo digitado.
  const handleSavePatient = async (savedPatient: Patient): Promise<{ ok: boolean; error?: string; status?: number }> => {
    const singular = terminoPersona(activeCompany?.perfilCompania).singular;
    try {
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savedPatient)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data.error || `No se pudo guardar el ${singular.toLowerCase()}.` };
      }
      setPatients(prev => {
        const exists = prev.some(p => p.id === data.id);
        return exists ? prev.map(p => p.id === data.id ? data : p) : [...prev, data];
      });
      setIsAddingPatient(false);
      setEditingPatient(null);
      if (activeCompany?.perfilCompania === 'Legal') notify.success(`${singular} guardado.`);
      else notify.success(`Expediente de ${data.nombreCompleto || savedPatient.nombreCompleto} guardado.`);
      return { ok: true };
    } catch (err) {
      console.error("Error saving patient to MySQL:", err);
      return { ok: false, error: 'No se pudo conectar con el servidor. Intente de nuevo.' };
    }
  };

  // Alta rápida de cliente desde Facturación directa. Usa el mismo POST /api/patients que la ficha,
  // pero propaga el error (handleSavePatient lo traga) para no facturar a un cliente inexistente.
  // La fecha de nacimiento y la edad se envían null (no se inventan: la edad alimenta cálculos clínicos);
  // se completan desde la ficha. La ubicación usa el mismo valor por defecto del alta pública y no se envía a Hacienda.
  const handleCrearCliente = async (datos: {
    nombreCompleto: string;
    tipoIdentificacion: Patient['tipoIdentificacion'];
    identificacion: string;
    correoElectronico: string;
    codigoActividad?: string | null;
  }): Promise<Patient> => {
    const nuevo: Omit<Patient, 'id'> = {
      idCompania: selectedCompanyId,
      nombreCompleto: datos.nombreCompleto,
      fechaNacimiento: null,
      edad: null,
      ocupacion: '',
      correoElectronico: datos.correoElectronico,
      situacionVivienda: 'ACOMPAÑADO',
      tipoIdentificacion: datos.tipoIdentificacion,
      identificacion: datos.identificacion,
      telefono: '',
      provinciaId: 1,
      cantonId: 101,
      distritoId: 10101,
      otrasSenas: '',
      codigoActividad: datos.codigoActividad || null,
      diabetes: false,
      hipertension: false,
      gastritis: false,
      estrenimiento: false,
      alergiasAlimentarias: '',
      fracturas: '',
      esguinces: '',
      cirugiasOrtopedicas: '',
      actividadFisica: ''
    };
    const res = await fetch('/api/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nuevo)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo crear el cliente.');
    const creado = data as Patient;
    setPatients(prev => [...prev, creado]);
    return creado;
  };

  const handleDeletePatient = async (id: number) => {
    const paciente = patients.find(p => p.id === id);
    const legal = activeCompany?.perfilCompania === 'Legal';
    const ok = await confirmar({
      title: legal ? '¿Eliminar este cliente?' : '¿Eliminar este expediente?',
      message: legal
        ? `${paciente ? `Se eliminará a ${paciente.nombreCompleto} de su lista de clientes.` : 'Se eliminará este cliente.'}`
        : `${paciente ? `Se eliminará el expediente de ${paciente.nombreCompleto}. ` : ''}Sus consultas históricas se conservan.`,
      confirmText: legal ? 'Eliminar cliente' : 'Eliminar expediente',
      tone: 'danger'
    });
    if (!ok) return;
    fetch(`/api/patients/${id}`, { method: 'DELETE' })
      .then(res => res.json().then(data => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || 'No se pudo eliminar el paciente.');
        setPatients(prev => prev.filter(p => p.id !== id));
        notify.success(legal ? 'Cliente eliminado.' : 'Expediente eliminado.');
      })
      .catch(err => notify.error(err.message || 'No se pudo eliminar el paciente.'));
  };

  // Devuelve true si el servidor guardó la consulta. Si no, el formulario queda abierto con lo digitado
  // (nunca se simula un guardado) y el formulario habilita de nuevo el botón al recibir false.
  const handleSaveConsultation = async (newConsultation: Consultation): Promise<boolean> => {
    let data: Consultation & { error?: string };
    try {
      const res = await fetch('/api/consultations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConsultation)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.error(body.error || 'No se pudo guardar la consulta. Revise los datos e intente de nuevo.');
        return false;
      }
      data = body;
    } catch (err) {
      console.error("Error saving consultation to MySQL:", err);
      notify.error('No se pudo guardar la consulta: revise su conexión e intente de nuevo.');
      return false;
    }

    const esNueva = !editingConsultation;
    setConsultations(prev => {
      const exists = prev.some(c => c.id === data.id);
      return exists ? prev.map(c => c.id === data.id ? data : c) : [data, ...prev];
    });
    setSelectedReportConsultation(data);
    setActiveConsultationPatient(null);
    setEditingConsultation(null);

    // Vincula la cita desde la que se inició la consulta (solo consultas nuevas)
    const idCita = citaEnConsulta;
    setCitaEnConsulta(null);
    if (esNueva && idCita != null) {
      const cita = citas.find(c => c.id === idCita);
      try {
        if (!cita) throw new Error('Cita no encontrada');
        await handleSaveCita({ ...cita, idConsulta: data.id, estadoCita: 'COMPLETADA' });
      } catch (err) {
        console.error("Error marking cita as attended:", err);
        notify.warning('La consulta se guardó, pero no se pudo marcar la cita como atendida. Márquela manualmente desde la agenda.');
      }
    }
    return true;
  };

  const handleConsultationUpdated = (consulta: Consultation) => {
    setConsultations(prev => prev.map(c => c.id === consulta.id ? consulta : c));
    setSelectedReportConsultation(consulta);
  };

  const handleDeleteConsultation = async (id: number) => {
    const ok = await confirmar({
      title: '¿Eliminar este registro de consulta?',
      message: 'Esta acción no se puede deshacer.',
      confirmText: 'Eliminar consulta',
      tone: 'danger'
    });
    if (!ok) return;
    fetch(`/api/consultations/${id}`, { method: 'DELETE' })
      .then(res => res.json().then(data => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || 'No se pudo eliminar la consulta.');
        setConsultations(prev => prev.filter(c => c.id !== id));
        notify.success('Consulta eliminada.');
      })
      .catch(err => notify.error(err.message || 'No se pudo eliminar la consulta.'));
  };

  // --- Agenda / Citas / SMTP / SOAP Integration Handlers ---
  // Devuelve la cita guardada (con el id real del servidor) y, si el servidor la envía, una
  // `advertencia`. Rechaza con el mensaje de error del servidor para que la agenda lo muestre.
  const handleSaveCita = async (savedCita: Cita): Promise<Cita & { advertencia?: string }> => {
    let res: Response;
    try {
      res = await fetch('/api/citas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savedCita)
      });
    } catch (err) {
      console.error("Error saving cita to MySQL:", err);
      throw new Error('No se pudo conectar con el servidor para guardar la cita.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo guardar la cita.');
    const { advertencia, ...cita } = data as Cita & { advertencia?: string };
    setCitas(prev => {
      // Una cita nueva se envía con id 0: el servidor devuelve el real.
      const sinProvisional = cita.id !== savedCita.id ? prev.filter(c => c.id !== savedCita.id) : prev;
      const exists = sinProvisional.some(c => c.id === cita.id);
      return exists ? sinProvisional.map(c => c.id === cita.id ? cita : c) : [...sinProvisional, cita];
    });
    return advertencia ? { ...cita, advertencia } : cita;
  };

  // Cancela una cita con motivo obligatorio (el servidor registra quién y por qué en el historial).
  const handleCancelarCita = async (cita: Cita, motivo: string): Promise<Cita> => {
    let res: Response;
    try {
      res = await fetch(`/api/citas/${cita.id}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo })
      });
    } catch (err) {
      console.error('Error cancelando la cita:', err);
      throw new Error('No se pudo conectar con el servidor para cancelar la cita.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo cancelar la cita.');
    const cancelada = data as Cita;
    setCitas(prev => prev.map(c => c.id === cancelada.id ? cancelada : c));
    return cancelada;
  };

  // Reprograma una cita cancelada o no asistida: el servidor deja la original como está y crea una cita nueva enlazada.
  const handleReprogramarCita = async (cita: Cita, fechaHora: string, idUsuarioNutricionista: number): Promise<Cita & { advertencia?: string }> => {
    let res: Response;
    try {
      res = await fetch(`/api/citas/${cita.id}/reprogramar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fechaHora, idUsuarioNutricionista })
      });
    } catch (err) {
      console.error('Error reprogramando la cita:', err);
      throw new Error('No se pudo conectar con el servidor para reprogramar la cita.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo reprogramar la cita.');
    const { advertencia, ...nueva } = data as Cita & { advertencia?: string };
    setCitas(prev => prev.some(c => c.id === nueva.id) ? prev.map(c => c.id === nueva.id ? nueva : c) : [...prev, nueva]);
    return advertencia ? { ...nueva, advertencia } : nueva;
  };

  const handleSaveCalendarBlock = (block: CalendarBlock) => {
    fetch('/api/calendar-blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(block)
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok) {
        notify.error(data.error || 'No se pudo guardar el bloqueo.');
        return;
      }
      setCalendarBlocks(prev => {
        const exists = prev.some(b => b.id === data.id);
        return exists ? prev.map(b => b.id === data.id ? data : b) : [...prev, data];
      });
    })
    .catch(err => {
      console.error("Error saving calendar block to MySQL:", err);
      // Un alta (id 0) no tiene id real: no se inserta una fila falsa
      if (!block.id) {
        notify.error('No se pudo conectar con el servidor. Intente de nuevo.');
        return;
      }
      setCalendarBlocks(prev => {
        const exists = prev.some(b => b.id === block.id);
        return exists ? prev.map(b => b.id === block.id ? block : b) : [...prev, block];
      });
    });
  };

  const handleSavePorcentajeDieta = (porcentaje: PorcentajeDieta) => {
    fetch('/api/porcentajes-dieta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(porcentaje)
    })
    .then(res => res.json())
    .then(data => {
      setPorcentajesDieta(prev => {
        const exists = prev.some(p => p.id === data.id);
        return exists ? prev.map(p => p.id === data.id ? data : p) : [...prev, data];
      });
    })
    .catch(err => {
      console.error("Error saving porcentaje dieta to MySQL:", err);
      setPorcentajesDieta(prev => {
        const exists = prev.some(p => p.id === porcentaje.id);
        return exists ? prev.map(p => p.id === porcentaje.id ? porcentaje : p) : [...prev, porcentaje];
      });
    });
  };

  const handleSavePlantillaDieta = (plantilla: PlantillaDieta) => {
    fetch('/api/plantillas-dieta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(plantilla)
    })
    .then(res => res.json())
    .then(data => {
      setPlantillasDieta(prev => {
        const exists = prev.some(p => p.id === data.id);
        return exists ? prev.map(p => p.id === data.id ? data : p) : [...prev, data];
      });
    })
    .catch(err => {
      console.error("Error saving plantilla dieta to MySQL:", err);
      setPlantillasDieta(prev => {
        const exists = prev.some(p => p.id === plantilla.id);
        return exists ? prev.map(p => p.id === plantilla.id ? plantilla : p) : [...prev, plantilla];
      });
    });
  };

  // Devuelve true si se guardó. Un rechazo del servidor (p. ej. CABYS inexistente o unidad inválida)
  // se muestra tal cual y NO toca la lista; solo una falla de red cae al guardado local optimista.
  const handleSaveServicio = async (servicio: Servicio): Promise<boolean> => {
    try {
      const res = await fetch('/api/servicios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(servicio)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.error(data.error || 'No se pudo guardar el servicio.');
        return false;
      }
      // `aviso` (p. ej. CABYS sin verificar) acompaña al servicio pero no forma parte de él.
      const { aviso, ...guardado } = data;
      if (aviso) notify.warning(aviso);
      setServicios(prev => {
        const exists = prev.some(s => s.id === guardado.id);
        return exists ? prev.map(s => s.id === guardado.id ? guardado : s) : [...prev, guardado];
      });
      return true;
    } catch (err) {
      console.error("Error saving servicio to MySQL:", err);
      // Un alta (id 0) no tiene id real: no se inserta una fila falsa
      if (!servicio.id) {
        notify.error('No se pudo conectar con el servidor. Intente de nuevo.');
        return false;
      }
      setServicios(prev => {
        const exists = prev.some(s => s.id === servicio.id);
        return exists ? prev.map(s => s.id === servicio.id ? servicio : s) : [...prev, servicio];
      });
      return true;
    }
  };

  const handleAjustarStock = async (idServicio: number, nuevoStock: number, notas: string): Promise<void> => {
    const res = await fetch(`/api/servicios/${idServicio}/ajustar-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nuevoStock, notas })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo ajustar la existencia.');
    setServicios(prev => prev.map(s => s.id === idServicio ? { ...s, stock: data.stock } : s));
  };

  // A diferencia de otros handlers, no hay fallback local optimista: una factura
  // fallida debe mostrarse como error real, no simularse como si se hubiera creado.
  const handleCrearFactura = async (payload: {
    idCompania: number;
    idCita: number | null;
    idConsulta: number | null;
    idPaciente: number;
    condicionVenta: string;
    medioPago: string;
    montoRecibido: number | null;
    plazoCreditoDias: number | null;
    modoPrueba: boolean;
    lineas: Array<{ idServicio: number; cantidad: number }>;
    idCaso?: number | null;
  }): Promise<Factura> => {
    const res = await fetch('/api/facturas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo generar la factura.');
    setFacturas(prev => [...prev, data]);
    // Una venta a crédito crea su cuenta por cobrar y un artículo vendido rebaja existencias
    recargarFacturacion().catch(() => {});
    return data;
  };

  // Anular y las Notas mueven a la vez facturas, existencias y CxC, y el servidor decide cuáles
  // (p. ej. una Nota que Hacienda no recibió no aplica nada). En vez de imitar esas reglas aquí, se
  // recarga lo que pudo cambiar — también cuando la operación falla, porque la Nota fallida igual
  // queda registrada.
  const recargarFacturacion = async () => {
    const [resFacturas, resCxc, resServicios, resSaldos] = await Promise.all([fetch('/api/facturas'), fetch('/api/cxc'), fetch('/api/servicios'), fetch('/api/saldos-favor')]);
    if (resFacturas.ok) setFacturas(await resFacturas.json());
    if (resCxc.ok) setCxc(await resCxc.json());
    if (resSaldos.ok) setSaldosFavor(await resSaldos.json());
    if (resServicios.ok) {
      const data = await resServicios.json();
      if (data && data.length > 0) setServicios(data);
    }
    // El resumen financiero del caso (facturado/cobrado/por cobrar) cambia con cualquier operación de facturación.
    if (activeCompany?.perfilCompania === 'Legal') await recargarCasos();
  };

  // Recarga los casos: el resumen financiero (facturado/cobrado/por cobrar) lo calcula el servidor.
  const recargarCasos = async () => {
    try {
      const res = await fetch('/api/casos');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) setCasos(data);
    } catch {
      // Sin conexión: se conserva lo que ya estaba en pantalla.
    }
  };

  // Solo la lista de comprobantes (la pantalla de facturación la refresca mientras haya alguno en cola).
  const recargarFacturas = async () => {
    const res = await fetch('/api/facturas');
    if (res.ok) setFacturas(await res.json());
  };

  // Reintentos (Administrador): con clave nueva un RECHAZADO, o el envío de uno en ERROR.
  const reintentarComprobante = async (idFactura: number, ruta: 'reintentar-clave-nueva' | 'reintentar-envio'): Promise<Factura> => {
    const res = await fetch(`/api/facturas/${idFactura}/${ruta}`, { method: 'POST' });
    const data = await res.json();
    await recargarFacturacion().catch(() => {});
    if (!res.ok) throw new Error(data.error || 'No se pudo reintentar el comprobante.');
    return data;
  };
  const handleReintentarClaveNueva = (idFactura: number) => reintentarComprobante(idFactura, 'reintentar-clave-nueva');
  const handleReintentarEnvio = (idFactura: number) => reintentarComprobante(idFactura, 'reintentar-envio');

  const handleAnularFactura = async (idFactura: number, motivo: string): Promise<{ factura: Factura; notaCredito: Factura | null; aviso?: string }> => {
    const res = await fetch(`/api/facturas/${idFactura}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo })
    });
    const data = await res.json();
    await recargarFacturacion().catch(() => {});
    if (!res.ok) throw new Error(data.error || 'No se pudo anular la factura.');
    return { factura: data.factura, notaCredito: data.notaCredito, aviso: data.aviso };
  };

  const handleEmitirNotaCredito = async (idFactura: number, payload: { motivo: string; lineas: Array<{ idServicio: number; cantidad: number }> }): Promise<Factura> => {
    const res = await fetch(`/api/facturas/${idFactura}/nota-credito`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    await recargarFacturacion().catch(() => {});
    if (!res.ok) throw new Error(data.error || 'No se pudo emitir la Nota de Crédito.');
    return data;
  };

  const handleEmitirNotaDebito = async (idFactura: number, payload: { motivo: string; lineas: Array<{ idServicio: number; cantidad: number }>; medioPago?: string }): Promise<Factura> => {
    const res = await fetch(`/api/facturas/${idFactura}/nota-debito`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    await recargarFacturacion().catch(() => {});
    if (!res.ok) throw new Error(data.error || 'No se pudo emitir la Nota de Débito.');
    return data;
  };

  const handleVerificarEstadoFactura = async (idFactura: number): Promise<Factura> => {
    const res = await fetch(`/api/facturas/${idFactura}/estado`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo verificar el estado con Hacienda.');
    let facturaActualizada: Factura | undefined = data.factura ?? undefined;
    setFacturas(prev => prev.map(f => {
      if (f.id !== idFactura) return f;
      facturaActualizada = data.factura ?? { ...f, estado: data.estado, mensajeError: data.mensajeError ?? null };
      return facturaActualizada as Factura;
    }));
    if (!facturaActualizada) throw new Error('Factura no encontrada en el estado local.');
    // Una Nota que Hacienda recibió aplica sus efectos (inventario, CxC): se recarga lo demás.
    recargarFacturacion().catch(() => {});
    return facturaActualizada;
  };

  const handleReenviarFacturaCorreo = async (idFactura: number): Promise<NotificationLog> => {
    const res = await fetch(`/api/facturas/${idFactura}/reenviar-correo`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo reenviar la factura por correo.');
    handleAddNotificationLog(data);
    return data;
  };

  const handleRegistrarPagoCxc = async (idCuentaCobrar: number, monto: number, medioPago: string, referencia: string, fecha: string): Promise<void> => {
    const res = await fetch(`/api/cxc/${idCuentaCobrar}/pagos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto, medioPago, referencia, fecha })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo registrar el abono.');
    setCxc(prev => prev.map(c => c.id === idCuentaCobrar
      ? { ...c, saldoPendiente: data.saldoPendiente, estado: data.estado, pagos: [...c.pagos, data.pago] }
      : c));
    // El cobrado del caso depende de los abonos.
    if (activeCompany?.perfilCompania === 'Legal') await recargarCasos();
  };

  // Aplicar o devolver un saldo a favor mueve a la vez el saldo, la cuenta por cobrar y sus abonos:
  // se recarga lo que pudo cambiar en vez de imitar las reglas aquí.
  const recargarCxcYSaldos = async () => {
    const [resCxc, resSaldos] = await Promise.all([fetch('/api/cxc'), fetch('/api/saldos-favor')]);
    if (resCxc.ok) setCxc(await resCxc.json());
    if (resSaldos.ok) setSaldosFavor(await resSaldos.json());
    if (activeCompany?.perfilCompania === 'Legal') await recargarCasos();
  };

  const handleAplicarSaldoFavor = async (idSaldo: number, idCuentaCobrar: number, monto: number): Promise<void> => {
    const res = await fetch(`/api/saldos-favor/${idSaldo}/aplicar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idCuentaCobrar, monto })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo aplicar el saldo a favor.');
    await recargarCxcYSaldos();
  };

  const handleDevolverSaldoFavor = async (idSaldo: number, devolucion: { monto: number; medioPago: string; referencia: string; fecha: string }): Promise<void> => {
    const res = await fetch(`/api/saldos-favor/${idSaldo}/devolver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(devolucion)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo registrar la devolución.');
    await recargarCxcYSaldos();
  };

  const handleSaveProveedor = async (proveedor: Partial<Proveedor>): Promise<void> => {
    const res = await fetch('/api/proveedores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(proveedor)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo guardar el proveedor.');
    setProveedores(prev => {
      const exists = prev.some(p => p.id === data.id);
      return exists ? prev.map(p => p.id === data.id ? data : p) : [...prev, data];
    });
  };

  const handleCrearCxp = async (payload: {
    idProveedor: number;
    numeroFacturaProveedor: string;
    esServicio: boolean;
    montoTotal?: number;
    plazoDias: number;
    notas: string;
    ivaAcreditable: number;
    lineas?: Array<{ idServicio: number; cantidad: number; costoUnitario: number }>;
    fechaFactura?: string;
    claveComprobante?: string;
    esBienCapital?: boolean;
    idCategoriaActivo?: number;
    fechaInicioUso?: string;
  }): Promise<string[]> => {
    const { ok, data } = await postConConfirmacionPeriodo('/api/cxp', payload);
    if (!ok) throw new Error(data.error || 'No se pudo registrar la cuenta por pagar.');
    const { avisos, ...cuenta } = data;
    setCxp(prev => [cuenta as CuentaPagar, ...prev]);
    if (!payload.esServicio) await recargarServiciosCxp();
    return Array.isArray(avisos) ? avisos : [];
  };

  // Clasifica una cuenta como bien de capital (o quita la clasificación); devuelve los avisos del servidor.
  const handleClasificarCxp = async (idCuentaPagar: number, clasificacion: { esBienCapital: boolean; idCategoriaActivo?: number | null; fechaInicioUso?: string | null }): Promise<string[]> => {
    const { ok, data } = await postConConfirmacionPeriodo(`/api/cxp/${idCuentaPagar}/clasificacion`, clasificacion);
    if (!ok) throw new Error(data.error || 'No se pudo guardar la clasificación.');
    const { avisos, ...cuenta } = data;
    setCxp(prev => prev.map(c => c.id === idCuentaPagar ? (cuenta as CuentaPagar) : c));
    return Array.isArray(avisos) ? avisos : [];
  };

  // Tras una compra de artículos (o su anulación) cambian las existencias.
  const recargarServiciosCxp = async () => {
    const res = await fetch('/api/servicios');
    if (res.ok) {
      const serviciosData = await res.json();
      if (serviciosData && serviciosData.length > 0) setServicios(serviciosData);
    }
  };

  const handleRegistrarPagoCxp = async (idCuentaPagar: number, pago: { monto: number; medioPago: string; referencia: string; fecha: string }): Promise<void> => {
    const res = await fetch(`/api/cxp/${idCuentaPagar}/pagos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pago)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo registrar el abono.');
    setCxp(prev => prev.map(c => c.id === idCuentaPagar
      ? { ...c, saldoPendiente: data.saldoPendiente, estado: data.estado, pagos: [...c.pagos, data.pago] }
      : c));
  };

  const handleAnularCxp = async (idCuentaPagar: number, motivo: string): Promise<string[]> => {
    const { ok, data } = await postConConfirmacionPeriodo(`/api/cxp/${idCuentaPagar}/anular`, { motivo });
    if (!ok) throw new Error(data.error || 'No se pudo anular la cuenta por pagar.');
    const { avisos, ...cuenta } = data;
    setCxp(prev => prev.map(c => c.id === idCuentaPagar ? (cuenta as CuentaPagar) : c));
    await recargarServiciosCxp();
    return Array.isArray(avisos) ? avisos : [];
  };

  const handleAnularPagoCxp = async (idCuentaPagar: number, idPago: number, motivo: string): Promise<void> => {
    const res = await fetch(`/api/cxp/${idCuentaPagar}/pagos/${idPago}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motivo })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo revertir el abono.');
    setCxp(prev => prev.map(c => c.id === idCuentaPagar
      ? { ...c, saldoPendiente: data.saldoPendiente, estado: data.estado, pagos: c.pagos.map(p => p.id === idPago ? data.pago : p) }
      : c));
  };

  const handleImportarXmlCxp = async (payload: ImportarXmlPayload): Promise<ImportarXmlResultado> => {
    const { alimentaInventario, idFacturaCorreo, ...resto } = payload;
    const { ok, data } = await postConConfirmacionPeriodo('/api/cxp/importar-xml', { ...resto, alimentaInventario, ...(idFacturaCorreo ? { idFacturaCorreo } : {}) });
    if (!ok) throw new Error(data.error || 'No se pudo importar el archivo XML.');
    if (data.proveedor) {
      setProveedores(prev => {
        const exists = prev.some(p => p.id === data.proveedor.id);
        return exists ? prev.map(p => p.id === data.proveedor.id ? data.proveedor : p) : [...prev, data.proveedor];
      });
    }
    if (data.tipo === 'NOTA_CREDITO') {
      // La nota rebaja una cuenta ya registrada: se reemplaza por la versión actualizada.
      setCxp(prev => prev.map(c => c.id === data.cxp.id ? data.cxp : c));
    } else {
      setCxp(prev => [data.cxp, ...prev]);
      if (alimentaInventario) await recargarServiciosCxp();
    }
    return data;
  };

  const handleCargarServiciosDefecto = async (idCompania: number): Promise<Servicio[]> => {
    const res = await fetch(`/api/companies/${idCompania}/servicios-defecto`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los servicios por defecto.');
    setServicios(prev => [...prev, ...data.agregados]);
    return data.agregados;
  };

  const handleDeleteCalendarBlock = (id: number) => {
    fetch(`/api/calendar-blocks/${id}`, { method: 'DELETE' })
      .then(() => {
        setCalendarBlocks(prev => prev.filter(b => b.id !== id));
      })
      .catch(err => {
        console.error("Error deleting calendar block from MySQL:", err);
        setCalendarBlocks(prev => prev.filter(b => b.id !== id));
      });
  };

  const handleDeletePorcentajeDieta = (id: number) => {
    fetch(`/api/porcentajes-dieta/${id}`, { method: 'DELETE' })
      .then(() => {
        setPorcentajesDieta(prev => prev.filter(p => p.id !== id));
      })
      .catch(err => {
        console.error("Error deleting porcentaje dieta from MySQL:", err);
        setPorcentajesDieta(prev => prev.filter(p => p.id !== id));
      });
  };

  const handleDeletePlantillaDieta = (id: number) => {
    fetch(`/api/plantillas-dieta/${id}`, { method: 'DELETE' })
      .then(() => {
        setPlantillasDieta(prev => prev.filter(p => p.id !== id));
      })
      .catch(err => {
        console.error("Error deleting plantilla dieta from MySQL:", err);
        setPlantillasDieta(prev => prev.filter(p => p.id !== id));
      });
  };

  const handleUpdateSmtpConfig = (updatedSmtp: SmtpConfigInput) => {
    fetch('/api/smtp-configs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedSmtp)
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok) {
        notify.error(data.error || 'No se pudo guardar la configuración de correo.');
        return;
      }
      setSmtpConfigs(prev => {
        const exists = prev.some(s => s.idCompania === data.idCompania);
        return exists ? prev.map(s => s.idCompania === data.idCompania ? data : s) : [...prev, data];
      });
    })
    .catch(err => {
      // Sin respuesta del servidor no se inventa una fila local (no tendría un id real)
      console.error("Error saving SMTP config to MySQL:", err);
      notify.error('No se pudo conectar con el servidor. Intente de nuevo.');
    });
  };

  // Relee la sesión para actualizar los módulos y el rol del usuario actual (tras cambiarle el rol o
  // ajustar los módulos de un rol). Si falla se deja lo que había: el servidor sigue siendo la barrera.
  const refrescarSesion = () => {
    fetch('/api/me')
      .then(res => { if (!res.ok) throw new Error('No autenticado'); return res.json(); })
      .then(data => {
        setBanderasSesion({ esSaasAdmin: !!data.esSaasAdmin, esCompaniaPlataforma: !!data.esCompaniaPlataforma, modulos: Array.isArray(data.modulos) ? data.modulos : null });
        if (data.user) setCurrentUser(prev => prev && prev.id === data.user.id ? { ...prev, ...data.user } : prev);
      })
      .catch(() => console.log('No se pudo refrescar la sesión'));
  };

  // Devuelve true si se guardó. `mensajeExito` permite al llamador personalizar el aviso.
  const handleSaveUser = (user: User, opciones?: { mensajeExito?: string }): Promise<boolean> => {
    // Siempre se reenvía el rol de empresa (idRol): si el objeto no lo trae (p. ej. el perfil propio), se toma
    // del colaborador ya cargado, para que ninguna otra edición cambie el rol sin querer.
    const idRol = user.idRol !== undefined
      ? user.idRol
      : (users.find(u => u.id === user.id)?.idRol ?? (currentUser && user.id === currentUser.id ? currentUser.idRol : undefined));
    const cuerpo = idRol !== undefined ? { ...user, idRol } : user;
    return fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    })
    .then(async res => {
      const data = await res.json();
      if (!res.ok) {
        notify.error(data.error || 'No se pudo guardar el colaborador.');
        return false;
      }
      setUsers(prev => {
        const exists = prev.some(u => u.id === data.id);
        return exists ? prev.map(u => u.id === data.id ? data : u) : [...prev, data];
      });
      // Si se editó a quien tiene la sesión abierta, la app refleja de inmediato su nombre nuevo.
      setCurrentUser(prev => prev && prev.id === data.id ? { ...prev, ...data } : prev);
      // Si cambió el rol de quien tiene la sesión, sus módulos también cambian.
      if (currentUser && data.id === currentUser.id) refrescarSesion();
      notify.success(opciones?.mensajeExito || 'Datos del colaborador guardados.');
      return true;
    })
    .catch(err => {
      console.error("Error saving user to MySQL:", err);
      notify.error('Error de conexión al guardar el colaborador.');
      return false;
    });
  };

  const handleUpdateEstadoSaas = (companyId: number, estadoSaas: Company['estadoSaas']) => {
    fetch(`/api/companies/${companyId}/estado-saas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estadoSaas })
    })
    .then(res => res.json())
    .then(data => {
      setCompanies(prev => prev.map(c => c.id === companyId ? { ...c, estadoSaas: data.estadoSaas } : c));
    })
    .catch(err => console.error("Error updating company estadoSaas:", err));
  };

  const handleUpdateMaxUsuarios = (companyId: number, maxUsuarios: number) => {
    const target = companies.find(c => c.id === companyId);
    if (!target) return;
    const updated = { ...target, maxUsuarios };
    fetch('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated)
    })
    .then(res => res.json())
    .then(data => {
      setCompanies(prev => prev.map(c => c.id === companyId ? data : c));
    })
    .catch(err => {
      console.error("Error updating maxUsuarios:", err);
      setCompanies(prev => prev.map(c => c.id === companyId ? updated : c));
    });
  };

  const handleLoadPayments = (companyId: number) => {
    fetch(`/api/companies/${companyId}/pagos`)
      .then(res => res.json())
      .then(data => setCompanyPayments(data))
      .catch(err => console.error("Error loading company payments:", err));
  };

  const handleAddPayment = (payment: Omit<CompanyPayment, 'id'> & { montoMensual?: number | null; proximoVencimiento?: string | null }) => {
    fetch(`/api/companies/${payment.idCompania}/pagos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payment)
    })
    .then(res => res.json())
    .then(data => {
      setCompanyPayments(prev => [data, ...prev]);
      if (payment.montoMensual != null || payment.proximoVencimiento != null) {
        setCompanies(prev => prev.map(c => c.id === payment.idCompania
          ? { ...c, ...(payment.montoMensual != null ? { montoMensual: payment.montoMensual } : {}), ...(payment.proximoVencimiento != null ? { proximoVencimiento: payment.proximoVencimiento } : {}) }
          : c));
      }
    })
    .catch(err => console.error("Error adding company payment:", err));
  };

  const handleAddNotificationLog = (log: NotificationLog) => {
    setLogs(prev => [log, ...prev]);
  };

  const handleStartSoapFromCalendar = (idPaciente: number, idCita?: number) => {
    const matched = patients.find(p => p.id === idPaciente);
    if (matched) {
      setEditingConsultation(null);
      setCitaEnConsulta(idCita ?? null);
      setActiveConsultationPatient(matched);
      setActiveTab('consultations');
    } else {
      notify.error('Paciente no encontrado en el sistema.');
    }
  };

  // --- Dashboard Data Generators ---
  const getWeightHistoryData = () => {
    // Generate simple chart showing previous weights for nutricion patients
    const nutConsultations = filteredConsultationsByCompany
      .filter(c => c.tipo === 'Nutrición' && c.antropometria && c.antropometria.peso)
      .sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());

    return nutConsultations.map(c => ({
      fecha: c.fecha,
      peso: c.antropometria?.peso,
      grasa: c.antropometria?.grasaCorporal
    }));
  };

  const getEvaDistribution = () => {
    // Count EVA occurrences for pain charts
    const count: { [key: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 };
    filteredConsultationsByCompany.forEach(c => {
      if (c.tipo === 'Fisioterapia' && c.fisioterapia) {
        const score = c.fisioterapia.evaDolor;
        if (score != null && score >= 1 && score <= 10) {
          count[score] = (count[score] || 0) + 1;
        }
      }
    });
    return Object.keys(count).map(score => ({
      escala: `EVA ${score}`,
      cantidad: count[parseInt(score)],
      score: parseInt(score)
    }));
  };

  if (!currentUser) {
    // Espera a que se resuelva GET /api/me antes de mostrar el login, para no parpadear la
    // pantalla de login un instante y luego saltar al dashboard si ya había una sesión válida.
    if (!authChecked) {
      return (
        <div className="min-h-screen bg-bg flex flex-col items-center justify-center gap-6 px-6" role="status">
          <img src="/logo-tuanis-192.webp" alt="" width={72} height={72} className="w-18 h-18 drop-shadow-sm" />
          <div className="text-center">
            <p className="text-heading font-semibold tracking-tight text-fg">TuanisBooking</p>
            <div className="mt-1.5 flex items-center justify-center gap-2 text-sm font-medium text-fg-muted">
              <Loader2 className="w-4 h-4 animate-spin text-brand" aria-hidden="true" />
              Cargando TuanisBooking…
            </div>
          </div>
          <div className="w-full max-w-xs space-y-2.5" aria-hidden="true">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </div>
      );
    }
    return (
      <LoginView
        onLoginSuccess={handleLoginSuccess}
        onRegisterCompany={handleRegisterCompany}
      />
    );
  }

  // Contraseña temporal: nada de la app se muestra (ni se carga) hasta que cree una propia.
  if (currentUser.debeCambiarContrasena) {
    return (
      <CambioContrasenaObligatorio
        onListo={() => setCurrentUser({ ...currentUser, debeCambiarContrasena: false })}
        onCerrarSesion={handleLogout}
      />
    );
  }

  // --- Datos derivados para la vista ---
  const hoy = hoyLocal();
  const citasDeLaCompania = citas.filter(c => c.idCompania === selectedCompanyId);
  const citaDeReporte = selectedReportConsultation
    ? citasDeLaCompania.find(c => c.idConsulta === selectedReportConsultation.id)
    : undefined;
  const citasProgramadas = citasDeLaCompania.filter(c => c.estadoCita === 'PROGRAMADA').length;
  const citasHoy = citasDeLaCompania.filter(c => c.fechaHora.startsWith(hoy) && c.estadoCita !== 'CANCELADA').length;
  // Perfil Legal: los "pacientes" son clientes y en lugar de consultas clínicas hay casos.
  const esLegal = activeCompany.perfilCompania === 'Legal';
  const persona = terminoPersona(activeCompany.perfilCompania);
  const casosDeLaCompania = casos.filter(c => c.idCompania === selectedCompanyId);
  const docsPendientes = casosDeLaCompania.filter(c => c.estado === 'ABIERTO').flatMap(c => c.documentos.filter(d => d.estado === 'PENDIENTE'));
  const docsVencidos = docsPendientes.filter(d => d.fechaLimite && d.fechaLimite < hoy).length;
  // Plazos y audiencias de casos abiertos sin cumplir: vencidos y de los próximos 14 días
  const limitePlazos = sumarDiasFecha(hoy, 14);
  const plazosProximos = casosDeLaCompania
    .filter(c => c.estado === 'ABIERTO')
    .flatMap(c => (c.actuaciones ?? [])
      .filter(a => (a.tipo === 'PLAZO' || a.tipo === 'AUDIENCIA') && !a.cumplida && a.fecha <= limitePlazos)
      .map(a => ({ caso: c, actuacion: a })))
    .sort((x, y) => (x.actuacion.fecha + (x.actuacion.hora ?? '')).localeCompare(y.actuacion.fecha + (y.actuacion.hora ?? '')));
  const horaActual = new Date().getHours();
  const saludo = horaActual < 12 ? 'Buenos días' : horaActual < 19 ? 'Buenas tardes' : 'Buenas noches';
  // "Dr. Keneth Rojas" → "Dr. Keneth" (con título se conserva el nombre de pila)
  const partesNombre = currentUser.nombre.trim().split(/\s+/);
  const nombreSaludo = /^(dr|dra|lic|licda|msc|ing|mag)\.?$/i.test(partesNombre[0]) ? partesNombre.slice(0, 2).join(' ') : partesNombre[0];
  const muestraNutricion = activeCompany.perfilCompania === 'Nutrición' || activeCompany.perfilCompania === 'Ambas';
  const muestraFisioterapia = activeCompany.perfilCompania === 'Fisioterapia' || activeCompany.perfilCompania === 'Ambas';

  // Consulta más reciente de cada paciente (por fecha, no por el orden en que llegó del servidor)
  const ultimaConsultaPorPaciente = new Map<number, Consultation>();
  filteredConsultationsByCompany.forEach(c => {
    const previa = ultimaConsultaPorPaciente.get(c.idPaciente);
    if (!previa || c.fecha > previa.fecha) ultimaConsultaPorPaciente.set(c.idPaciente, c);
  });
  const pacientesRecientes = [...filteredPatientsByCompany]
    .sort((a, b) => (ultimaConsultaPorPaciente.get(b.id)?.fecha ?? '').localeCompare(ultimaConsultaPorPaciente.get(a.id)?.fecha ?? ''))
    .slice(0, 5);
  const consultasOrdenadas = [...searchedConsultations].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const weightHistoryData = getWeightHistoryData();
  const evaDistribution = getEvaDistribution();
  const hayConsultasFisio = filteredConsultationsByCompany.some(c => c.tipo === 'Fisioterapia');

  const navGroupsTodos: { label: string; items: NavItem[] }[] = [
    // El SaaS admin ve primero la administración de la plataforma.
    ...(esSaasAdmin ? [{
      label: 'Plataforma SaaS',
      items: [{ id: 'saas-admin' as TabId, label: 'Administración SaaS', icon: Lock, iconClass: 'text-amber-600' }]
    }] : []),
    {
      label: esLegal ? 'Despacho' : 'Clínica',
      items: [
        { id: 'dashboard', label: esLegal ? 'Resumen' : 'Resumen Clínico', icon: Activity },
        { id: 'patients', label: esLegal ? 'Clientes' : 'Pacientes / Expedientes', icon: Users, badge: filteredPatientsByCompany.length },
        ...(esLegal ? [{ id: 'casos' as TabId, label: 'Casos y Documentos', icon: FolderOpen, badge: docsPendientes.length, badgeClass: 'bg-amber-100 text-amber-800' }] : []),
        { id: 'agenda', label: 'Agenda y Calendario', icon: Calendar, iconClass: 'text-emerald-600', badge: citasProgramadas, badgeClass: 'bg-emerald-100 text-emerald-800' },
        // Las consultas clínicas no aplican a un despacho
        ...(esLegal ? [] : [{ id: 'consultations' as TabId, label: 'Historial de Citas', icon: ClipboardList, badge: filteredConsultationsByCompany.length }])
      ]
    },
    {
      label: 'Finanzas',
      items: [
        { id: 'facturacion', label: 'Facturación', icon: Receipt, badge: facturas.filter(f => f.idCompania === selectedCompanyId).length },
        {
          id: 'grupo-cxp',
          label: 'Cuentas por Pagar',
          icon: Landmark,
          children: [
            { id: 'cxp', label: 'Por pagar', titulo: 'Cuentas por pagar', icon: Landmark, badge: cxp.filter(c => c.idCompania === selectedCompanyId && c.estado === 'PENDIENTE').length },
            { id: 'cxp-recibidas', label: 'Recibidas', titulo: 'Facturas recibidas', icon: Inbox, badge: facturasCorreoPendientes, badgeClass: 'bg-amber-100 text-amber-800' },
            { id: 'proveedores', label: 'Proveedores', titulo: 'Proveedores', icon: Truck }
          ]
        },
        { id: 'reportes-fiscales', label: 'Reportes Fiscales', icon: FileSpreadsheet },
        { id: 'consultas-hacienda', label: 'Consultas Hacienda', icon: FileSearch },
        // Reportería cuenta pacientes y sesiones clínicas
        ...(esLegal ? [] : [{ id: 'reporteria' as TabId, label: 'Reportería', icon: BarChart3 }])
      ]
    },
    {
      label: 'Configuración',
      items: [
        { id: 'branding', label: esLegal ? 'Personalizar Despacho' : 'Personalizar Clínica', icon: Building2 },
        { id: 'mi-perfil', label: 'Mi Perfil', icon: UserCircle },
        { id: 'reservas-online', label: 'Reservas en Línea', icon: Share2 },
        { id: 'manual', label: 'Manual de Usuario', icon: BookOpen }
      ]
    }
  ];

  // El Contador solo ve Finanzas (Facturación, CxP, Reportes Fiscales) más Mi Perfil y Manual.
  const permitidoAlContador = (item: NavItem): NavItem | null => {
    if (!item.children) return TABS_CONTADOR.includes(item.id as TabId) ? item : null;
    const hijos = item.children.filter(h => TABS_CONTADOR.includes(h.id as TabId));
    return hijos.length > 0 ? { ...item, children: hijos } : null;
  };
  // Los módulos del rol de la empresa filtran por encima (Mi Perfil, Manual y SaaS nunca se filtran).
  const permitidoPorModulos = (item: NavItem): NavItem | null => {
    if (!item.children) return tabPermitidaPorModulos(item.id, modulos) ? item : null;
    const hijos = item.children.filter(h => tabPermitidaPorModulos(h.id, modulos));
    return hijos.length > 0 ? { ...item, children: hijos } : null;
  };
  const navGroups = (esContador || modulos !== null)
    ? navGroupsTodos
        .map(g => ({
          ...g,
          items: g.items
            .map(i => (esContador ? permitidoAlContador(i) : i))
            .map(i => (i && modulos !== null ? permitidoPorModulos(i) : i))
            .filter((i): i is NavItem => i !== null)
        }))
        .filter(g => g.items.length > 0)
    : navGroupsTodos;

  // Hojas del menú (los padres desplegables solo agrupan): para el título de la sección.
  const itemsNavPlanos = navGroups.flatMap(g => g.items.flatMap(i => i.children ?? [i]));

  const badgeLabel = (id: NavItem['id']) =>
    id === 'agenda' ? 'citas sin confirmar' : id === 'cxp' ? 'cuentas pendientes' : id === 'cxp-recibidas' ? 'facturas por revisar' : id === 'grupo-cxp' ? 'pendientes' : id === 'facturacion' ? 'comprobantes' : id === 'casos' ? 'documentos pendientes' : 'registros';

  const alternarGrupoNav = (id: string) =>
    setGruposNavAbiertos(prev => (prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]));

  const hayFormularioAbierto = !!activeConsultationPatient || isAddingPatient || !!editingPatient;

  // Navegar desde el menú también cierra el reporte o el formulario abierto; si hay un
  // formulario a medio llenar se pide confirmación para no perder lo digitado.
  const navigateTo = async (tab: TabId, seccionConfig?: SeccionId) => {
    setIsMobileMenuOpen(false);
    if (hayFormularioAbierto || (activeTab === 'branding' && configConCambios && tab !== 'branding')) {
      const ok = await confirmar({
        title: '¿Salir sin guardar?',
        message: 'Tiene un formulario abierto. Si sale ahora, los cambios que no ha guardado se perderán.',
        confirmText: 'Salir sin guardar',
        cancelText: 'Seguir editando',
        tone: 'warning'
      });
      if (!ok) return;
      setActiveConsultationPatient(null);
      setEditingConsultation(null);
      setIsAddingPatient(false);
      setEditingPatient(null);
    }
    setSelectedReportConsultation(null);
    setSeccionConfigInicial(seccionConfig ?? null);
    setActiveTab(tab);
  };

  const vistaSecundariaAbierta = hayFormularioAbierto || !!selectedReportConsultation;

  // Un ítem del menú: hoja (navega) o padre (despliega a sus hijos). `hijo` los sangra un nivel.
  const renderNavItem = (item: NavItem, hijo = false) => {
    const Icon = item.icon;

    if (item.children) {
      const abierto = gruposNavAbiertos.includes(item.id);
      const idLista = `nav-sub-${item.id}`;
      const hijaActiva = item.children.some(h => h.id === activeTab) && !vistaSecundariaAbierta;
      // Plegado, el padre resume la insignia de sus hijos para no ocultar pendientes.
      const sumaBadges = item.children.reduce((s, h) => s + (typeof h.badge === 'number' ? h.badge : 0), 0);
      return (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => alternarGrupoNav(item.id)}
            aria-expanded={abierto}
            aria-controls={idLista}
            className={`relative w-full min-h-10 flex items-center justify-between gap-2 pl-4 pr-3 py-2 rounded-control text-sm font-medium transition-colors duration-150 ${
              hijaActiva && !abierto ? 'bg-brand/10 text-brand-ink font-semibold' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className={`w-4.5 h-4.5 shrink-0 ${hijaActiva ? 'text-brand' : item.iconClass ?? 'text-fg-subtle'}`} aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {!abierto && sumaBadges > 0 && (
                <span className="text-caption px-2 py-0.5 rounded-full font-semibold tabular-nums bg-surface-muted text-fg-muted">
                  {sumaBadges}
                  <span className="sr-only"> {badgeLabel(item.id)}</span>
                </span>
              )}
              <ChevronDown className={`w-4 h-4 text-fg-subtle transition-transform duration-150 ${abierto ? 'rotate-180' : ''}`} aria-hidden="true" />
            </span>
          </button>
          {abierto && (
            <ul id={idLista} className="mt-0.5 space-y-0.5">
              {item.children.map(h => renderNavItem(h, true))}
            </ul>
          )}
        </li>
      );
    }

    const active = activeTab === item.id && !vistaSecundariaAbierta;
    return (
      <li key={item.id}>
        <button
          type="button"
          onClick={() => navigateTo(item.id as TabId)}
          aria-current={active ? 'page' : undefined}
          className={`relative w-full min-h-10 flex items-center justify-between gap-2 ${hijo ? 'pl-9' : 'pl-4'} pr-3 py-2 rounded-control text-sm font-medium transition-colors duration-150 ${
            active ? 'bg-brand/10 text-brand-ink font-semibold' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
          }`}
        >
          {active && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand" aria-hidden="true" />}
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon className={`${hijo ? 'w-4 h-4' : 'w-4.5 h-4.5'} shrink-0 ${active ? 'text-brand' : item.iconClass ?? 'text-fg-subtle'}`} aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </span>
          {item.badge !== undefined && !(hijo && item.badge === 0) && (
            <span className={`shrink-0 text-caption px-2 py-0.5 rounded-full font-semibold tabular-nums ${active ? 'bg-brand/15 text-brand-ink' : item.badgeClass ?? 'bg-surface-muted text-fg-muted'}`}>
              {item.badge}
              <span className="sr-only"> {badgeLabel(item.id)}</span>
            </span>
          )}
        </button>
      </li>
    );
  };

  const renderNav = () => (
    <nav aria-label="Secciones de la aplicación" className="space-y-5">
      {navGroups.map(group => (
        <div key={group.label}>
          <span className="text-caption font-semibold text-fg-subtle uppercase tracking-widest px-3 block mb-1.5">{group.label}</span>
          <ul className="space-y-0.5">
            {group.items.map(item => renderNavItem(item))}
          </ul>
        </div>
      ))}
    </nav>
  );

  const chartTooltipStyle = {
    contentStyle: { borderRadius: 12, border: `1px solid ${CHART_COLORS.grid}`, boxShadow: '0 4px 12px rgba(15,23,42,0.08)', fontSize: 12 },
    labelStyle: { fontWeight: 600, color: CHART_COLORS.label }
  };

  // Título de la sección actual para el encabezado
  const tituloSeccion = selectedReportConsultation
    ? 'Informe clínico'
    : activeConsultationPatient
    ? 'Consulta'
    : isAddingPatient || editingPatient
    ? (esLegal ? (editingPatient ? 'Editar cliente' : 'Nuevo cliente') : (editingPatient ? 'Editar expediente' : 'Nuevo expediente'))
    : (() => { const it = itemsNavPlanos.find(i => i.id === activeTab); return it ? (it.titulo ?? it.label) : activeCompany.nombreComercial; })();

  // Color de marca de la clínica expuesto como variable CSS (los tonos se derivan con color-mix en index.css)
  const brandStyle = { '--brand': activeCompany.colorPrimario || activeCompany.colorSidebar || '#0f766e' } as CSSProperties;

  // Contenido de la barra lateral (escritorio) y del drawer móvil: marca, navegación y usuario
  const renderSidebarContent = (mobile: boolean) => (
    <>
      <div className="flex items-center gap-3 px-5 h-16 shrink-0 border-b border-border">
        <img
          src={activeCompany.logoUrl}
          alt=""
          width={36}
          height={36}
          className="w-9 h-9 shrink-0 object-cover rounded-control border border-border bg-surface-muted"
          referrerPolicy="no-referrer"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm tracking-tight text-fg truncate">{activeCompany.nombreComercial}</p>
          <p className="text-caption text-fg-subtle truncate">
            {esCompaniaPlataforma ? 'Plataforma SaaS' : `Cédula ${activeCompany.identificacion}`}
          </p>
        </div>
        {mobile && (
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            className="shrink-0 w-10 h-10 -mr-2 rounded-control text-fg-muted hover:bg-surface-muted hover:text-fg flex items-center justify-center transition-colors"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin px-3 py-5">
        {renderNav()}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar name={currentUser.nombre} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg truncate">{currentUser.nombre}</p>
            <p className="text-xs text-fg-muted truncate">{currentUser.rol}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-1 w-full min-h-10 px-3 rounded-control flex items-center gap-2.5 text-sm font-medium text-fg-muted hover:bg-danger-soft hover:text-danger transition-colors"
          aria-label="Cerrar sesión"
        >
          <LogOut className="w-4.5 h-4.5" aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
    </>
  );

  return (
    <div style={brandStyle} className="min-h-screen min-h-dvh bg-bg text-fg font-sans antialiased flex print:bg-white print:p-0">

      <a
        href="#contenido"
        onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus(); }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:bg-surface focus:text-fg focus:px-4 focus:py-2.5 focus:rounded-control focus:shadow-lg focus:text-sm focus:font-semibold"
      >
        Saltar al contenido
      </a>

      {/* Barra lateral fija (escritorio) */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 sticky top-0 h-screen h-dvh bg-surface border-r border-border print:hidden">
        {renderSidebarContent(false)}
      </aside>

      {/* Menú móvil: fondo (tocar fuera lo cierra) y drawer lateral con la misma estética */}
      {isMobileMenuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-fg/30 backdrop-blur-xs animate-fade-in print:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="menu-movil"
            className="lg:hidden fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] flex flex-col bg-surface border-r border-border shadow-lg animate-fade-in pt-safe pb-safe print:hidden"
          >
            {renderSidebarContent(true)}
          </div>
        </>
      )}

      <div className="flex-1 min-w-0 flex flex-col">

      <header className="sticky top-0 z-30 h-[calc(4rem+env(safe-area-inset-top,0px))] pt-safe px-4 sm:px-6 lg:px-8 bg-surface/80 backdrop-blur-md border-b border-border flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          {/* Botón de menú para móvil/tablet */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden shrink-0 w-11 h-11 -ml-2 rounded-control text-fg hover:bg-surface-muted transition-colors flex items-center justify-center"
            aria-label={isMobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="menu-movil"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <h1 className="text-heading font-semibold tracking-tight text-fg truncate">{tituloSeccion}</h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Resumen rápido (oculto en móvil/tablet) */}
          {!esContador && (tieneModulo('patients') || tieneModulo(esLegal ? 'casos' : 'consultations')) && (
          <div className="hidden xl:flex items-center gap-4 text-xs font-medium text-fg-muted bg-surface-muted px-3.5 py-2 rounded-control">
            {tieneModulo('patients') && (
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{filteredPatientsByCompany.length} {esLegal ? (filteredPatientsByCompany.length === 1 ? 'cliente' : 'clientes') : 'expedientes'}</span>
            </div>
            )}
            {tieneModulo('patients') && tieneModulo(esLegal ? 'casos' : 'consultations') && (
              <div className="w-px h-3.5 bg-border-strong" aria-hidden="true"></div>
            )}
            {tieneModulo(esLegal ? 'casos' : 'consultations') && (
            <div className="flex items-center gap-1.5">
              {esLegal ? <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" /> : <Activity className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>
                {esLegal
                  ? (() => { const n = casosDeLaCompania.filter(c => c.estado === 'ABIERTO').length; return `${n} ${n === 1 ? 'caso abierto' : 'casos abiertos'}`; })()
                  : `${filteredConsultationsByCompany.length} consultas`}
              </span>
            </div>
            )}
          </div>
          )}

          {/* Deja claro que se está en la empresa de plataforma (datos de demostración, sin comprobantes) */}
          {esCompaniaPlataforma && (
            <Badge tone="warning" className="hidden sm:inline-flex" title="Empresa de plataforma: administración SaaS y demostración; no emite comprobantes electrónicos">
              Plataforma SaaS
            </Badge>
          )}
          <Badge tone="brand" className="hidden sm:inline-flex">Hacienda CR</Badge>

          {/* Estado de la conexión con la base de datos */}
          {dbStatus && (
            <div
              className="flex items-center gap-1.5 text-xs font-medium text-fg-muted bg-surface-muted px-2.5 sm:px-3 py-2 rounded-control"
              title={dbStatus.connected ? 'Conectado a la base de datos' : `Sin conexión a la base de datos. Los cambios se guardan solo en este equipo.`}
            >
              <span className={`w-2 h-2 rounded-full ${dbStatus.connected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">
                {dbStatus.connected ? 'En línea' : 'Modo local'}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Primary Layout Frame */}
      <div id="contenido" tabIndex={-1} className="flex-1 flex flex-col focus:outline-hidden">
      {selectedReportConsultation ? (
        // Open printable Clinical Report view
        <ReportView
          profesionalNombre={
            (citaDeReporte && users.find(u => u.id === citaDeReporte.idUsuarioNutricionista)?.nombre) || currentUser.nombre
          }
          citaVinculada={citaDeReporte ? { id: citaDeReporte.id, idServicio: citaDeReporte.idServicio ?? null, idTarjetaFidelidadCanje: citaDeReporte.idTarjetaFidelidadCanje ?? null } : null}
          consultation={selectedReportConsultation}
          patient={patients.find(p => p.id === selectedReportConsultation.idPaciente) || patients[0]}
          company={activeCompany}
          servicios={servicios}
          facturas={facturas.filter(f => f.idCompania === selectedCompanyId)}
          onClose={() => setSelectedReportConsultation(null)}
          onNotificationSent={handleAddNotificationLog}
          onConsultationUpdated={handleConsultationUpdated}
          onCrearFactura={handleCrearFactura}
          onVerificarEstadoFactura={handleVerificarEstadoFactura}
        />
      ) : activeConsultationPatient ? (
        // Open Consultation creator form
        <div className="max-w-4xl mx-auto w-full p-4 sm:p-6 print:hidden">
          <ConsultationForm
            patient={activeConsultationPatient}
            editingConsultation={editingConsultation}
            onSave={handleSaveConsultation}
            onCancel={() => { setActiveConsultationPatient(null); setEditingConsultation(null); setCitaEnConsulta(null); }}
            themeColor={activeCompany.colorPrimario}
            perfilCompania={activeCompany.perfilCompania || 'Ambas'}
            porcentajesDieta={porcentajesDieta}
            plantillasDieta={plantillasDieta}
            especialidadInicial={(citaEnConsulta != null ? citas.find(c => c.id === citaEnConsulta)?.especialidad : null) || currentUser?.especialidad || null}
          />
        </div>
      ) : isAddingPatient || editingPatient ? (
        // Open Patient directory form
        <div className="max-w-4xl mx-auto w-full p-4 sm:p-6 print:hidden">
          <PatientForm
            companyId={selectedCompanyId}
            patients={patients}
            editingPatient={editingPatient}
            onSavePatient={handleSavePatient}
            onCancel={() => { setIsAddingPatient(false); setEditingPatient(null); }}
            themeColor={activeCompany.colorPrimario}
            perfilCompania={activeCompany.perfilCompania}
          />
        </div>
      ) : activeTab === 'manual' ? (
        // Fuera de la grilla principal (print:hidden) para que se pueda imprimir / guardar en PDF
        <ManualUsuario
          perfil={activeCompany.perfilCompania}
          nombreEmpresa={activeCompany.nombreComercial}
          themeColor={activeCompany.colorPrimario}
          onClose={() => setActiveTab('dashboard')}
        />
      ) : (
        // Main Workspace Dashboard & Tab Controls
        <div className="flex-1 max-w-7xl mx-auto w-full px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8 lg:py-8 print:hidden">

          {/* Core Content Region */}
          <main className="space-y-6 min-w-0">

            {/* ================= 1. CLINICAL DASHBOARD ================= */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6">

                {/* Banner */}
                <Card className="p-5 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h2 className="text-heading font-semibold tracking-tight text-fg">{saludo}, {nombreSaludo}</h2>
                    <p className="text-body text-fg-muted mt-0.5">
                      {citasHoy === 0
                        ? 'No tiene citas programadas para hoy.'
                        : `Hoy tiene ${citasHoy} cita${citasHoy === 1 ? '' : 's'} en agenda.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      className="flex-1 sm:flex-none"
                      onClick={() => navigateTo('agenda')}
                      icon={<Calendar className="w-4 h-4" aria-hidden="true" />}
                    >
                      Ver agenda
                    </Button>
                    <Button
                      className="flex-1 sm:flex-none"
                      onClick={() => setIsAddingPatient(true)}
                      icon={<Plus className="w-4 h-4" aria-hidden="true" />}
                    >
                      {esLegal ? 'Nuevo cliente' : 'Nuevo expediente'}
                    </Button>
                  </div>
                </Card>

                {/* Guía de primeros pasos: las secciones de configuración que enlaza son de Administrador;
                    la empresa de plataforma no emite comprobantes, así que no la necesita */}
                {currentUser.rol === 'Administrador' && !esCompaniaPlataforma && (
                  // La key va en un Fragment: al cambiar de empresa o usuario se remonta y relee la preferencia de ocultar
                  <Fragment key={`${selectedCompanyId}-${currentUser.id}`}>
                  <PrimerosPasos
                    company={activeCompany}
                    currentUser={currentUser}
                    usuarios={users.filter(u => u.idCompania === selectedCompanyId)}
                    servicios={servicios}
                    totalClientes={filteredPatientsByCompany.length}
                    totalCasos={casosDeLaCompania.length}
                    totalCitas={citasDeLaCompania.length}
                    // Una factura rechazada o en error no cuenta como «primera factura»
                    totalFacturas={facturas.filter(f => f.idCompania === selectedCompanyId && f.estado !== 'RECHAZADA' && f.estado !== 'ERROR').length}
                    onIr={(destino: DestinoPaso) => navigateTo(destino.tab, destino.seccion)}
                  />
                  </Fragment>
                )}

                {/* Dashboard Widgets */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                  {[
                    // En Legal ya el saludo dice las citas de hoy; así caben los 4 indicadores del despacho en una fila
                    { label: 'Citas de hoy', value: citasHoy, icon: <Calendar />, tab: 'agenda' as TabId, show: !esLegal },
                    { label: esLegal ? 'Clientes' : 'Expedientes', value: filteredPatientsByCompany.length, icon: <Users />, tab: 'patients' as TabId, show: true },
                    { label: 'Casos abiertos', value: casosDeLaCompania.filter(c => c.estado === 'ABIERTO').length, icon: <FolderOpen />, tab: 'casos' as TabId, show: esLegal },
                    { label: 'Documentos pendientes', value: docsPendientes.length, icon: <ClipboardList />, tab: 'casos' as TabId, show: esLegal },
                    { label: 'Documentos vencidos', value: docsVencidos, icon: <ClipboardList />, tab: 'casos' as TabId, show: esLegal },
                    { label: 'Consultas de nutrición', value: filteredConsultationsByCompany.filter(c => c.tipo === 'Nutrición').length, icon: <Apple />, tab: 'consultations' as TabId, show: muestraNutricion },
                    { label: 'Consultas de fisioterapia', value: filteredConsultationsByCompany.filter(c => c.tipo === 'Fisioterapia').length, icon: <Dumbbell />, tab: 'consultations' as TabId, show: muestraFisioterapia }
                  ].filter(k => k.show).map(k => (
                    <button
                      key={k.label}
                      type="button"
                      onClick={() => navigateTo(k.tab)}
                      aria-label={`${k.label}: ${k.value}. Abrir`}
                      className="text-left rounded-card hover:[&>div]:border-border-strong hover:[&>div]:shadow-sm"
                    >
                      <StatCard label={k.label} value={k.value} icon={k.icon} className="h-full transition-[border-color,box-shadow]" />
                    </button>
                  ))}
                </div>

                {/* Perfil Legal: plazos y audiencias por cumplir (vencidos y próximos 14 días) */}
                {esLegal && (
                  <section className="bg-surface rounded-card border border-border shadow-xs overflow-hidden" aria-labelledby="proximos-plazos">
                    <div className="px-5 py-3.5 border-b border-border flex justify-between items-center gap-3">
                      <h3 id="proximos-plazos" className="text-body font-semibold text-fg">Próximos plazos y audiencias</h3>
                      <Button variant="ghost" size="sm" className="-mr-2" onClick={() => navigateTo('casos')}>
                        Ver casos
                      </Button>
                    </div>
                    {plazosProximos.length === 0 ? (
                      <p className="px-5 py-6 text-sm text-fg-muted">No hay plazos ni audiencias pendientes en los próximos 14 días.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {plazosProximos.map(({ caso, actuacion }) => {
                          const vencida = actuacion.fecha < hoy;
                          const cliente = patients.find(p => p.id === caso.idPaciente)?.nombreCompleto;
                          return (
                            <li key={actuacion.id}>
                              <button
                                type="button"
                                onClick={() => { setCasoAbrirId(caso.id); navigateTo('casos'); }}
                                className="w-full min-h-14 px-5 py-3 text-left flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 hover:bg-surface-muted/60 transition-colors"
                              >
                                <span className="flex items-center gap-2 shrink-0 sm:w-56">
                                  <Badge tone={vencida ? 'danger' : 'warning'}>{vencida ? 'Vencido' : actuacion.tipo === 'AUDIENCIA' ? 'Audiencia' : 'Plazo'}</Badge>
                                  <span className="text-sm font-semibold text-fg tabular-nums">
                                    {fechaCorta(actuacion.fecha)}{actuacion.hora ? ` ${actuacion.hora}` : ''}
                                  </span>
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm text-fg truncate">{actuacion.descripcion}</span>
                                  <span className="block text-xs text-fg-muted truncate">
                                    {caso.numeroExpediente ? `${caso.numeroExpediente} · ` : ''}{caso.titulo}{cliente ? ` · ${cliente}` : ''}
                                  </span>
                                </span>
                                <span className="sr-only">Abrir el caso</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {/* Health trends - weight tracking and pain distribution */}
                <div className={`grid grid-cols-1 ${activeCompany.perfilCompania === 'Ambas' ? 'md:grid-cols-2' : 'md:grid-cols-1'} gap-6`}>

                  {/* Weight history tracking chart */}
                  {muestraNutricion && (
                    <section className="bg-surface rounded-card p-5 border border-border shadow-xs flex flex-col justify-between" aria-labelledby="grafico-peso">
                      <div>
                        <h3 id="grafico-peso" className="text-body font-semibold text-fg">Evolución de peso (kg)</h3>
                        <p className="text-xs text-fg-muted mb-4">Pacientes con plan nutricional activo</p>
                      </div>
                      <div className="h-52 w-full">
                        {weightHistoryData.length === 0 ? (
                          <div className="h-full flex flex-col items-center justify-center gap-1.5 text-sm text-fg-muted bg-surface-muted rounded-control border border-dashed border-border-strong px-4 text-center">
                            <Apple className="w-5 h-5 text-fg-subtle" aria-hidden="true" />
                            Aún no hay consultas de nutrición para graficar.
                          </div>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={weightHistoryData}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                              <XAxis dataKey="fecha" tick={{ fontSize: 11, fill: CHART_COLORS.tick }} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} />
                              <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.tick }} tickLine={false} axisLine={false} domain={['auto', 'auto']} width={36} />
                              <Tooltip {...chartTooltipStyle} formatter={(v) => [`${v} kg`, 'Peso']} />
                              <Line type="monotone" dataKey="peso" stroke={activeCompany.colorPrimario} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 6 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Pain score distribution */}
                  {muestraFisioterapia && (
                    <section className="bg-surface rounded-card p-5 border border-border shadow-xs flex flex-col justify-between" aria-labelledby="grafico-eva">
                      <div>
                        <h3 id="grafico-eva" className="text-body font-semibold text-fg">Distribución del dolor (escala EVA)</h3>
                        <p className="text-xs text-fg-muted mb-3">Niveles registrados en terapia física</p>
                      </div>
                      <div className="h-52 w-full">
                        {!hayConsultasFisio ? (
                          <div className="h-full flex flex-col items-center justify-center gap-1.5 text-sm text-fg-muted bg-surface-muted rounded-control border border-dashed border-border-strong px-4 text-center">
                            <Dumbbell className="w-5 h-5 text-fg-subtle" aria-hidden="true" />
                            Aún no hay registros de dolor EVA para graficar.
                          </div>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={evaDistribution}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                              <XAxis dataKey="score" tick={{ fontSize: 11, fill: CHART_COLORS.tick }} tickLine={false} axisLine={{ stroke: CHART_COLORS.axis }} />
                              <YAxis tick={{ fontSize: 11, fill: CHART_COLORS.tick }} tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                              <Tooltip {...chartTooltipStyle} cursor={{ fill: CHART_COLORS.cursor }} labelFormatter={(l) => `EVA ${l}`} formatter={(v) => [v, 'Consultas']} />
                              <Bar dataKey="cantidad" radius={[6, 6, 0, 0]}>
                                {evaDistribution.map((entry, index) => {
                                  const color = entry.score >= 8 ? CHART_COLORS.danger : entry.score >= 5 ? CHART_COLORS.warning : CHART_COLORS.success;
                                  return <Cell key={`cell-${index}`} fill={color} />;
                                })}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                      {hayConsultasFisio && (
                        <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-fg-muted" aria-label="Leyenda">
                          <li className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-success" aria-hidden="true" />Leve (1–4)</li>
                          <li className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-warning" aria-hidden="true" />Moderado (5–7)</li>
                          <li className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-danger" aria-hidden="true" />Severo (8–10)</li>
                        </ul>
                      )}
                    </section>
                  )}

                </div>

                {/* Patient Overview Summary list (depende de consultas clínicas: no aplica al perfil Legal) */}
                {!esLegal && (
                <section className="bg-surface rounded-card border border-border shadow-xs overflow-hidden" aria-labelledby="ultimos-pacientes">
                  <div className="px-5 py-3.5 border-b border-border flex justify-between items-center gap-3">
                    <h3 id="ultimos-pacientes" className="text-body font-semibold text-fg">Últimos pacientes atendidos</h3>
                    <Button variant="ghost" size="sm" className="-mr-2" onClick={() => navigateTo('patients')}>
                      Ver todos
                    </Button>
                  </div>
                  {pacientesRecientes.length === 0 ? (
                    <EmptyState
                      icon={<Users />}
                      title="Aún no hay expedientes registrados"
                      action={
                        <Button onClick={() => setIsAddingPatient(true)} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                          Crear el primer expediente
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="divide-y divide-border">
                      {pacientesRecientes.map((p) => {
                        const latestConsult = ultimaConsultaPorPaciente.get(p.id);
                        return (
                          <li key={p.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-muted/60 transition-colors">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar name={p.nombreCompleto} />
                              <div className="min-w-0">
                                <span className="font-semibold text-fg block text-body truncate">{p.nombreCompleto}</span>
                                <span className="text-xs text-fg-muted block">
                                  {latestConsult ? `Última cita: ${latestConsult.fecha} · ${latestConsult.tipo}` : 'Sin consultas registradas'}
                                </span>
                              </div>
                            </div>

                            <Button
                              variant="secondary"
                              size="sm"
                              className="self-start sm:self-auto shrink-0"
                              onClick={() => {
                                if (latestConsult) setSelectedReportConsultation(latestConsult);
                                else setActiveConsultationPatient(p);
                              }}
                            >
                              {latestConsult ? 'Ver ficha' : 'Nueva consulta'}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
                )}

              </div>
            )}

            {/* ================= 2. PATIENTS DIRECTORY ================= */}
            {activeTab === 'patients' && (
              <div className="space-y-6">

                {/* Search & Actions toolbar */}
                <Card className="p-4 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                  <div className="w-full sm:max-w-md">
                    <label htmlFor="buscar-pacientes" className="sr-only">Buscar {persona.minusculaPlural}</label>
                    <Input
                      id="buscar-pacientes"
                      type="search"
                      placeholder="Buscar por nombre o cédula…"
                      value={patientSearch}
                      onChange={(e: any) => setPatientSearch(e.target.value)}
                      autoComplete="off"
                      leadingIcon={<Search />}
                      className="[&::-webkit-search-cancel-button]:hidden"
                      trailing={patientSearch ? (
                        <IconButton
                          label="Limpiar búsqueda"
                          icon={<X className="w-4 h-4" aria-hidden="true" />}
                          onClick={() => setPatientSearch('')}
                        />
                      ) : undefined}
                    />
                  </div>

                  <Button
                    className="w-full sm:w-auto"
                    onClick={() => setIsAddingPatient(true)}
                    icon={<Plus className="w-4 h-4" aria-hidden="true" />}
                  >
                    {esLegal ? 'Registrar cliente' : 'Registrar expediente'}
                  </Button>
                </Card>

                {patientSearch && searchedPatients.length > 0 && (
                  <p className="text-xs text-fg-muted -mt-3" role="status">
                    {searchedPatients.length} resultado{searchedPatients.length === 1 ? '' : 's'} para “{patientSearch}”
                  </p>
                )}

                {/* Catalog list */}
                {searchedPatients.length === 0 ? (
                  <Card className="border-dashed border-border-strong shadow-none">
                    {patientSearch ? (
                      <EmptyState
                        icon={<Users />}
                        title={`Ningún ${esLegal ? 'cliente' : 'expediente'} coincide con “${patientSearch}”`}
                        description="Revise la ortografía o busque por número de cédula."
                        action={<Button variant="secondary" onClick={() => setPatientSearch('')}>Limpiar búsqueda</Button>}
                      />
                    ) : (
                      <EmptyState
                        icon={<Users />}
                        title={`Aún no hay ${esLegal ? 'clientes' : 'expedientes'}`}
                        description={esLegal ? 'Registre al primer cliente para abrirle casos y controlar sus documentos.' : 'Registre al primer paciente para empezar a llevar su historial.'}
                        action={
                          <Button onClick={() => setIsAddingPatient(true)} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                            {esLegal ? 'Registrar cliente' : 'Registrar expediente'}
                          </Button>
                        }
                      />
                    )}
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {searchedPatients.map((p) => {
                      // "Editar última": la más reciente de la especialidad filtrada (o del usuario); sin filtro, la más reciente
                      const ultimaConsulta = filtroEspecialidadEfectivo
                        ? ultimaConsultaPorPacienteYEspecialidad.get(p.id)?.get(filtroEspecialidadEfectivo)
                        : ultimaConsultaPorPaciente.get(p.id);
                      return (
                        <article key={p.id} className="bg-surface rounded-card border border-border p-4 sm:p-5 shadow-xs hover:border-border-strong hover:shadow-sm transition-[border-color,box-shadow] flex flex-col justify-between gap-4" aria-labelledby={`paciente-${p.id}`}>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex gap-3 min-w-0">
                              <Avatar name={p.nombreCompleto} />
                              <div className="min-w-0">
                                <h3 id={`paciente-${p.id}`} className="font-semibold text-fg text-body truncate">{p.nombreCompleto}</h3>
                                <p className="text-xs text-fg-muted">{p.identificacion} ({TIPOS_IDENTIFICACION.find(t => t.codigo === p.tipoIdentificacion)?.etiqueta ?? p.tipoIdentificacion})</p>
                                <p className="text-xs text-fg-muted mt-0.5 truncate">Ocupación: {p.ocupacion || 'No registrada'}</p>
                              </div>
                            </div>

                            <div className="flex -mr-2 -mt-2 shrink-0">
                              {fidelidadActiva && !esContador && (
                                <IconButton
                                  label={`Fidelidad de ${p.nombreCompleto}`}
                                  title="Tarjeta de fidelidad"
                                  icon={<Gift className="w-4 h-4" aria-hidden="true" />}
                                  onClick={() => setFidelidadPaciente(p)}
                                />
                              )}
                              <IconButton
                                label={`Editar datos de ${p.nombreCompleto}`}
                                title="Editar datos personales"
                                icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                                onClick={() => setEditingPatient(p)}
                              />
                              <IconButton
                                label={`Eliminar ${esLegal ? 'cliente' : 'expediente de'} ${p.nombreCompleto}`}
                                title={`Eliminar ${persona.minuscula}`}
                                icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                                className="hover:bg-danger-soft hover:text-danger"
                                onClick={() => handleDeletePatient(p.id)}
                              />
                            </div>
                          </div>

                          {esLegal ? (
                            <>
                              <dl className="bg-surface-muted rounded-control p-3.5 text-xs grid grid-cols-2 gap-3 text-fg">
                                <div>
                                  <dt className="font-medium text-fg-muted">Teléfono</dt>
                                  <dd className="font-semibold text-fg">{p.telefono || 'No registrado'}</dd>
                                </div>
                                <div>
                                  <dt className="font-medium text-fg-muted">Casos abiertos</dt>
                                  <dd className="font-semibold text-fg tabular-nums">{casosDeLaCompania.filter(c => c.idPaciente === p.id && c.estado === 'ABIERTO').length}</dd>
                                </div>
                                <div className="col-span-2 border-t pt-2 border-border">
                                  <dt className="font-medium text-fg-muted">Correo</dt>
                                  <dd className="text-fg truncate">{p.correoElectronico || 'Sin correo (no recibirá recordatorios)'}</dd>
                                </div>
                              </dl>
                              <Button
                                onClick={() => { setCasosClienteFiltro(p.id); navigateTo('casos'); }}
                                icon={<FolderOpen className="w-4 h-4" aria-hidden="true" />}
                              >
                                Ver casos
                              </Button>
                            </>
                          ) : (
                          <>
                          {/* Quick details & Clinical summary highlights */}
                          <dl className="bg-surface-muted rounded-control p-3.5 text-xs grid grid-cols-2 gap-3 text-fg">
                            <div>
                              <dt className="font-medium text-fg-muted">Gastrointestinal</dt>
                              <dd className="font-semibold text-fg">
                                {p.gastritis ? 'Gastritis/Reflujo (+)' : 'Estómago normal'}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-medium text-fg-muted">Cardio / Diabetes</dt>
                              <dd className="font-semibold text-fg">
                                {p.diabetes ? 'Diabetes (+)' : p.hipertension ? 'Hipertensión (+)' : 'Normal'}
                              </dd>
                            </div>
                            <div className="col-span-2 border-t pt-2 border-border">
                              <dt className="font-medium text-fg-muted">Lesiones previas</dt>
                              <dd className="text-fg truncate" title={p.fracturas || p.esguinces}>
                                {p.fracturas || p.esguinces || 'Ninguna reportada'}
                              </dd>
                            </div>
                          </dl>

                          {variasEspecialidades && (
                            <p className="text-xs text-fg-muted">
                              <span className="font-medium">Última consulta:</span>{' '}
                              {especialidadesClinica.map((esp, i) => {
                                const ultima = ultimaConsultaPorPacienteYEspecialidad.get(p.id)?.get(esp);
                                return (
                                  <span key={esp}>
                                    {i > 0 && ' · '}
                                    <span className="text-fg">{esp}</span>: {ultima ? fechaCorta(ultima.fecha) : 'sin consultas'}
                                  </span>
                                );
                              })}
                            </p>
                          )}

                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              className="flex-1"
                              disabled={!ultimaConsulta}
                              aria-label={`Editar última consulta${filtroEspecialidadEfectivo ? ` de ${filtroEspecialidadEfectivo}` : ''} de ${p.nombreCompleto}`}
                              onClick={() => {
                                if (ultimaConsulta) { setEditingConsultation(ultimaConsulta); setActiveConsultationPatient(p); }
                              }}
                              title={ultimaConsulta ? `Editar la consulta del ${ultimaConsulta.fecha}` : filtroEspecialidadEfectivo ? `Este paciente aún no tiene consultas de ${filtroEspecialidadEfectivo}` : 'Este paciente aún no tiene consultas registradas'}
                              icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                            >
                              Editar última
                            </Button>
                            <Button
                              className="flex-1"
                              aria-label={`Nueva consulta para ${p.nombreCompleto}`}
                              onClick={() => { setEditingConsultation(null); setCitaEnConsulta(null); setActiveConsultationPatient(p); }}
                              icon={<Plus className="w-4 h-4" aria-hidden="true" />}
                            >
                              Nueva consulta
                            </Button>
                          </div>
                          </>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Tarjeta de fidelidad del paciente (no la ve el Contador ni una clínica con el programa apagado) */}
                {fidelidadActiva && !esContador && (
                  <ResponsiveModal
                    open={fidelidadPaciente != null}
                    onClose={() => setFidelidadPaciente(null)}
                    title={fidelidadPaciente ? `Fidelidad · ${fidelidadPaciente.nombreCompleto}` : 'Fidelidad'}
                    icon={<Gift aria-hidden="true" />}
                    size="lg"
                  >
                    {fidelidadPaciente && (
                      <FidelidadPacientePanel
                        idPaciente={fidelidadPaciente.id}
                        nombrePaciente={fidelidadPaciente.nombreCompleto}
                        telefono={fidelidadPaciente.telefono}
                        esAdministrador={currentUser.rol === 'Administrador'}
                        citas={citas}
                        onCanje={recargarCitas}
                      />
                    )}
                  </ResponsiveModal>
                )}

              </div>
            )}

            {/* ================= 3. CONSULTATIONS TIMELINE ================= */}
            {activeTab === 'consultations' && (
              <div className="space-y-6">

                {/* Filtro por especialidad (solo clínicas con varias): "Todas" siempre disponible para ver ambas */}
                {variasEspecialidades && (
                  <div>
                    <span id="filtro-especialidad-label" className="block text-xs font-semibold text-fg mb-1.5">Ver expedientes de</span>
                    <SegmentedControl
                      ariaLabelledBy="filtro-especialidad-label"
                      size="sm"
                      value={filtroEspecialidadEfectivo}
                      onChange={(v: string) => setFiltroEspecialidad(v)}
                      options={[
                        { value: '', label: `Todas (${consultasBuscadas.length})` },
                        ...especialidadesClinica.map(esp => ({
                          value: esp,
                          label: `${esp} (${consultasBuscadas.filter(c => c.tipo === esp).length})`
                        }))
                      ]}
                    />
                  </div>
                )}

                {/* Search */}
                <Card className="p-4 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                  <div className="w-full sm:max-w-md">
                    <label htmlFor="buscar-consultas" className="sr-only">Buscar consultas</label>
                    <Input
                      id="buscar-consultas"
                      type="search"
                      placeholder="Buscar por paciente o motivo…"
                      value={consultationSearch}
                      onChange={(e: any) => setConsultationSearch(e.target.value)}
                      autoComplete="off"
                      leadingIcon={<Search />}
                      className="[&::-webkit-search-cancel-button]:hidden"
                      trailing={consultationSearch ? (
                        <IconButton
                          label="Limpiar búsqueda"
                          icon={<X className="w-4 h-4" aria-hidden="true" />}
                          onClick={() => setConsultationSearch('')}
                        />
                      ) : undefined}
                    />
                  </div>
                  <span className="text-xs text-fg-muted font-medium" role="status">
                    {consultasOrdenadas.length} consulta{consultasOrdenadas.length === 1 ? '' : 's'}
                  </span>
                </Card>

                {/* Timeline */}
                <div className="space-y-4">
                  {consultasOrdenadas.length === 0 ? (
                    <Card className="border-dashed border-border-strong shadow-none">
                      {consultationSearch ? (
                        <EmptyState
                          icon={<ClipboardList />}
                          title={`Ninguna consulta coincide con “${consultationSearch}”`}
                          action={<Button variant="secondary" onClick={() => setConsultationSearch('')}>Limpiar búsqueda</Button>}
                        />
                      ) : (
                        <EmptyState
                          icon={<ClipboardList />}
                          title="Aún no hay consultas registradas"
                          description="Inicie una desde la agenda o desde el expediente del paciente."
                        />
                      )}
                    </Card>
                  ) : (
                    consultasOrdenadas.map((c) => {
                      const matchedPatient = patients.find(p => p.id === c.idPaciente);
                      const isNut = c.tipo === 'Nutrición';
                      const TipoIcon = isNut ? Apple : Dumbbell;
                      return (
                        <article key={c.id} className="bg-surface rounded-card border border-border p-4 sm:p-5 shadow-xs hover:border-border-strong hover:shadow-sm transition-[border-color,box-shadow]">
                          <div className="flex flex-wrap justify-between items-start gap-3">
                            <div className="flex gap-3 sm:gap-4 min-w-0">
                              <span className={`w-14 shrink-0 px-1 py-2 rounded-control font-semibold text-center flex flex-col items-center justify-center gap-1 ${
                                isNut ? 'bg-brand-soft text-brand-ink' : 'bg-info-soft text-info'
                              }`}>
                                <TipoIcon className="w-4 h-4" aria-hidden="true" />
                                <span className="text-caption leading-none">{isNut ? 'Nutrición' : 'Fisio'}</span>
                              </span>

                              <div className="min-w-0">
                                <span className="text-xs text-fg-muted block mb-0.5">Folio #{c.id.toString().slice(-6)} · {c.fecha}</span>
                                <h3 className="font-semibold text-fg text-body">
                                  {matchedPatient ? matchedPatient.nombreCompleto : 'Paciente desconocido'}
                                </h3>
                                <p className="text-body text-fg-muted mt-0.5">Motivo: {c.motivo}</p>
                              </div>
                            </div>

                            <div className="flex gap-1.5 w-full sm:w-auto">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 sm:flex-none"
                                onClick={() => setSelectedReportConsultation(c)}
                                icon={<Printer className="w-4 h-4" aria-hidden="true" />}
                              >
                                Ver reporte
                              </Button>
                              <IconButton
                                label={`Eliminar consulta de ${matchedPatient?.nombreCompleto ?? 'paciente'} del ${c.fecha}`}
                                title="Eliminar consulta"
                                icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                                className="hover:bg-danger-soft hover:text-danger"
                                onClick={() => handleDeleteConsultation(c.id)}
                              />
                            </div>
                          </div>

                          {/* Quick parameters readout */}
                          {isNut && c.antropometria && (
                            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs bg-surface-muted p-3.5 rounded-control">
                              <div>
                                <dt className="text-fg-muted font-medium">Peso</dt>
                                <dd className="font-semibold text-fg tabular-nums">{c.antropometria.peso ? `${c.antropometria.peso} kg` : 'No registrado'}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">IMC</dt>
                                <dd className="font-semibold text-fg tabular-nums">{c.antropometria.imc || 'No registrado'}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">Grasa</dt>
                                <dd className="font-semibold text-fg tabular-nums">{c.antropometria.grasaCorporal ? `${c.antropometria.grasaCorporal}%` : 'No registrado'}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">Masa muscular</dt>
                                <dd className="font-semibold text-fg tabular-nums">{c.antropometria.masaMuscular} kg</dd>
                              </div>
                            </dl>
                          )}

                          {!isNut && c.fisioterapia && (
                            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs bg-surface-muted p-3.5 rounded-control">
                              <div>
                                <dt className="text-fg-muted font-medium">Zona de dolor</dt>
                                <dd className="font-semibold text-fg">{etiquetaZonaDolor(c.fisioterapia.zonaDolor)}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">Intensidad EVA</dt>
                                <dd className="font-semibold text-danger tabular-nums">{c.fisioterapia.evaDolor != null ? `${c.fisioterapia.evaDolor}/10` : '—'}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">ROM</dt>
                                <dd className="font-semibold text-fg truncate">{c.fisioterapia.romMedido || 'S/D'}</dd>
                              </div>
                              <div>
                                <dt className="text-fg-muted font-medium">Daniels</dt>
                                <dd className="font-semibold text-fg">{c.fisioterapia.fuerzaDaniels || 'S/D'}</dd>
                              </div>
                            </dl>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>

              </div>
            )}

            {/* ================= FACTURACIÓN ELECTRÓNICA + CXC ================= */}
            {activeTab === 'facturacion' && (
              <div className="space-y-5">
                <FacturacionManager
                  facturas={facturas.filter(f => f.idCompania === selectedCompanyId)}
                  patients={filteredPatientsByCompany}
                  company={activeCompany}
                  servicios={servicios}
                  puedeAnular={currentUser.rol === 'Administrador' || esSaasAdmin}
                  soloLectura={esContador}
                  puedeVerReporteIva={currentUser.rol === 'Administrador' || esContador || esSaasAdmin}
                  onAnularFactura={handleAnularFactura}
                  onEmitirNotaCredito={handleEmitirNotaCredito}
                  onEmitirNotaDebito={handleEmitirNotaDebito}
                  onVerificarEstadoFactura={handleVerificarEstadoFactura}
                  onReenviarCorreo={handleReenviarFacturaCorreo}
                  onReintentarClaveNueva={handleReintentarClaveNueva}
                  onReintentarEnvio={handleReintentarEnvio}
                  onRecargar={recargarFacturas}
                  onCrearFactura={handleCrearFactura}
                  onCrearCliente={handleCrearCliente}
                  casos={esLegal ? casosDeLaCompania : undefined}
                />
                <CxCManager
                  cxc={cxc.filter(c => c.idCompania === selectedCompanyId)}
                  patients={filteredPatientsByCompany}
                  onRegistrarPago={handleRegistrarPagoCxc}
                  saldosFavor={saldosFavor.filter(s => s.idCompania === selectedCompanyId)}
                  onAplicarSaldoFavor={handleAplicarSaldoFavor}
                  onDevolverSaldoFavor={handleDevolverSaldoFavor}
                  puedeGestionarSaldos={currentUser?.rol === 'Administrador'}
                  persona={terminosEmpresa(activeCompany)?.persona}
                  soloLectura={esContador}
                />
              </div>
            )}

            {/* ================= CUENTAS POR PAGAR (CXP) ================= */}
            {activeTab === 'cxp' && (
              <CxPManager
                cxp={cxp.filter(c => c.idCompania === selectedCompanyId)}
                proveedores={proveedores.filter(p => p.idCompania === selectedCompanyId)}
                articulos={servicios.filter(s => s.idCompania === selectedCompanyId && s.tipo === 'ARTICULO')}
                plazoCreditoDefecto={activeCompany.plazoCreditoProveedoresDias}
                onCrearCxp={handleCrearCxp}
                onClasificarCxp={handleClasificarCxp}
                onRegistrarPago={handleRegistrarPagoCxp}
                onImportarXml={handleImportarXmlCxp}
                onAnularCxp={handleAnularCxp}
                onAnularPago={handleAnularPagoCxp}
                idProveedorFiltro={idProveedorFiltroCxp}
                onFiltroProveedorConsumido={() => setIdProveedorFiltroCxp(null)}
                soloLectura={esContador || !(currentUser.rol === 'Administrador' || esSaasAdmin)}
                puedeVerReporteIva={currentUser.rol === 'Administrador' || esContador || esSaasAdmin}
              />
            )}

            {/* ================= FACTURAS RECIBIDAS (bandeja de correo con detalle e importación) ================= */}
            {activeTab === 'cxp-recibidas' && (
              <FacturasRecibidasManager
                onImportarXml={handleImportarXmlCxp}
                onCambioPendientes={recargarFacturasCorreoPendientes}
                onVerCuentas={tieneModulo('cxp') ? () => { navigateTo('cxp'); } : undefined}
                onIrConfiguracionCorreo={() => { navigateTo('branding', 'correo-entrante'); }}
                soloLectura={esContador || !(currentUser.rol === 'Administrador' || esSaasAdmin)}
              />
            )}

            {/* ================= PROVEEDORES ================= */}
            {activeTab === 'proveedores' && (
              <ProveedorManager
                proveedores={proveedores.filter(p => p.idCompania === selectedCompanyId)}
                cxp={cxp.filter(c => c.idCompania === selectedCompanyId)}
                onSaveProveedor={handleSaveProveedor}
                onVerCuentas={tieneModulo('cxp') ? (idProveedor) => { setIdProveedorFiltroCxp(idProveedor); navigateTo('cxp'); } : undefined}
                soloLectura={esContador || !(currentUser.rol === 'Administrador' || esSaasAdmin)}
              />
            )}

            {/* ================= REPORTES FISCALES D-104 / D-101 ================= */}
            {activeTab === 'reportes-fiscales' && (
              <ReportesFiscales company={activeCompany} soloLectura={esContador} />
            )}

            {/* ================= CONSULTAS HACIENDA (CABYS, contribuyentes, comprobantes) ================= */}
            {activeTab === 'consultas-hacienda' && (
              <ConsultasHacienda rol={currentUser.rol} />
            )}

            {/* ================= REPORTERÍA DE CLIENTES Y SESIONES ================= */}
            {activeTab === 'reporteria' && (
              <ReporteriaClinica company={activeCompany} />
            )}

            {activeTab === 'casos' && esLegal && (
              <CasosLegalesManager
                casos={casosDeLaCompania}
                clientes={filteredPatientsByCompany}
                themeColor={activeCompany.colorPrimario}
                idClienteFiltro={casosClienteFiltro}
                onQuitarFiltroCliente={() => setCasosClienteFiltro(null)}
                onCasoGuardado={(caso) => setCasos(prev => prev.some(c => c.id === caso.id) ? prev.map(c => c.id === caso.id ? caso : c) : [caso, ...prev])}
                onCasoEliminado={(id) => setCasos(prev => prev.filter(c => c.id !== id))}
                onNotificacion={handleAddNotificationLog}
                facturas={facturas.filter(f => f.idCompania === selectedCompanyId)}
                citas={citasDeLaCompania}
                onFacturarCaso={(caso) => setFacturandoCaso(caso)}
                onAgendarCaso={(caso) => {
                  setCitaDesdeCaso({ idPaciente: caso.idPaciente, idCaso: caso.id });
                  navigateTo('agenda');
                }}
                idCasoInicial={casoAbrirId}
                onCasoInicialConsumido={() => setCasoAbrirId(null)}
              />
            )}

            {/* Facturar desde un caso: facturación directa con el cliente y el caso ya elegidos */}
            {facturandoCaso && esLegal && (
              <FacturacionDirectaModal
                idCompania={selectedCompanyId}
                clientes={filteredPatientsByCompany}
                servicios={servicios.filter(s => s.idCompania === selectedCompanyId)}
                ivaPorDefecto={activeCompany.ivaPorDefecto}
                plazoCreditoDefecto={activeCompany.plazoCreditoClientesDias}
                onCrearCliente={handleCrearCliente}
                onCrearFactura={async (payload) => {
                  const factura = await handleCrearFactura(payload);
                  // El resumen financiero del caso viene del servidor: se recarga para refrescarlo
                  recargarCasos();
                  return factura;
                }}
                onVerificarEstadoFactura={handleVerificarEstadoFactura}
                onClose={() => { setFacturandoCaso(null); recargarCasos(); }}
                themeColor={activeCompany.colorPrimario}
                etiquetaPersona={persona.singular}
                clienteInicial={filteredPatientsByCompany.find(p => p.id === facturandoCaso.idPaciente)}
                casoInicial={facturandoCaso}
                casos={casosDeLaCompania}
                citas={citasDeLaCompania}
                facturas={facturas.filter(f => f.idCompania === selectedCompanyId)}
              />
            )}

            {/* ================= 4. CLINIC BRANDING CUSTOMIZATION ================= */}
            {activeTab === 'branding' && (
              <CompanySettings
                companies={companies.filter(c => c.id === selectedCompanyId)}
                selectedCompanyId={selectedCompanyId}
                onSelectCompany={(id) => setSelectedCompanyId(id)}
                onUpdateCompany={handleUpdateCompany}
                onAddCompany={handleAddCompany}
                smtpConfigs={smtpConfigs}
                onUpdateSmtpConfig={handleUpdateSmtpConfig}
                users={users}
                currentUser={currentUser}
                onSaveUser={handleSaveUser}
                onRolesCambiados={refrescarSesion}
                servicios={servicios}
                onSaveServicio={handleSaveServicio}
                onCargarServiciosDefecto={handleCargarServiciosDefecto}
                onAjustarStock={handleAjustarStock}
                porcentajesDieta={porcentajesDieta}
                onSavePorcentajeDieta={handleSavePorcentajeDieta}
                onDeletePorcentajeDieta={handleDeletePorcentajeDieta}
                plantillasDieta={plantillasDieta}
                onSavePlantillaDieta={handleSavePlantillaDieta}
                onDeletePlantillaDieta={handleDeletePlantillaDieta}
                esCompaniaPlataforma={esCompaniaPlataforma}
                seccionInicial={seccionConfigInicial}
                onCambiosSinGuardar={setConfigConCambios}
              />
            )}

            {activeTab === 'saas-admin' && esSaasAdmin && (
              <SaasAdminPanel
                // El SaaS admin pertenece a la empresa de plataforma: se excluye su propia empresa.
                companies={companies.filter(c => c.id !== currentUser.idCompania)}
                todasLasEmpresas={companies}
                users={users}
                currentUserId={currentUser.id}
                payments={companyPayments}
                onUpdateEstadoSaas={handleUpdateEstadoSaas}
                onUpdateMaxUsuarios={handleUpdateMaxUsuarios}
                onLoadPayments={handleLoadPayments}
                onAddPayment={handleAddPayment}
                onCompanyUpdated={(updated) => setCompanies(prev => prev.map(c => c.id === updated.id ? { ...c, ...updated } : c))}
                onUsuarioActualizado={(userId, cambios) => setUsers(prev => prev.map(u => u.id === userId ? { ...u, ...cambios } : u))}
              />
            )}
            {activeTab === 'saas-admin' && esSaasAdmin && <ParametrosRentaManager />}

            {activeTab === 'mi-perfil' && (
              <MyProfile currentUser={currentUser} onSaveUser={handleSaveUser} personas={persona.minusculaPlural} />
            )}

            {activeTab === 'reservas-online' && (
              <OnlineBookingShare company={activeCompany} />
            )}

            {/* ================= 5. AGENDA Y CALENDARIO DE CITAS ================= */}
            {activeTab === 'agenda' && (
              <AgendaCalendar
                patients={filteredPatientsByCompany}
                users={users.filter(u => u.idCompania === selectedCompanyId)}
                citas={citasDeLaCompania}
                smtpConfigs={smtpConfigs}
                logs={logs}
                activeCompanyId={selectedCompanyId}
                currentUser={currentUser}
                onSaveCita={handleSaveCita}
                onCancelarCita={handleCancelarCita}
                onReprogramarCita={handleReprogramarCita}
                onTriggerNotification={handleAddNotificationLog}
                fidelidadActiva={fidelidadActiva && !esContador}
                onCitaCanjeada={recargarCitas}
                onStartConsultation={(patient, citaId) => handleStartSoapFromCalendar(patient.id, citaId)}
                calendarBlocks={calendarBlocks}
                onSaveCalendarBlock={handleSaveCalendarBlock}
                onDeleteCalendarBlock={handleDeleteCalendarBlock}
                servicios={servicios}
                facturas={facturas}
                onCrearFactura={handleCrearFactura}
                onVerificarEstadoFactura={handleVerificarEstadoFactura}
                ivaPorDefecto={activeCompany.ivaPorDefecto}
                plazoCreditoDefecto={activeCompany.plazoCreditoClientesDias}
                themeColor={activeCompany.colorPrimario}
                perfilCompania={activeCompany.perfilCompania}
                terminos={terminosEmpresa(activeCompany)}
                especialidades={especialidadesClinica}
                casos={esLegal ? casosDeLaCompania : undefined}
                citaInicial={citaDesdeCaso}
                onCitaInicialConsumida={() => setCitaDesdeCaso(null)}
              />
            )}

          </main>
        </div>
      )}
      </div>

      {/* Persistent Page Footer */}
      <footer className="mt-auto pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] px-4 bg-surface text-fg-subtle text-xs text-center border-t border-border shrink-0 print:hidden">
        <p className="font-semibold text-fg-muted">TuanisBooking © {new Date().getFullYear()}</p>
        <p className="text-xs mt-1">
          {esLegal
            ? 'Plataforma para el control integral de clientes y casos con facturación digital autorizada'
            : 'Plataforma clínica para el control integral de pacientes con facturación digital autorizada'}
        </p>
      </footer>

      </div>
    </div>
  );
}
