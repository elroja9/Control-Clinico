import React, { useState, useEffect, useRef } from 'react';
import { Patient } from '../data/mockData';
import { COSTA_RICA_PROVINCIAS } from '../data/costaRicaLocations';
import { Heart, Dumbbell, MapPin, User, Save, X, AlertCircle } from 'lucide-react';
import { notify, confirmar } from './ui/Feedback';
import { terminoPersona } from '../utils/terminoPersona';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { Field } from './ui/Field';
import { cx } from './ui/cx';
import { tipoExigeActividad, useCatalogosHacienda } from '../utils/facturacion';
import ActividadReceptorField from './ActividadReceptorField';
import { normalizarCodigoActividad } from '../utils/codigoActividad';
import { errorIdentificacion, normalizarIdentificacion } from '../utils/identificacion';

interface PatientFormProps {
  companyId: number;
  patients: Patient[];
  editingPatient: Patient | null;
  /** Resuelve { ok: true } si se guardó; si no, trae el mensaje del servidor y el formulario sigue abierto con lo digitado. */
  onSavePatient: (patient: Patient) => Promise<{ ok: boolean; error?: string; status?: number }>;
  onCancel: () => void;
  themeColor: string;
  perfilCompania?: string;
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold text-fg mb-4">
      <span className="w-8 h-8 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center [&_svg]:w-4 [&_svg]:h-4" aria-hidden="true">
        {icon}
      </span>
      {children}
    </h3>
  );
}

function CheckOption({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2.5 min-h-11 px-3 rounded-control border border-border bg-surface text-sm font-medium text-fg hover:border-border-strong transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4.5 h-4.5 shrink-0 accent-brand-solid"
      />
      {label}
    </label>
  );
}

export default function PatientForm({
  companyId,
  patients,
  editingPatient,
  onSavePatient,
  onCancel,
  perfilCompania
}: PatientFormProps) {
  // Perfil Legal: el mismo registro sirve de ficha del cliente, sin los datos clínicos.
  const esLegal = perfilCompania === 'Legal';
  const persona = terminoPersona(perfilCompania);
  // Setup fields with default or editing values
  const [nombre, setNombre] = useState('');
  // Sin valores por defecto: la fecha de nacimiento y la edad las digita quien registra
  const [fechaNac, setFechaNac] = useState('');
  const [edad, setEdad] = useState<number | null>(null);
  const [sexo, setSexo] = useState<'M' | 'F' | ''>('');
  const [ocupacion, setOcupacion] = useState('');
  const [correo, setCorreo] = useState('');
  const [situacion, setSituacion] = useState<'SOLO' | 'ACOMPAÑADO' | 'FAMILIAR'>('ACOMPAÑADO');
  const [tipoId, setTipoId] = useState<'01' | '02' | '03' | '04' | 'EXT'>('01');
  const [identificacion, setIdentificacion] = useState('');
  const [identTocada, setIdentTocada] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorServidor, setErrorServidor] = useState('');
  // Error 409 del servidor (identificación duplicada), mostrado en el campo hasta que se cambie
  const [errorIdentServidor, setErrorIdentServidor] = useState('');
  // true apenas el usuario modifica un campo (onChange burbujea hasta el <form>); la hidratación no lo marca.
  const hayCambios = useRef(false);
  const identRef = useRef<HTMLDivElement>(null);
  const enfocarIdentificacion = () => identRef.current?.querySelector('input')?.focus();
  // Un registro viejo cuya identificación y tipo no se tocaron no se marca ni se bloquea (puede traer datos
  // antiguos). Se compara normalizada, como el servidor; un tipo guardado vacío cuenta como sin cambio.
  const identSinCambios = !!editingPatient
    && (!editingPatient.tipoIdentificacion || editingPatient.tipoIdentificacion === tipoId)
    && normalizarIdentificacion(editingPatient.identificacion) === normalizarIdentificacion(identificacion);
  // Los tipos 01-04 tienen largo fijo según Hacienda; el pasaporte/extranjero (EXT) no se valida.
  const errIdent = tipoId !== 'EXT' && identificacion.trim() && !identSinCambios ? errorIdentificacion(tipoId, identificacion) : null;
  const [telefono, setTelefono] = useState('');
  const [provinciaId, setProvinciaId] = useState(1);
  const [cantonId, setCantonId] = useState(101);
  const [distritoId, setDistritoId] = useState(10101);
  const [otrasSenas, setOtrasSenas] = useState('');
  // Actividad económica del cliente (Hacienda la exige a la cédula jurídica al facturarle).
  const [codigoActividadCliente, setCodigoActividadCliente] = useState('');
  const { catalogos } = useCatalogosHacienda();
  const pideActividadCliente = tipoExigeActividad(catalogos, tipoId);

  // Medical Histories
  const [diabetes, setDiabetes] = useState(false);
  const [hipertension, setHipertension] = useState(false);
  const [gastritis, setGastritis] = useState(false);
  const [estrenimiento, setEstrenimiento] = useState(false);
  const [alergias, setAlergias] = useState('');
  const [fracturas, setFracturas] = useState('');
  const [esguinces, setEsguinces] = useState('');
  const [cirugias, setCirugias] = useState('');
  const [actividad, setActividad] = useState('');

  // Hydrate form on edit
  useEffect(() => {
    if (editingPatient) {
      setNombre(editingPatient.nombreCompleto);
      // Clientes de Facturación directa llegan sin fecha/edad: se dejan vacías para que se completen.
      setFechaNac(editingPatient.fechaNacimiento ?? '');
      setEdad(editingPatient.edad ?? null);
      setSexo(editingPatient.sexo || '');
      setOcupacion(editingPatient.ocupacion);
      setCorreo(editingPatient.correoElectronico);
      setSituacion(editingPatient.situacionVivienda);
      setTipoId(editingPatient.tipoIdentificacion);
      setIdentificacion(editingPatient.identificacion);
      setTelefono(editingPatient.telefono);
      setProvinciaId(editingPatient.provinciaId);
      setCantonId(editingPatient.cantonId);
      setDistritoId(editingPatient.distritoId);
      setOtrasSenas(editingPatient.otrasSenas);
      setCodigoActividadCliente(editingPatient.codigoActividad ?? '');
      setDiabetes(editingPatient.diabetes);
      setHipertension(editingPatient.hipertension);
      setGastritis(editingPatient.gastritis);
      setEstrenimiento(editingPatient.estrenimiento);
      setAlergias(editingPatient.alergiasAlimentarias);
      setFracturas(editingPatient.fracturas);
      setEsguinces(editingPatient.esguinces);
      setCirugias(editingPatient.cirugiasOrtopedicas);
      setActividad(editingPatient.actividadFisica);
    }
  }, [editingPatient]);

  // Compute age from birthdate
  const handleBirthdateChange = (dateStr: string) => {
    setFechaNac(dateStr);
    if (!dateStr) { setEdad(null); return; }
    try {
      // 'YYYY-MM-DD' como fecha local (new Date(dateStr) la toma en UTC y puede correr un día)
      const [y, m, d] = dateStr.split('-').map(Number);
      const birth = new Date(y, (m || 1) - 1, d || 1);
      const today = new Date();
      let ageCalculated = today.getFullYear() - birth.getFullYear();
      const monthDiff = today.getMonth() - birth.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
        ageCalculated--;
      }
      setEdad(isNaN(ageCalculated) ? null : ageCalculated);
    } catch (e) {
      // Ignore
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    if (!nombre.trim() || !identificacion.trim()) {
      notify.warning(`Complete el nombre y la identificación del ${persona.minuscula}.`);
      return;
    }
    if (errIdent) {
      setIdentTocada(true);
      enfocarIdentificacion();
      return;
    }
    if (!esLegal && (!fechaNac || edad == null)) {
      notify.warning(`Indique la fecha de nacimiento del ${persona.minuscula}.`);
      return;
    }

    if (pideActividadCliente && codigoActividadCliente && !normalizarCodigoActividad(codigoActividadCliente)) {
      notify.warning('La actividad económica debe tener el formato 8610.0.');
      return;
    }

    const patientData: Patient = {
      // id 0 = alta: el servidor asigna el real (un máx+1 local podía pisar el registro de otro)
      id: editingPatient ? editingPatient.id : 0,
      idCompania: companyId,
      nombreCompleto: nombre,
      fechaNacimiento: fechaNac,
      edad: edad,
      sexo: sexo || undefined,
      ocupacion: ocupacion,
      correoElectronico: correo,
      situacionVivienda: situacion,
      tipoIdentificacion: tipoId,
      identificacion: identificacion,
      telefono: telefono,
      provinciaId: provinciaId,
      cantonId: cantonId,
      distritoId: distritoId,
      otrasSenas: otrasSenas,
      // Sin el campo visible se conserva lo guardado (no se borra al cambiar el tipo de cédula).
      codigoActividad: pideActividadCliente ? (codigoActividadCliente || null) : (editingPatient?.codigoActividad ?? null),
      diabetes,
      hipertension,
      gastritis,
      estrenimiento,
      alergiasAlimentarias: alergias,
      fracturas,
      esguinces,
      cirugiasOrtopedicas: cirugias,
      actividadFisica: actividad
    };

    setGuardando(true);
    setErrorServidor('');
    setErrorIdentServidor('');
    try {
      const resultado = await onSavePatient(patientData);
      if (!resultado.ok) {
        const mensaje = resultado.error || 'No se pudo guardar.';
        if (resultado.status === 409) {
          // Identificación duplicada: se marca el campo (se limpia al cambiarla) y se enfoca
          setErrorIdentServidor(mensaje);
          enfocarIdentificacion();
        } else {
          setErrorServidor(mensaje);
        }
      }
    } finally {
      // Si se guardó, App cierra el formulario; si no, queda habilitado para corregir y reintentar.
      setGuardando(false);
    }
  };

  // Cascading Provincia -> Cantón -> Distrito lists for Costa Rica
  // (cantonId = provinciaId*100 + N, distritoId = cantonId*100 + N, per DB convention)
  const provinciaActual = COSTA_RICA_PROVINCIAS.find(p => parseInt(p.codigo, 10) === provinciaId);
  const cantonesDisponibles = provinciaActual ? provinciaActual.cantones : [];
  const cantonActual = cantonesDisponibles.find(c => provinciaId * 100 + parseInt(c.codigo, 10) === cantonId);
  const distritosDisponibles = cantonActual ? cantonActual.distritos : [];

  const handleProvinciaChange = (value: string) => {
    const newProvinciaId = parseInt(value, 10);
    setProvinciaId(newProvinciaId);
    const nuevaProvincia = COSTA_RICA_PROVINCIAS.find(p => parseInt(p.codigo, 10) === newProvinciaId);
    const primerCanton = nuevaProvincia?.cantones[0];
    if (primerCanton) {
      const nuevoCantonId = newProvinciaId * 100 + parseInt(primerCanton.codigo, 10);
      setCantonId(nuevoCantonId);
      const primerDistrito = primerCanton.distritos[0];
      setDistritoId(primerDistrito ? nuevoCantonId * 100 + parseInt(primerDistrito.codigo, 10) : nuevoCantonId * 100);
    }
  };

  const handleCantonChange = (value: string) => {
    const newCantonId = parseInt(value, 10);
    setCantonId(newCantonId);
    const canton = cantonesDisponibles.find(c => provinciaId * 100 + parseInt(c.codigo, 10) === newCantonId);
    const primerDistrito = canton?.distritos[0];
    setDistritoId(primerDistrito ? newCantonId * 100 + parseInt(primerDistrito.codigo, 10) : newCantonId * 100);
  };

  const handleDistritoChange = (value: string) => {
    setDistritoId(parseInt(value, 10));
  };

  const sectionDivider = 'border-t border-border pt-6';

  // Cerrar (X o Cancelar): si el usuario tocó algún campo se pide confirmación antes de descartar.
  const handleCerrar = async () => {
    if (hayCambios.current) {
      const descartar = await confirmar({
        title: '¿Descartar los cambios del expediente?',
        message: 'Lo que digitó no se ha guardado y se perderá.',
        confirmText: 'Descartar cambios',
        cancelText: 'Seguir editando',
        tone: 'warning'
      });
      if (!descartar) return;
    }
    onCancel();
  };

  return (
    <form onSubmit={handleSave} onChange={() => { hayCambios.current = true; }} className="bg-surface rounded-panel border border-border shadow-sm overflow-clip">
      {/* Encabezado */}
      <div className="px-4 sm:px-6 py-4 flex justify-between items-center gap-3 border-b border-border">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center" aria-hidden="true">
            <User className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-heading font-semibold tracking-tight text-fg">
              {esLegal
                ? (editingPatient ? 'Modificar datos del cliente' : 'Nuevo cliente')
                : (editingPatient ? 'Modificar expediente del paciente' : 'Nuevo expediente de paciente')}
            </h2>
            <p className="text-xs text-fg-muted">Los campos marcados con * son obligatorios.</p>
          </div>
        </div>
        <IconButton label="Cerrar sin guardar" icon={<X className="w-5 h-5" aria-hidden="true" />} onClick={handleCerrar} />
      </div>

      <div className="p-4 sm:p-6 space-y-6">
        {/* Sección 1: datos personales */}
        <section aria-labelledby="pf-personal">
          <SectionTitle icon={<User />}><span id="pf-personal">1. Datos personales y demográficos</span></SectionTitle>
          <div className={cx('grid grid-cols-1 gap-4', !esLegal && 'sm:grid-cols-2 lg:grid-cols-4')}>
            <Field label="Nombre completo" required>
              <Input
                type="text"
                value={nombre}
                onChange={(e: any) => setNombre(e.target.value)}
                placeholder="ej: María Delgado"
                required
              />
            </Field>
            {!esLegal && (<>
              <Field label="Fecha de nacimiento" required>
                <Input
                  type="date"
                  className="px-2.5!"
                  value={fechaNac}
                  required
                  onChange={(e: any) => handleBirthdateChange(e.target.value)}
                />
              </Field>
              <Field label="Edad calculada">
                <Input type="number" value={edad ?? ''} disabled readOnly className="font-semibold" />
              </Field>
              <Field label="Sexo">
                <Select
                  value={sexo}
                  onChange={(e: any) => setSexo(e.target.value as 'M' | 'F' | '')}
                >
                  <option value="">Sin especificar</option>
                  <option value="M">Masculino</option>
                  <option value="F">Femenino</option>
                </Select>
              </Field>
            </>)}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            <Field
              label="Tipo de cédula (Hacienda)"
              hint={tipoId === 'EXT' ? 'Sin identificación costarricense: se le emitirá Tiquete Electrónico (o factúrele a un tercero). No se le puede vender a crédito.' : undefined}
            >
              <Select
                value={tipoId}
                onChange={(e: any) => setTipoId(e.target.value as any)}
              >
                <option value="01">Cédula Física (01)</option>
                <option value="02">Cédula Jurídica (02)</option>
                <option value="03">DIMEX Extranjero (03)</option>
                <option value="04">NITE Especial (04)</option>
                <option value="EXT">Pasaporte / Extranjero (EXT)</option>
              </Select>
            </Field>
            <div ref={identRef} className="min-w-0">
              <Field label="Número de identificación" required error={errorIdentServidor || (identTocada ? errIdent : null)}>
                <Input
                  type="text"
                  value={identificacion}
                  onChange={(e: any) => { setIdentificacion(e.target.value); setErrorIdentServidor(''); }}
                  onBlur={() => setIdentTocada(true)}
                  placeholder="ej: 1-1234-5678"
                  required
                />
              </Field>
            </div>
            {pideActividadCliente && (
              <ActividadReceptorField
                id="pf-actividad-economica"
                tipoIdentificacion={tipoId}
                identificacion={identificacion}
                value={codigoActividadCliente}
                onChange={setCodigoActividadCliente}
                label="Actividad económica (formato 8610.0, para facturarle)"
              />
            )}
            <Field label="Teléfono móvil (Costa Rica)">
              <Input
                type="text"
                inputMode="tel"
                value={telefono}
                onChange={(e: any) => setTelefono(e.target.value)}
                placeholder="ej: 8888-9999"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            <Field label="Ocupación / Profesión">
              <Input
                type="text"
                value={ocupacion}
                onChange={(e: any) => setOcupacion(e.target.value)}
                placeholder="ej: Ingeniera, Docente..."
              />
            </Field>
            <Field label="Correo electrónico">
              <Input
                type="email"
                value={correo}
                onChange={(e: any) => setCorreo(e.target.value)}
                placeholder={`ej: ${persona.minuscula}@correo.com`}
              />
            </Field>
            {!esLegal && (
              <Field label="Núcleo familiar">
                <Select
                  value={situacion}
                  onChange={(e: any) => setSituacion(e.target.value as any)}
                >
                  <option value="SOLO">Vive Solo(a)</option>
                  <option value="ACOMPAÑADO">Acompañado / Pareja</option>
                  <option value="FAMILIAR">Con Familia Directa</option>
                </Select>
              </Field>
            )}
          </div>
        </section>

        {/* Sección 2: dirección */}
        <section aria-labelledby="pf-direccion" className={sectionDivider}>
          <SectionTitle icon={<MapPin />}><span id="pf-direccion">2. Dirección de residencia (Costa Rica)</span></SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Provincia">
              <Select
                value={provinciaId}
                onChange={(e: any) => handleProvinciaChange(e.target.value)}
              >
                {COSTA_RICA_PROVINCIAS.map(p => (
                  <option key={p.codigo} value={parseInt(p.codigo, 10)}>{p.nombre}</option>
                ))}
              </Select>
            </Field>
            <Field label="Cantón">
              <Select
                value={cantonId}
                onChange={(e: any) => handleCantonChange(e.target.value)}
              >
                {cantonesDisponibles.map(c => (
                  <option key={c.codigo} value={provinciaId * 100 + parseInt(c.codigo, 10)}>{c.nombre}</option>
                ))}
              </Select>
            </Field>
            <Field label="Distrito">
              <Select
                value={distritoId}
                onChange={(e: any) => handleDistritoChange(e.target.value)}
              >
                {distritosDisponibles.map(d => (
                  <option key={d.codigo} value={cantonId * 100 + parseInt(d.codigo, 10)}>{d.nombre}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="mt-4">
            <Field label="Otras señas / dirección exacta">
              <Input
                type="text"
                value={otrasSenas}
                onChange={(e: any) => setOtrasSenas(e.target.value)}
                placeholder="ej: Del Banco Nacional 150 metros norte, casa amarilla con rejas."
              />
            </Field>
          </div>
        </section>

        {!esLegal && (<>
          {/* Sección 3: antecedentes (nutrición) */}
          <section aria-labelledby="pf-nutricion" className={sectionDivider}>
            <SectionTitle icon={<Heart />}><span id="pf-nutricion">3. Historial de nutrición y patologías</span></SectionTitle>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              <CheckOption label="Diabetes" checked={diabetes} onChange={setDiabetes} />
              <CheckOption label="Hipertensión" checked={hipertension} onChange={setHipertension} />
              <CheckOption label="Gastritis / Reflujo" checked={gastritis} onChange={setGastritis} />
              <CheckOption label="Estreñimiento" checked={estrenimiento} onChange={setEstrenimiento} />
            </div>
            <Field label="Alergias o intolerancias alimentarias">
              <Input
                type="text"
                value={alergias}
                onChange={(e: any) => setAlergias(e.target.value)}
                placeholder="ej: Intolerancia al gluten, lactosa, etc."
              />
            </Field>
          </section>

          {/* Sección 4: antecedentes (fisioterapia) */}
          <section aria-labelledby="pf-fisio" className={sectionDivider}>
            <SectionTitle icon={<Dumbbell />}><span id="pf-fisio">4. Antecedentes físicos y lesionales (Kinesiología)</span></SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Historial de fracturas">
                <Input
                  type="text"
                  value={fracturas}
                  onChange={(e: any) => setFracturas(e.target.value)}
                  placeholder="ej: Fractura de tobillo derecho en 2021"
                />
              </Field>
              <Field label="Historial de esguinces / luxaciones">
                <Input
                  type="text"
                  value={esguinces}
                  onChange={(e: any) => setEsguinces(e.target.value)}
                  placeholder="ej: Esguince cervical por choque menor en 2024"
                />
              </Field>
              <Field label="Cirugías ortopédicas previas">
                <Input
                  type="text"
                  value={cirugias}
                  onChange={(e: any) => setCirugias(e.target.value)}
                  placeholder="ej: Reemplazo parcial de rodilla (2023)"
                />
              </Field>
              <Field label="Deportes o actividad física actual">
                <Input
                  type="text"
                  value={actividad}
                  onChange={(e: any) => setActividad(e.target.value)}
                  placeholder="ej: Natación 2 veces por semana, caminatas"
                />
              </Field>
            </div>
          </section>
        </>)}
      </div>

      {errorServidor && (
        <div role="alert" className="mx-4 sm:mx-6 mb-4 p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{errorServidor}</span>
        </div>
      )}

      {/* Barra de acciones */}
      {/* Móvil: acción primaria a ancho completo arriba y Cancelar debajo, sobre la barra de inicio de iOS */}
      <div className="sticky bottom-0 z-10 px-4 sm:px-6 pt-3 sm:pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] bg-surface/95 backdrop-blur-sm border-t border-border flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end gap-2">
        <Button variant="secondary" onClick={handleCerrar}>Cancelar</Button>
        <Button type="submit" loading={guardando} icon={<Save className="w-4 h-4" aria-hidden="true" />}>
          {esLegal ? 'Guardar cliente' : 'Guardar expediente'}
        </Button>
      </div>
    </form>
  );
}
