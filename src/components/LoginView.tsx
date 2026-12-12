import React, { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Company, User, DEFAULT_HORARIO_ATENCION, PerfilCompania } from '../data/mockData';
import { Building, Key, User as UserIcon, Shield, Sparkles, AlertCircle, ArrowRight, ArrowLeft, Clipboard, CheckCircle2, Eye, EyeOff, CalendarCheck, FileText, ShieldCheck } from 'lucide-react';
import { Button } from './ui/Button';
import { Card, CardBody } from './ui/Card';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { SegmentedControl } from './ui/SegmentedControl';
import { TIPOS_IDENTIFICACION, errorIdentificacion, soloDigitosIdentificacion, type TipoIdentificacion } from '../utils/identificacion';
import { errorDatosFiscalesAlta } from '../utils/datosFiscales';
import { COSTA_RICA_PROVINCIAS } from '../data/costaRicaLocations';
import ActividadEmpresaField from './ActividadEmpresaField';

/** Banderas que el servidor calcula para la sesión (login y GET /api/me). */
export interface BanderasSesion {
  esSaasAdmin: boolean;
  esCompaniaPlataforma: boolean;
  /** Módulos efectivos del usuario; ausente si el servidor es anterior a los roles por empresa. */
  modulos?: string[] | null;
}

interface LoginViewProps {
  onLoginSuccess: (user: User, company: Company | undefined, banderas: BanderasSesion) => void;
  onRegisterCompany: (company: Company, adminUser: User) => Promise<{ ok: boolean; error?: string }>;
}

const BENEFICIOS: { icon: typeof CalendarCheck; titulo: string; texto: string }[] = [
  { icon: CalendarCheck, titulo: 'Agenda y reservas en línea', texto: 'Citas, bloqueos y recordatorios en un solo calendario.' },
  { icon: FileText, titulo: 'Expedientes y facturación', texto: 'Historia clínica y comprobantes electrónicos de Hacienda.' },
  { icon: ShieldCheck, titulo: 'Seguro y por clínica', texto: 'Cada centro con su marca, su equipo y sus datos separados.' }
];

// Marca visual de la pantalla de acceso: sin clínica activa se usa el teal/esmeralda clínico por defecto
const panelStyle: CSSProperties = {
  backgroundImage:
    'radial-gradient(60% 50% at 85% 0%, color-mix(in oklab, var(--brand) 55%, white) 0%, transparent 70%), linear-gradient(155deg, color-mix(in oklab, var(--brand) 70%, black) 0%, color-mix(in oklab, var(--brand) 88%, black) 100%)'
};

function Alert({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  const error = tone === 'error';
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={`p-3.5 rounded-control border text-sm flex items-start gap-2.5 ${error ? 'bg-danger-soft border-danger/25 text-danger' : 'bg-success-soft border-success/25 text-success'}`}
    >
      {error ? <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </div>
  );
}

export default function LoginView({
  onLoginSuccess,
  onRegisterCompany
}: LoginViewProps) {
  const [view, setView] = useState<'login' | 'register' | 'pendiente' | 'olvide'>('login');

  // Login states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Forgot-password states
  const [forgotUsuario, setForgotUsuario] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotOk, setForgotOk] = useState(false);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  // Register Company states
  const [compName, setCompName] = useState('');
  const [compRazon, setCompRazon] = useState('');
  const [compTipoId, setCompTipoId] = useState<TipoIdentificacion>('02');
  const [compIdent, setCompIdent] = useState('');
  const [compIdentTocada, setCompIdentTocada] = useState(false);
  const [compActividad, setCompActividad] = useState('');
  const [compProvincia, setCompProvincia] = useState('');
  const [compCanton, setCompCanton] = useState('');
  const [compDistrito, setCompDistrito] = useState('');
  const [compOtrasSenas, setCompOtrasSenas] = useState('');
  const [compCorreo, setCompCorreo] = useState('');
  const [compPerfil, setCompPerfil] = useState<PerfilCompania>('Ambas');
  const [compColor, setCompColor] = useState('#0f766e');

  // Register Admin states
  const [adminNombre, setAdminNombre] = useState('');
  const [adminUser, setAdminUser] = useState('');
  const [adminCorreo, setAdminCorreo] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [registerError, setRegisterError] = useState('');
  const [registerSubmitting, setRegisterSubmitting] = useState(false);

  // Solicitud de desbloqueo (usuario bloqueado por un administrador)
  const [loginBloqueado, setLoginBloqueado] = useState(false);
  const [desbloqueoSubmitting, setDesbloqueoSubmitting] = useState(false);
  const [desbloqueoMensaje, setDesbloqueoMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const desbloqueoEnCurso = useRef(false);

  /** Envía la solicitud de desbloqueo; el servidor responde un mensaje genérico. */
  const solicitarDesbloqueo = async (usuario: string, mostrar: (ok: boolean, texto: string) => void) => {
    if (desbloqueoEnCurso.current) return;
    if (!usuario.trim()) {
      mostrar(false, 'Escriba su usuario o correo para solicitar el desbloqueo.');
      return;
    }
    desbloqueoEnCurso.current = true;
    setDesbloqueoSubmitting(true);
    try {
      const res = await fetch('/api/solicitar-desbloqueo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: usuario.trim() })
      });
      const data = await res.json().catch(() => ({}));
      mostrar(res.ok, res.ok ? (data.message || 'Solicitud enviada.') : (data.error || 'No se pudo procesar la solicitud.'));
    } catch {
      mostrar(false, 'No se pudo conectar con el servidor. Intente de nuevo.');
    } finally {
      desbloqueoEnCurso.current = false;
      setDesbloqueoSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginBloqueado(false);
    setDesbloqueoMensaje(null);
    setLoginSubmitting(true);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: username.trim(), password })
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'No se pudo iniciar sesión.');
        setLoginBloqueado(data.codigo === 'USUARIO_BLOQUEADO');
        return;
      }
      onLoginSuccess(data.user, data.company, { esSaasAdmin: !!data.esSaasAdmin, esCompaniaPlataforma: !!data.esCompaniaPlataforma, modulos: Array.isArray(data.modulos) ? data.modulos : null });
    } catch (err: any) {
      setLoginError('No se pudo conectar con el servidor. Intente de nuevo.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage('');
    if (!forgotUsuario.trim()) return;
    setForgotSubmitting(true);
    try {
      const res = await fetch('/api/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: forgotUsuario.trim() })
      });
      const data = await res.json();
      setForgotOk(res.ok);
      setForgotMessage(res.ok ? data.message : (data.error || 'No se pudo procesar la solicitud.'));
    } catch (err: any) {
      setForgotOk(false);
      setForgotMessage('No se pudo conectar con el servidor. Intente de nuevo.');
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError('');

    if (!compName || !compRazon || !compIdent || !compCorreo || !adminNombre || !adminUser || !adminCorreo || !adminPass) {
      setRegisterError('Por favor complete todos los campos obligatorios.');
      return;
    }
    // Mismas reglas que el servidor: con estos datos se factura la suscripción.
    const problemaFiscal = errorDatosFiscalesAlta({
      tipoIdentificacion: compTipoId, identificacion: compIdent, razonSocial: compRazon, correoEmisor: compCorreo,
      provincia: compProvincia, canton: compCanton, distrito: compDistrito
    });
    if (problemaFiscal) {
      setCompIdentTocada(true);
      setRegisterError(problemaFiscal);
      return;
    }

    setRegisterSubmitting(true);
    try {
      // id: 0 (falso) le indica al servidor que es un registro nuevo — el id real lo asigna
      // la base de datos al insertar, en vez de adivinarlo aquí sin conocer el resto de
      // empresas ya registradas (que ya no se cargan en esta vista sin haber iniciado sesión).
      const newCompany: Company = {
        id: 0,
        nombreComercial: compName,
        razonSocial: compRazon.trim(),
        tipoIdentificacion: compTipoId,
        identificacion: soloDigitosIdentificacion(compIdent),
        correoEmisor: compCorreo.trim(),
        // IVA, logo, actividad económica y confirmación de citas por perfil viven en la tabla
        // perfiles_compania: el servidor los toma de ahí al dar de alta. Estos valores vacíos
        // solo indican "usar el del perfil" (ivaPorDefecto es null aunque el tipo diga number).
        // La actividad solo se envía si la persona la indicó o la eligió en Hacienda.
        ivaPorDefecto: null as unknown as number,
        colorPrimario: compColor,
        colorSidebar: compColor === '#0f766e' ? '#115e59' : compColor,
        logoUrl: '',
        actividadEconomica: compActividad.trim(),
        perfilCompania: compPerfil,
        estadoSaas: 'PENDIENTE',
        maxUsuarios: 5,
        montoMensual: null,
        proximoVencimiento: null,
        horarioAtencion: DEFAULT_HORARIO_ATENCION,
        requiereConfirmacionCitas: false,
        regimenSimplificado: false,
        provincia: compProvincia,
        canton: compCanton,
        distrito: compDistrito,
        otrasSenas: compOtrasSenas.trim()
      };

      const newAdminUser: User = {
        id: 0,
        idCompania: 0, // se reemplaza por el id real de newCompany una vez creada (ver onRegisterCompany)
        nombre: adminNombre,
        usuario: adminUser,
        correo: adminCorreo,
        contrasena: adminPass,
        rol: 'Administrador',
        activo: true,
        ubicacionDireccion: null,
        ubicacionLat: null,
        ubicacionLng: null,
        maxTiempoTrasladoMinutos: 45
      };

      const result = await onRegisterCompany(newCompany, newAdminUser);
      if (!result.ok) {
        setRegisterError(result.error || 'No se pudo completar el registro. Intente de nuevo.');
        return;
      }
      setView('pendiente');
    } finally {
      setRegisterSubmitting(false);
    }
  };

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword(v => !v)}
      className="w-11 h-11 flex items-center justify-center text-fg-subtle hover:text-fg rounded-r-control transition-colors"
      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      aria-pressed={showPassword}
    >
      {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
    </button>
  );

  return (
    <div className="min-h-screen bg-bg font-sans text-fg lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">

      {/* Panel de marca (solo lg+) */}
      <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between p-12 xl:p-16 text-white" style={panelStyle}>
        <div className="flex items-center gap-3">
          <img src="/logo-tuanis-192.webp" alt="" width={48} height={48} className="w-12 h-12 rounded-card bg-white/10 p-1" />
          <span className="text-xl font-semibold tracking-tight">TuanisBooking</span>
        </div>

        <div className="max-w-md">
          <h2 className="text-display font-semibold tracking-tight">Toda su clínica, en un solo lugar.</h2>
          <p className="mt-3 text-base text-white/85">
            Agenda, expedientes clínicos y facturación electrónica para clínicas y centros de bienestar en Costa Rica.
          </p>
          <ul className="mt-10 space-y-5">
            {BENEFICIOS.map(({ icon: Icon, titulo, texto }) => (
              <li key={titulo} className="flex items-start gap-3.5">
                <span className="w-10 h-10 shrink-0 rounded-control bg-white/15 flex items-center justify-center" aria-hidden="true">
                  <Icon className="w-5 h-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{titulo}</p>
                  <p className="text-sm text-white/80">{texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-white/75">TuanisBooking © {new Date().getFullYear()}</p>
      </aside>

      {/* Formulario */}
      {/* pt-safe/pb-safe/px-safe: en la PWA de iOS el formulario no queda bajo el notch ni la barra de inicio */}
      <main className="flex flex-col justify-center items-center px-safe sm:px-8 pt-safe pb-safe">
        <div className="w-full max-w-xl py-8">

          {/* Marca compacta en móvil */}
          <div className="lg:hidden text-center mb-6">
            <img src="/logo-tuanis-192.webp" alt="" width={64} height={64} className="w-16 h-16 mx-auto mb-3" />
            <h1 className="text-title font-semibold tracking-tight">TuanisBooking</h1>
            <p className="text-sm text-fg-muted mt-1.5 max-w-sm mx-auto">
              Agenda, expedientes clínicos y facturación electrónica para clínicas y centros de bienestar en Costa Rica.
            </p>
          </div>

          <Card className="shadow-md">
            <CardBody className="sm:p-8">
              {/* En lg+ el h1 vive aquí; en móvil lo lleva la marca compacta */}
              <h1 className="sr-only lg:not-sr-only lg:text-title lg:font-semibold lg:tracking-tight lg:mb-1">
                {view === 'register' ? (compPerfil === 'Legal' ? 'Registre su despacho' : 'Registre su clínica') : view === 'olvide' ? 'Restablecer contraseña' : view === 'pendiente' ? 'Registro recibido' : 'Bienvenido de nuevo'}
              </h1>
              <p className="hidden lg:block text-sm text-fg-muted mb-6">
                {view === 'register'
                  ? 'Cree la cuenta de su empresa y su usuario administrador.'
                  : view === 'login'
                  ? 'Ingrese sus credenciales para continuar.'
                  : ''}
              </p>

              {view === 'pendiente' ? (
                <div className="text-center py-6 space-y-4" role="status">
                  <div className="inline-flex p-3.5 rounded-card bg-warning-soft border border-warning/20 text-warning">
                    <Clipboard className="w-8 h-8" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-heading font-semibold">Registro recibido</h2>
                    <p className="text-sm text-fg-muted mt-2 max-w-sm mx-auto">
                      Tu empresa fue registrada correctamente y está pendiente de aprobación.
                      Te contactaremos pronto para activar tu cuenta.
                    </p>
                  </div>
                  <Button
                    size="lg"
                    fullWidth
                    onClick={() => { setView('login'); setUsername(''); setPassword(''); }}
                  >
                    Volver al inicio de sesión
                  </Button>
                </div>
              ) : (
                <>
                  {/* Cambio entre iniciar sesión y registrar */}
                  {view !== 'olvide' && (
                    <SegmentedControl
                      ariaLabel="Elegir acción"
                      value={view}
                      onChange={(v) => {
                        if (v === 'register') { setView('register'); setRegisterError(''); }
                        else { setView('login'); setLoginError(''); }
                      }}
                      options={[
                        { value: 'login', label: 'Iniciar sesión' },
                        { value: 'register', label: 'Registrar empresa' }
                      ]}
                      className="mb-6"
                    />
                  )}

                  {/* 1. LOGIN */}
                  {view === 'login' && (
                    <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate={false}>
                      {loginError && <Alert tone="error">{loginError}</Alert>}
                      {loginBloqueado && (
                        <div className="space-y-3">
                          <Button
                            type="button"
                            variant="outline"
                            fullWidth
                            className="min-h-11"
                            loading={desbloqueoSubmitting}
                            disabled={desbloqueoSubmitting}
                            onClick={() => solicitarDesbloqueo(username, (ok, texto) => setDesbloqueoMensaje({ ok, texto }))}
                          >
                            Solicitar desbloqueo
                          </Button>
                          {desbloqueoMensaje && <Alert tone={desbloqueoMensaje.ok ? 'success' : 'error'}>{desbloqueoMensaje.texto}</Alert>}
                        </div>
                      )}

                      <Field label="Usuario">
                        {(p) => (
                          <Input
                            {...p}
                            type="text"
                            required
                            autoFocus
                            autoComplete="username"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="ej: admin_escazu"
                            leadingIcon={<UserIcon />}
                            invalid={!!loginError}
                            aria-invalid={!!loginError}
                          />
                        )}
                      </Field>

                      <Field
                        label="Contraseña"
                        labelAction={
                          <button
                            type="button"
                            onClick={() => { setView('olvide'); setForgotMessage(''); setForgotUsuario(username); }}
                            className="min-h-10 -my-2.5 px-1 text-xs font-medium text-brand-ink hover:underline underline-offset-2"
                          >
                            ¿Olvidó su contraseña?
                          </button>
                        }
                      >
                        {(p) => (
                          <Input
                            {...p}
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••"
                            leadingIcon={<Key />}
                            trailing={passwordToggle}
                            invalid={!!loginError}
                            aria-invalid={!!loginError}
                          />
                        )}
                      </Field>

                      <Button
                        type="submit"
                        size="lg"
                        fullWidth
                        loading={loginSubmitting}
                        disabled={loginSubmitting}
                      >
                        {loginSubmitting ? 'Ingresando…' : 'Iniciar sesión'}
                        {!loginSubmitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                      </Button>
                    </form>
                  )}

                  {/* 3. OLVIDÉ MI CONTRASEÑA */}
                  {view === 'olvide' && (
                    <div className="space-y-4">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-2"
                        icon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
                        onClick={() => { setView('login'); setForgotMessage(''); }}
                      >
                        Volver al inicio de sesión
                      </Button>
                      <div>
                        <h2 className="text-heading font-semibold">Restablecer contraseña</h2>
                        <p className="text-sm text-fg-muted mt-1.5">
                          Indique su usuario o correo. Si la cuenta existe, enviaremos una contraseña temporal al correo registrado.
                        </p>
                        <p className="text-sm text-fg-muted mt-1.5">
                          Si no la ve en unos minutos, revise también las carpetas de Spam y Promociones.
                        </p>
                        <p className="text-sm text-fg-muted mt-1.5">
                          Si solicita varias, use siempre la del correo más reciente.
                        </p>
                      </div>

                      {forgotMessage && <Alert tone={forgotOk ? 'success' : 'error'}>{forgotMessage}</Alert>}

                      <form onSubmit={handleForgotSubmit} className="space-y-4">
                        <Field label="Usuario o correo">
                          {(p) => (
                            <Input
                              {...p}
                              type="text"
                              required
                              autoFocus
                              autoComplete="username"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              value={forgotUsuario}
                              onChange={(e) => setForgotUsuario(e.target.value)}
                              placeholder="ej: admin_escazu"
                              leadingIcon={<UserIcon />}
                            />
                          )}
                        </Field>
                        <Button type="submit" size="lg" fullWidth loading={forgotSubmitting}>
                          {forgotSubmitting ? 'Enviando…' : 'Enviar contraseña temporal'}
                        </Button>
                      </form>

                      <div className="pt-4 border-t border-border space-y-2">
                        <Button
                          type="button"
                          variant="outline"
                          fullWidth
                          className="min-h-11"
                          loading={desbloqueoSubmitting}
                          disabled={desbloqueoSubmitting || forgotSubmitting}
                          onClick={() => solicitarDesbloqueo(forgotUsuario, (ok, texto) => { setForgotOk(ok); setForgotMessage(texto); })}
                        >
                          ¿Su usuario está bloqueado? Solicitar desbloqueo
                        </Button>
                        <p className="text-xs text-fg-muted">
                          Un usuario bloqueado no recibe contraseña temporal; un administrador debe desbloquearlo.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* 2. REGISTRO DE EMPRESA */}
                  {view === 'register' && (
                    <form onSubmit={handleRegisterSubmit} className="space-y-6">
                      <p className="text-xs text-fg-muted">Los campos marcados con <span className="text-danger font-semibold">*</span> son obligatorios.</p>

                      {/* A. Datos de la empresa */}
                      <fieldset className="space-y-4">
                        <legend className="flex items-center gap-1.5 text-xs font-semibold text-brand-ink uppercase tracking-widest mb-4">
                          <Building className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{compPerfil === 'Legal' ? 'Información del despacho' : 'Información de la clínica / empresa'}</span>
                        </legend>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Nombre comercial" required>
                            {(p) => <Input {...p} type="text" required autoComplete="organization" value={compName} onChange={(e) => setCompName(e.target.value)} placeholder={compPerfil === 'Legal' ? 'ej: Bufete Rojas y Asociados' : 'ej: Clínica FisioMas'} />}
                          </Field>
                          <Field label={compTipoId === '01' ? 'Nombre completo (como en la cédula)' : 'Razón social'} required>
                            {(p) => <Input {...p} type="text" required value={compRazon} onChange={(e) => setCompRazon(e.target.value)} placeholder="ej: Rehab S.A." />}
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Tipo de identificación" required>
                            {(p) => (
                              <Select {...p} value={compTipoId} onChange={(e) => setCompTipoId(e.target.value as TipoIdentificacion)}>
                                {TIPOS_IDENTIFICACION.map(t => <option key={t.codigo} value={t.codigo}>{t.etiqueta}</option>)}
                              </Select>
                            )}
                          </Field>
                          <Field
                            label="Número de identificación"
                            required
                            hint={TIPOS_IDENTIFICACION.find(t => t.codigo === compTipoId)?.ayuda}
                            error={compIdentTocada && compIdent ? errorIdentificacion(compTipoId, compIdent) ?? undefined : undefined}
                          >
                            {(p) => <Input {...p} type="text" required inputMode="numeric" value={compIdent} onChange={(e) => setCompIdent(e.target.value)} onBlur={() => setCompIdentTocada(true)} placeholder={compTipoId === '02' ? 'ej: 3-101-345678' : 'solo números'} />}
                          </Field>
                        </div>

                        <ActividadEmpresaField
                          id="registro-actividad"
                          label="Actividad económica (opcional)"
                          hint="Si la deja vacía se usa la del perfil elegido; puede cambiarla después."
                          tipoIdentificacion={compTipoId}
                          identificacion={compIdent}
                          value={compActividad}
                          onChange={setCompActividad}
                          razonSocial={compRazon}
                          onUsarNombre={setCompRazon}
                          publico
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <Field label="Provincia" required>
                            {(p) => (
                              <Select {...p} value={compProvincia} onChange={(e) => { setCompProvincia(e.target.value); setCompCanton(''); setCompDistrito(''); }}>
                                <option value="">Seleccione…</option>
                                {COSTA_RICA_PROVINCIAS.map(pr => <option key={pr.codigo} value={pr.codigo}>{pr.nombre}</option>)}
                              </Select>
                            )}
                          </Field>
                          <Field label="Cantón" required>
                            {(p) => (
                              <Select {...p} value={compCanton} disabled={!compProvincia} onChange={(e) => { setCompCanton(e.target.value); setCompDistrito(''); }}>
                                <option value="">Seleccione…</option>
                                {(COSTA_RICA_PROVINCIAS.find(pr => pr.codigo === compProvincia)?.cantones ?? []).map(c => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
                              </Select>
                            )}
                          </Field>
                          <Field label="Distrito" required>
                            {(p) => (
                              <Select {...p} value={compDistrito} disabled={!compCanton} onChange={(e) => setCompDistrito(e.target.value)}>
                                <option value="">Seleccione…</option>
                                {(COSTA_RICA_PROVINCIAS.find(pr => pr.codigo === compProvincia)?.cantones.find(c => c.codigo === compCanton)?.distritos ?? []).map(d => <option key={d.codigo} value={d.codigo}>{d.nombre}</option>)}
                              </Select>
                            )}
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Correo emisor de facturas" required>
                            {(p) => <Input {...p} type="email" required autoComplete="email" value={compCorreo} onChange={(e) => setCompCorreo(e.target.value)} placeholder={compPerfil === 'Legal' ? 'ej: facturacion@despacho.com' : 'ej: facturacion@clinica.com'} />}
                          </Field>
                          <Field label="Otras señas" hint="Hacienda la exige para facturar; puede completarla después.">
                            {(p) => <Input {...p} type="text" maxLength={250} autoComplete="street-address" value={compOtrasSenas} onChange={(e) => setCompOtrasSenas(e.target.value)} placeholder="ej: 200 m norte del parque central" />}
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Tipo de servicios" required>
                            {(p) => (
                              <Select {...p} value={compPerfil} onChange={(e) => setCompPerfil(e.target.value as PerfilCompania)}>
                                <option value="Ambas">Fisioterapia y nutrición</option>
                                <option value="Fisioterapia">Solo fisioterapia</option>
                                <option value="Nutrición">Solo nutrición</option>
                                <option value="Spa">Spa / bienestar (sauna, cold plunge, masajes…)</option>
                                <option value="Legal">Despacho de abogados</option>
                              </Select>
                            )}
                          </Field>
                          <Field label="Color de la marca" required>
                            {(p) => (
                              <div className="flex gap-2">
                                <input
                                  type="color"
                                  value={compColor}
                                  onChange={(e) => setCompColor(e.target.value)}
                                  aria-label="Elegir un color personalizado"
                                  className="w-11 h-11 shrink-0 rounded-control bg-surface border border-border-strong p-1"
                                />
                                <Select {...p} value={compColor} onChange={(e) => setCompColor(e.target.value)} wrapperClassName="flex-1 min-w-0">
                                  <option value="#0f766e">Verde azulado</option>
                                  <option value="#d97706">Ámbar</option>
                                  <option value="#2563eb">{compPerfil === 'Legal' ? 'Azul' : 'Azul clínico'}</option>
                                  <option value="#9333ea">Púrpura</option>
                                  {!['#0f766e', '#d97706', '#2563eb', '#9333ea'].includes(compColor) && (
                                    <option value={compColor}>Personalizado ({compColor})</option>
                                  )}
                                </Select>
                              </div>
                            )}
                          </Field>
                        </div>
                      </fieldset>

                      {/* B. Usuario administrador */}
                      <fieldset className="space-y-4 pt-6 border-t border-border">
                        <legend className="flex items-center gap-1.5 text-xs font-semibold text-brand-ink uppercase tracking-widest mb-4 pt-6">
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Usuario administrador</span>
                        </legend>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Nombre completo" required>
                            {(p) => <Input {...p} type="text" required autoComplete="name" value={adminNombre} onChange={(e) => setAdminNombre(e.target.value)} placeholder={compPerfil === 'Legal' ? 'ej: Lic. Sofía Blanco' : 'ej: Dra. Sofía Blanco'} />}
                          </Field>
                          <Field label="Correo profesional" required>
                            {(p) => <Input {...p} type="email" required autoComplete="email" value={adminCorreo} onChange={(e) => setAdminCorreo(e.target.value)} placeholder={compPerfil === 'Legal' ? 'ej: s.blanco@despacho.com' : 'ej: s.blanco@clinica.com'} />}
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field label="Nombre de usuario" required>
                            {(p) => (
                              <Input
                                {...p}
                                type="text"
                                required
                                autoComplete="username"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                value={adminUser}
                                onChange={(e) => setAdminUser(e.target.value)}
                                placeholder="ej: s_blanco"
                              />
                            )}
                          </Field>
                          <Field label="Contraseña" required>
                            {(p) => (
                              <Input
                                {...p}
                                type={showPassword ? 'text' : 'password'}
                                required
                                autoComplete="new-password"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                value={adminPass}
                                onChange={(e) => setAdminPass(e.target.value)}
                                placeholder="Contraseña segura"
                                trailing={passwordToggle}
                              />
                            )}
                          </Field>
                        </div>
                      </fieldset>

                      {registerError && <Alert tone="error">{registerError}</Alert>}

                      <Button
                        type="submit"
                        size="lg"
                        fullWidth
                        loading={registerSubmitting}
                        icon={!registerSubmitting ? <Sparkles className="w-4 h-4" aria-hidden="true" /> : undefined}
                      >
                        {registerSubmitting ? 'Registrando…' : 'Registrar empresa y cuenta'}
                      </Button>
                    </form>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </main>
    </div>
  );
}
