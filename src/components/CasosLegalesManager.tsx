import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Archive, CalendarPlus, Edit, FolderOpen, Mail, Plus, Receipt, Save, Search, Trash2, X } from 'lucide-react';
import { ActuacionCaso, Cita, CasoLegal, DocumentoCaso, Factura, NotificationLog, Patient } from '../data/mockData';
import { notify, confirmar } from './ui/Feedback';
import { fechaCR, sumarDiasCR } from '../utils/fechaCR';
import { Badge, BadgeTone } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { EmptyState } from './ui/EmptyState';
import { IconButton } from './ui/IconButton';
import { controlBase } from './ui/Input';
import { SegmentedControl } from './ui/SegmentedControl';
import { Select } from './ui/Select';
import SelectorPersona from './SelectorPersona';

interface CasosLegalesManagerProps {
  casos: CasoLegal[];
  clientes: Patient[];
  themeColor: string;
  idClienteFiltro: number | null;
  onQuitarFiltroCliente: () => void;
  onCasoGuardado: (caso: CasoLegal) => void;
  onCasoEliminado: (id: number) => void;
  onNotificacion: (log: NotificationLog) => void;
  facturas?: Factura[];
  /** Caso que se abre al entrar (ej: desde el dashboard). */
  idCasoInicial?: number | null;
  onCasoInicialConsumido?: () => void;
  citas: Cita[];
  onFacturarCaso: (caso: CasoLegal) => void;
  onAgendarCaso: (caso: CasoLegal) => void;
  formatoMoneda?: (n: number) => string;
}

type BorradorCaso = Omit<CasoLegal, 'id' | 'idCompania' | 'documentos' | 'ultimoRecordatorioEn' | 'creadoEn' | 'actuaciones' | 'resumen'> & { id?: number };
type BorradorDocumento = { id?: number; nombre: string; folio: string; fechaLimite: string; notas: string; estado: DocumentoCaso['estado']; fechaRecibido?: string | null };
type BorradorActuacion = { id?: number; tipo: ActuacionCaso['tipo']; fecha: string; hora: string; descripcion: string; cumplida: boolean };

const casoVacio = (idPaciente: number): BorradorCaso => ({
  idPaciente, numeroExpediente: '', titulo: '', materia: '', estado: 'ABIERTO', ubicacionFisica: '', recordatorioCadaDias: 0, notas: '',
  juzgado: '', contraparte: '', honorariosPactados: null, modalidadHonorarios: null, honorariosIncluyenIva: true
});

interface ModalidadHonorarios { codigo: string; nombre: string; descripcion: string; calculo: 'MONTO' | 'CONSULTA' | 'SIN_COBRO'; orden: number }
const documentoVacio = (): BorradorDocumento => ({ nombre: '', folio: '', fechaLimite: '', notas: '', estado: 'PENDIENTE' });
const actuacionVacia = (fecha: string): BorradorActuacion => ({ tipo: 'ACTUACION', fecha, hora: '', descripcion: '', cumplida: false });

const formatoCRC = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC' });

const TIPO_ACTUACION: Record<ActuacionCaso['tipo'], string> = { ACTUACION: 'Actuación', AUDIENCIA: 'Audiencia', PLAZO: 'Plazo' };
const TIPO_COMPROBANTE: Record<string, string> = { '01': 'Factura', '02': 'Nota de débito', '03': 'Nota de crédito', '04': 'Tiquete' };
const ESTADO_COMPROBANTE: Record<string, { texto: string; tono: BadgeTone }> = {
  ACEPTADA: { texto: 'Aceptada', tono: 'success' },
  SIMULADA: { texto: 'Simulada', tono: 'neutral' },
  PENDIENTE: { texto: 'Pendiente', tono: 'warning' },
  FIRMADA: { texto: 'Firmada', tono: 'warning' },
  ENVIADA: { texto: 'Enviada', tono: 'warning' },
  RECHAZADA: { texto: 'Rechazada', tono: 'danger' },
  ERROR: { texto: 'Con error', tono: 'danger' },
  ANULADA: { texto: 'Anulada', tono: 'neutral' }
};
const ESTADO_CITA: Record<string, string> = {
  PROGRAMADA: 'Programada', CONFIRMADA: 'Confirmada', CANCELADA: 'Cancelada', COMPLETADA: 'Realizada', NO_ASISTIO: 'No asistió'
};

/** Plazos y audiencias aún sin cumplir, de la fecha más cercana a la más lejana. */
const plazosPendientesDe = (c: CasoLegal) =>
  (c.actuaciones || []).filter(a => (a.tipo === 'PLAZO' || a.tipo === 'AUDIENCIA') && !a.cumplida).sort((a, b) => a.fecha.localeCompare(b.fecha));

/** Minúsculas y sin tildes, para buscar «garcia» y encontrar «García». */
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function pedir<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || 'No se pudo completar la operación.');
  return data as T;
}

const inputBase = `${controlBase} px-3.5`;
const labelBase = 'block text-xs font-semibold text-fg mb-1.5';

export default function CasosLegalesManager({
  casos, clientes, themeColor, idClienteFiltro, onQuitarFiltroCliente, onCasoGuardado, onCasoEliminado, onNotificacion,
  citas, onFacturarCaso, onAgendarCaso, formatoMoneda, idCasoInicial, onCasoInicialConsumido
}: CasosLegalesManagerProps) {
  const moneda = (n: number) => (formatoMoneda ? formatoMoneda(n) : formatoCRC.format(n));
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'ABIERTO' | 'CERRADO' | 'TODOS'>('ABIERTO');
  const [casoAbiertoId, setCasoAbiertoId] = useState<number | null>(null);
  const [borradorCaso, setBorradorCaso] = useState<BorradorCaso | null>(null);
  const [borradorDoc, setBorradorDoc] = useState<BorradorDocumento | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Modalidades de honorarios (catálogo en BD). Si no cargan, el formulario sigue funcionando y se conserva lo guardado.
  const [modalidades, setModalidades] = useState<ModalidadHonorarios[]>([]);
  useEffect(() => {
    let vigente = true;
    pedir<ModalidadHonorarios[]>('/api/casos/modalidades-honorarios', 'GET')
      .then(lista => { if (vigente && Array.isArray(lista)) setModalidades([...lista].sort((a, b) => a.orden - b.orden)); })
      .catch(() => {});
    return () => { vigente = false; };
  }, []);
  /** Cómo se cobra un caso; sin modalidad (o si el catálogo no cargó) es monto pactado. */
  const calculoDe = (codigo: string | null | undefined): ModalidadHonorarios['calculo'] =>
    modalidades.find(m => m.codigo === codigo)?.calculo ?? 'MONTO';
  const [bitacoraAbierta, setBitacoraAbierta] = useState(false);

  const hoy = fechaCR();
  const [borradorAct, setBorradorAct] = useState<BorradorActuacion>(() => actuacionVacia(fechaCR()));
  // Materias ya usadas por el despacho, como sugerencias del campo Materia.
  const materiasUsadas = useMemo(
    () => Array.from(new Set(casos.map(c => c.materia.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es')),
    [casos]
  );
  const clientePorId = useMemo(() => new Map(clientes.map(c => [c.id, c])), [clientes]);
  const pendientesDe = (c: CasoLegal) => c.documentos.filter(d => d.estado === 'PENDIENTE');
  const vencidosDe = (c: CasoLegal) => pendientesDe(c).filter(d => d.fechaLimite && d.fechaLimite < hoy);

  const casosFiltrados = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    const qDigitos = busqueda.replace(/\D/g, '');
    return casos.filter(c => {
      if (filtroEstado !== 'TODOS' && c.estado !== filtroEstado) return false;
      if (idClienteFiltro != null && c.idPaciente !== idClienteFiltro) return false;
      if (!q) return true;
      const persona = clientePorId.get(c.idPaciente);
      const campos = [persona?.nombreCompleto || '', persona?.identificacion || '', c.titulo, c.numeroExpediente, c.materia, c.ubicacionFisica, c.juzgado || '', c.contraparte || ''];
      if (campos.some(v => sinTildes(v).includes(q))) return true;
      // La cédula se encuentra con o sin guiones.
      return qDigitos.length >= 3 && (persona?.identificacion || '').replace(/\D/g, '').includes(qDigitos);
    });
  }, [casos, busqueda, filtroEstado, idClienteFiltro, clientePorId]);

  const casoAbierto = casos.find(c => c.id === casoAbiertoId) || null;

  // Al abrir un caso el foco va al título, para que lectores de pantalla y teclado sepan dónde están.
  useEffect(() => {
    if (casoAbiertoId == null) return;
    document.getElementById('caso-detalle-titulo')?.focus({ preventScroll: false });
  }, [casoAbiertoId]);

  useEffect(() => {
    if (idCasoInicial == null || !casos.some(c => c.id === idCasoInicial)) return;
    setCasoAbiertoId(idCasoInicial);
    setBorradorCaso(null);
    setBorradorDoc(null);
    setBorradorAct(actuacionVacia(fechaCR()));
    setBitacoraAbierta(false);
    onCasoInicialConsumido?.();
  }, [idCasoInicial, casos]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardarCaso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!borradorCaso) return;
    if (!borradorCaso.idPaciente) {
      notify.error('Seleccione un cliente.');
      return;
    }
    if (calculoDe(borradorCaso.modalidadHonorarios) !== 'SIN_COBRO' && borradorCaso.honorariosPactados != null && borradorCaso.honorariosPactados < 0) {
      notify.error('El monto de los honorarios no puede ser negativo.');
      return;
    }
    // Un expediente repetido suele ser un error de digitación, pero puede ser legítimo: se pregunta, no se bloquea.
    const expediente = sinTildes(borradorCaso.numeroExpediente.trim());
    const repetido = expediente ? casos.find(c => c.id !== borradorCaso.id && sinTildes(c.numeroExpediente.trim()) === expediente) : undefined;
    if (repetido) {
      const seguir = await confirmar({
        title: 'Expediente ya registrado',
        message: `El expediente ${borradorCaso.numeroExpediente.trim()} ya existe en el caso "${repetido.titulo}". ¿Desea guardarlo de todos modos?`,
        confirmText: 'Guardar de todos modos'
      });
      if (!seguir) return;
    }
    setOcupado(true);
    try {
      // Solo los campos editables: documentos, actuaciones y resumen los maneja el servidor.
      const { id, idPaciente, numeroExpediente, titulo, materia, estado, ubicacionFisica, recordatorioCadaDias, notas, juzgado, contraparte, modalidadHonorarios, honorariosIncluyenIva } = borradorCaso;
      // Sin cobro no hay monto: lo digitado antes de cambiar de modalidad se descarta recién al guardar.
      const honorariosPactados = calculoDe(modalidadHonorarios) === 'SIN_COBRO' ? null : borradorCaso.honorariosPactados;
      const cuerpo = { id, idPaciente, numeroExpediente, titulo, materia, estado, ubicacionFisica, recordatorioCadaDias, notas, juzgado, contraparte, modalidadHonorarios, honorariosIncluyenIva, honorariosPactados };
      const guardado = await pedir<CasoLegal>('/api/casos', 'POST', cuerpo);
      onCasoGuardado(guardado);
      setBorradorCaso(null);
      setCasoAbiertoId(guardado.id);
      notify.success('Caso guardado.');
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const eliminarCaso = async (caso: CasoLegal) => {
    const ok = await confirmar({
      title: '¿Eliminar este caso?',
      message: `Se borrarán "${caso.titulo}", sus ${caso.documentos.length} documento(s) y sus ${(caso.actuaciones || []).length} actuación(es) registradas. No se puede deshacer.`,
      confirmText: 'Eliminar caso',
      tone: 'danger'
    });
    if (!ok) return;
    try {
      await pedir('/api/casos/' + caso.id, 'DELETE');
      onCasoEliminado(caso.id);
      setCasoAbiertoId(null);
      notify.success('Caso eliminado.');
    } catch (err: any) {
      notify.error(err.message);
    }
  };

  const guardarDocumento = async (caso: CasoLegal, doc: BorradorDocumento | DocumentoCaso) => {
    setOcupado(true);
    try {
      onCasoGuardado(await pedir<CasoLegal>(`/api/casos/${caso.id}/documentos`, 'POST', doc));
      return true;
    } catch (err: any) {
      notify.error(err.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const eliminarDocumento = async (caso: CasoLegal, doc: DocumentoCaso) => {
    const ok = await confirmar({ title: '¿Eliminar este documento?', message: `"${doc.nombre}" se quitará de la lista del caso.`, confirmText: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await pedir('/api/documentos-caso/' + doc.id, 'DELETE');
      onCasoGuardado({ ...caso, documentos: caso.documentos.filter(d => d.id !== doc.id) });
    } catch (err: any) {
      notify.error(err.message);
    }
  };

  const enviarRecordatorio = async (caso: CasoLegal, destinatario: string | undefined) => {
    const ok = await confirmar({
      title: '¿Enviar recordatorio ahora?',
      message: `Se enviará un correo a ${destinatario || 'el cliente'} con la lista de documentos pendientes de "${caso.titulo}".`,
      confirmText: 'Enviar recordatorio'
    });
    if (!ok) return;
    setOcupado(true);
    try {
      const r = await pedir<{ log: NotificationLog; caso: CasoLegal }>(`/api/casos/${caso.id}/recordatorio`, 'POST');
      onCasoGuardado(r.caso);
      onNotificacion(r.log);
      notify.success(`Recordatorio enviado a ${r.log.destinatario}.`);
    } catch (err: any) {
      notify.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const guardarActuacion = async (caso: CasoLegal, act: BorradorActuacion | ActuacionCaso) => {
    setOcupado(true);
    try {
      const cuerpo = { ...act, hora: act.hora ? act.hora : null, descripcion: act.descripcion.trim() };
      onCasoGuardado(await pedir<CasoLegal>(`/api/casos/${caso.id}/actuaciones`, 'POST', cuerpo));
      return true;
    } catch (err: any) {
      notify.error(err.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const eliminarActuacion = async (caso: CasoLegal, act: ActuacionCaso) => {
    const ok = await confirmar({ title: '¿Eliminar esta actuación?', message: `"${act.descripcion}" se quitará de la bitácora del caso.`, confirmText: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await pedir('/api/actuaciones-caso/' + act.id, 'DELETE');
      onCasoGuardado({ ...caso, actuaciones: caso.actuaciones.filter(a => a.id !== act.id) });
      if (borradorAct.id === act.id) setBorradorAct(actuacionVacia(hoy));
    } catch (err: any) {
      notify.error(err.message);
    }
  };

  // ---------- Formulario de caso ----------
  if (borradorCaso) {
    const set = <K extends keyof BorradorCaso>(k: K, v: BorradorCaso[K]) => setBorradorCaso({ ...borradorCaso, [k]: v });
    const calculoForm = calculoDe(borradorCaso.modalidadHonorarios);
    const honorariosNegativos = calculoForm !== 'SIN_COBRO' && borradorCaso.honorariosPactados != null && borradorCaso.honorariosPactados < 0;
    return (
      <form onSubmit={guardarCaso} className="bg-surface rounded-card border border-border shadow-xs overflow-clip" style={{ '--brand': themeColor } as React.CSSProperties}>
        <div className="px-5 sm:px-6 py-4 border-b border-border flex justify-between items-center gap-3">
          <h2 className="flex items-center gap-3 text-heading font-semibold tracking-tight text-fg">
            <span className="w-10 h-10 rounded-control bg-brand-soft text-brand-ink flex items-center justify-center" aria-hidden="true"><FolderOpen className="w-5 h-5" /></span>
            {borradorCaso.id ? 'Editar caso' : 'Nuevo caso'}
          </h2>
          <IconButton label="Cerrar sin guardar" icon={<X className="w-5 h-5" aria-hidden="true" />} onClick={() => setBorradorCaso(null)} />
        </div>
        <div className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label id="caso-cliente-label" htmlFor="caso-cliente" className={labelBase}>Cliente *</label>
            <SelectorPersona
              id="caso-cliente"
              personas={clientes}
              value={borradorCaso.idPaciente || null}
              onChange={p => set('idPaciente', p.id)}
              singular="Cliente"
              plural="Clientes"
            />
          </div>
          <div>
            <label htmlFor="caso-titulo" className={labelBase}>Título del caso *</label>
            <input id="caso-titulo" required maxLength={150} value={borradorCaso.titulo} onChange={e => set('titulo', e.target.value)} placeholder="ej: Divorcio, Sucesión, Cobro judicial" className={inputBase} />
          </div>
          <div>
            <label htmlFor="caso-expediente" className={labelBase}>Número de expediente</label>
            <input id="caso-expediente" maxLength={60} value={borradorCaso.numeroExpediente} onChange={e => set('numeroExpediente', e.target.value)} placeholder="ej: 24-000123-0180-FA" className={inputBase} />
          </div>
          <div>
            <label htmlFor="caso-materia" className={labelBase}>Materia</label>
            <input id="caso-materia" list="caso-materias-usadas" maxLength={100} value={borradorCaso.materia} onChange={e => set('materia', e.target.value)} placeholder="ej: Familia, Civil, Laboral" className={inputBase} autoComplete="off" />
            <datalist id="caso-materias-usadas">
              {materiasUsadas.map(m => <option key={m} value={m} />)}
            </datalist>
          </div>
          <div>
            <label htmlFor="caso-juzgado" className={labelBase}>Despacho judicial / juzgado</label>
            <input id="caso-juzgado" maxLength={150} value={borradorCaso.juzgado} onChange={e => set('juzgado', e.target.value)} placeholder="ej: Juzgado de Familia de San José" className={inputBase} />
          </div>
          <div>
            <label htmlFor="caso-contraparte" className={labelBase}>Contraparte</label>
            <input id="caso-contraparte" maxLength={150} value={borradorCaso.contraparte} onChange={e => set('contraparte', e.target.value)} placeholder="ej: nombre de la parte contraria" className={inputBase} />
          </div>
          {/* Si el catálogo no cargó, no se muestra el selector y se conserva la modalidad guardada */}
          {modalidades.length > 0 && (
            <div>
              <label htmlFor="caso-modalidad" className={labelBase}>Modalidad de honorarios</label>
              <Select
                id="caso-modalidad"
                value={borradorCaso.modalidadHonorarios ?? modalidades.find(m => m.calculo === 'MONTO')?.codigo ?? ''}
                onChange={(e: any) => set('modalidadHonorarios', e.target.value || null)}
                aria-describedby="caso-modalidad-ayuda"
              >
                {modalidades.map(m => <option key={m.codigo} value={m.codigo}>{m.nombre}</option>)}
              </Select>
              <p id="caso-modalidad-ayuda" className="text-xs text-fg-muted mt-1.5">
                {modalidades.find(m => m.codigo === (borradorCaso.modalidadHonorarios ?? modalidades.find(x => x.calculo === 'MONTO')?.codigo))?.descripcion}
              </p>
            </div>
          )}
          {calculoForm !== 'SIN_COBRO' && (
            <div>
              <label htmlFor="caso-honorarios" className={labelBase}>{calculoForm === 'CONSULTA' ? 'Tarifa por consulta (₡)' : 'Honorarios pactados (₡)'}</label>
              <input
                id="caso-honorarios"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={borradorCaso.honorariosPactados ?? ''}
                onChange={e => set('honorariosPactados', e.target.value === '' ? null : Number(e.target.value))}
                className={inputBase}
                aria-invalid={honorariosNegativos || undefined}
                aria-describedby="caso-honorarios-ayuda"
              />
              {honorariosNegativos
                ? <p id="caso-honorarios-ayuda" role="alert" className="text-xs text-danger mt-1.5">El monto no puede ser negativo.</p>
                : <p id="caso-honorarios-ayuda" className="text-xs text-fg-muted mt-1.5">{calculoForm === 'CONSULTA' ? 'Opcional. Sirve para estimar lo que falta por facturar.' : 'Opcional. Sirve para calcular cuánto falta por facturar.'}</p>}
              <label className="flex items-center gap-2 text-sm text-fg min-h-11 cursor-pointer mt-1">
                <input
                  type="checkbox"
                  className="w-5 h-5 shrink-0"
                  style={{ accentColor: themeColor }}
                  checked={!!borradorCaso.honorariosIncluyenIva}
                  onChange={e => set('honorariosIncluyenIva', e.target.checked)}
                />
                El monto incluye IVA
              </label>
            </div>
          )}
          <div className="sm:col-span-2">
            <label htmlFor="caso-ubicacion" className={labelBase}>Ubicación física de la carpeta</label>
            <input id="caso-ubicacion" maxLength={150} value={borradorCaso.ubicacionFisica} onChange={e => set('ubicacionFisica', e.target.value)} placeholder="ej: Archivador 2 · Gaveta B" className={inputBase} />
          </div>
          <div>
            <label htmlFor="caso-recordatorio" className={labelBase}>Recordar documentos pendientes cada (días)</label>
            <input id="caso-recordatorio" type="number" min={0} max={365} value={borradorCaso.recordatorioCadaDias} onChange={e => set('recordatorioCadaDias', parseInt(e.target.value) || 0)} className={inputBase} aria-describedby="caso-recordatorio-ayuda" />
            <p id="caso-recordatorio-ayuda" className="text-xs text-fg-muted mt-1.5">0 = sin recordatorios automáticos por correo.</p>
          </div>
          <div>
            <label htmlFor="caso-estado" className={labelBase}>Estado</label>
            <Select id="caso-estado" value={borradorCaso.estado} onChange={(e: any) => set('estado', e.target.value as CasoLegal['estado'])}>
              <option value="ABIERTO">Abierto</option>
              <option value="CERRADO">Cerrado</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="caso-notas" className={labelBase}>Notas</label>
            <textarea id="caso-notas" rows={3} value={borradorCaso.notas} onChange={e => set('notas', e.target.value)} className={`${inputBase} py-2`} />
          </div>
        </div>
        {/* Barra de guardar fija abajo en móvil, sobre la barra de inicio de iOS */}
        <div className="sticky bottom-0 z-10 sm:static px-4 sm:px-6 pt-3 sm:py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-border bg-surface sm:bg-surface-muted/60 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setBorradorCaso(null)}>Cancelar</Button>
          <Button type="submit" loading={ocupado} icon={ocupado ? undefined : <Save className="w-4 h-4" aria-hidden="true" />}>Guardar caso</Button>
        </div>
      </form>
    );
  }

  // ---------- Detalle del caso ----------
  if (casoAbierto) {
    const cliente = clientePorId.get(casoAbierto.idPaciente);
    const pendientes = pendientesDe(casoAbierto);
    const cerrado = casoAbierto.estado === 'CERRADO';
    const motivoSinAgendar = cerrado ? 'El caso está cerrado. Reábralo para agendar citas.' : '';
    const motivoSinRecordatorio = cerrado
      ? 'El caso está cerrado.'
      : !cliente?.correoElectronico
      ? 'El cliente no tiene correo registrado.'
      : pendientes.length === 0 ? 'No hay documentos pendientes.' : '';

    const enviarDoc = async (e: React.FormEvent) => {
      e.preventDefault();
      if (borradorDoc && await guardarDocumento(casoAbierto, borradorDoc)) setBorradorDoc(null);
    };

    const enviarActuacion = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!borradorAct.descripcion.trim()) {
        notify.error('Escriba la descripción de la actuación.');
        return;
      }
      if (!borradorAct.fecha) {
        notify.error('Indique la fecha.');
        return;
      }
      if (await guardarActuacion(casoAbierto, borradorAct)) {
        setBorradorAct(actuacionVacia(hoy));
        setBitacoraAbierta(false);
      }
    };

    // Abre el formulario plegado de la bitácora y deja el foco en su primer campo (o en la descripción).
    const abrirBitacora = (opciones?: { tipo?: ActuacionCaso['tipo']; enDescripcion?: boolean }) => {
      if (opciones?.tipo) setBorradorAct(prev => ({ ...prev, tipo: opciones.tipo! }));
      setBitacoraAbierta(true);
      setTimeout(() => {
        const destino = opciones?.enDescripcion
          ? document.getElementById('act-descripcion')
          : document.querySelector<HTMLElement>('#act-form [role="radio"][tabindex="0"]');
        destino?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        destino?.focus();
      }, 50);
    };

    const resumen = casoAbierto.resumen;
    const tieneComprobantes = (resumen?.facturas?.length ?? 0) > 0;
    const facturadoPrueba = resumen?.facturadoPrueba ?? 0;
    const enfocarBitacora = (tipo?: ActuacionCaso['tipo']) => abrirBitacora({ tipo, enDescripcion: true });
    // Los montos por facturar los calcula el servidor (según la modalidad y si el pactado lleva IVA).
    const porFacturar = resumen?.porFacturar ?? null;
    const facturadoDeMas = resumen?.facturadoDeMas ?? 0;
    const consultasPorFacturar = resumen?.consultasPorFacturar ?? 0;
    // El servidor indica cómo se cobra el caso; el catálogo solo se usa en el formulario.
    const calculo: ModalidadHonorarios['calculo'] = resumen?.calculo ?? 'MONTO';
    const nombreModalidad = resumen?.nombreModalidad ?? undefined;
    const columnasResumen = calculo === 'SIN_COBRO'
      ? 'sm:grid-cols-3'
      : calculo === 'CONSULTA' || facturadoDeMas > 0 || porFacturar != null ? 'sm:grid-cols-5' : 'sm:grid-cols-4';
    const facturar = async () => {
      if (calculo === 'SIN_COBRO') {
        const ok = await confirmar({
          title: 'Caso ad honorem',
          message: 'Este caso es ad honorem. ¿Facturar de todos modos (por ejemplo, gastos)?',
          confirmText: 'Facturar'
        });
        if (!ok) return;
      }
      onFacturarCaso(casoAbierto);
    };
    const plazos = (casoAbierto.actuaciones || [])
      .filter(a => a.tipo === 'PLAZO' || a.tipo === 'AUDIENCIA')
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || '').localeCompare(b.hora || ''));
    const limiteProximo = sumarDiasCR(hoy, 3);
    const citasCaso = citas
      .filter(c => c.idCaso === casoAbierto.id)
      .sort((a, b) => a.fechaHora.localeCompare(b.fechaHora));
    const bitacora = [...(casoAbierto.actuaciones || [])]
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.hora || '').localeCompare(a.hora || '') || b.id - a.id);
    const fechaLegible = (f: string) => f.split('-').reverse().join('/');
    const fechaHoraLegible = (fh: string) => `${fechaLegible(fh.slice(0, 10))}${fh.length >= 16 ? ` ${fh.slice(11, 16)}` : ''}`;
    const motivoSinFacturar = casoAbierto.estado === 'CERRADO' ? 'Reabra el caso para facturarlo.' : '';

    return (
      // pb-28 en móvil: deja espacio para la barra de acciones fija
      <div className="space-y-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-0" style={{ '--brand': themeColor } as React.CSSProperties}>
        <button type="button" onClick={() => { setCasoAbiertoId(null); setBorradorDoc(null); setBorradorAct(actuacionVacia(hoy)); setBitacoraAbierta(false); }} className="min-h-10 px-3 -ml-3 rounded-control text-sm font-semibold text-fg-muted hover:text-fg hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />Volver a los casos
        </button>

        <Card className="p-5 sm:p-6 space-y-5" aria-labelledby="caso-detalle-titulo" role="region">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="caso-detalle-titulo" tabIndex={-1} className="text-title font-semibold tracking-tight text-fg outline-none">{casoAbierto.titulo}</h2>
              <p className="text-body text-fg-muted">{cliente?.nombreCompleto || 'Cliente no encontrado'}{casoAbierto.materia ? ` · ${casoAbierto.materia}` : ''}</p>
            </div>
            <span className="flex flex-wrap gap-1.5 self-start">
              {calculo !== 'MONTO' && nombreModalidad && <Badge tone="info">{nombreModalidad}</Badge>}
              <Badge tone={casoAbierto.estado === 'ABIERTO' ? 'success' : 'neutral'}>
                {casoAbierto.estado === 'ABIERTO' ? 'Abierto' : 'Cerrado'}
              </Badge>
            </span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="bg-surface-muted rounded-card p-4 border border-border">
              <dt className="text-xs font-semibold text-fg-muted">Expediente</dt>
              <dd className="mt-1 font-semibold text-fg font-mono">{casoAbierto.numeroExpediente || '—'}</dd>
            </div>
            <div className="bg-surface-muted rounded-card p-4 border border-border">
              <dt className="text-xs font-semibold text-fg-muted">Despacho judicial / juzgado</dt>
              <dd className="mt-1 font-semibold text-fg break-words">{casoAbierto.juzgado || 'Sin registrar'}</dd>
            </div>
            <div className="bg-surface-muted rounded-card p-4 border border-border">
              <dt className="text-xs font-semibold text-fg-muted">Contraparte</dt>
              <dd className="mt-1 font-semibold text-fg break-words">{casoAbierto.contraparte || 'Sin registrar'}</dd>
            </div>
            <div className="bg-surface-muted rounded-card p-4 border border-border">
              <dt className="text-xs font-semibold text-fg-muted">Ubicación física</dt>
              <dd className="mt-1 font-semibold text-fg">{casoAbierto.ubicacionFisica || 'Sin registrar'}</dd>
            </div>
            <div className="bg-surface-muted rounded-card p-4 border border-border">
              <dt className="text-xs font-semibold text-fg-muted">Recordatorio</dt>
              <dd className="mt-1 font-semibold text-fg">
                {casoAbierto.recordatorioCadaDias > 0 ? (casoAbierto.recordatorioCadaDias === 1 ? 'Cada día' : `Cada ${casoAbierto.recordatorioCadaDias} días`) : 'Desactivado'}
                <span className="block text-xs font-normal text-fg-muted">
                  {casoAbierto.ultimoRecordatorioEn ? `Último: ${new Date(casoAbierto.ultimoRecordatorioEn).toLocaleString('es-CR')}` : 'Aún no se ha enviado'}
                </span>
              </dd>
            </div>
          </dl>
          {casoAbierto.notas && <p className="text-sm text-fg-muted whitespace-pre-line">{casoAbierto.notas}</p>}
          <div className="flex flex-wrap gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
            <Button variant="secondary" size="sm" onClick={() => setBorradorCaso({ ...casoAbierto })} icon={<Edit className="w-4 h-4" aria-hidden="true" />}>
              Editar caso
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={ocupado || !!motivoSinRecordatorio}
              onClick={() => enviarRecordatorio(casoAbierto, cliente?.correoElectronico || undefined)}
              title={motivoSinRecordatorio || 'Enviar ahora al cliente la lista de documentos pendientes'}
              icon={<Mail className="w-4 h-4" aria-hidden="true" />}
            >
              Enviar recordatorio ahora
            </Button>
            <Button variant="ghost" size="sm" disabled={tieneComprobantes} onClick={() => eliminarCaso(casoAbierto)} icon={<Trash2 className="w-4 h-4" aria-hidden="true" />} className="text-danger hover:bg-danger-soft hover:text-danger sm:ml-auto">
              Eliminar caso
            </Button>
          </div>
          {motivoSinRecordatorio && <p className="text-xs text-fg-muted" role="note">No se puede enviar recordatorio: {motivoSinRecordatorio}</p>}
          {tieneComprobantes && <p className="text-xs text-fg-muted" role="note">No se puede eliminar: tiene comprobantes. Ciérrelo en su lugar.</p>}
        </Card>

        <Card className="overflow-hidden" aria-labelledby="caso-finanzas" role="region">
          <div className="px-5 sm:px-6 py-3 border-b border-border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 bg-surface-muted/60">
            <h3 id="caso-finanzas" className="text-body font-semibold text-fg">Resumen financiero</h3>
            <Button
              size="sm"
              className="max-sm:hidden"
              onClick={facturar}
              disabled={!!motivoSinFacturar}
              title={motivoSinFacturar || 'Emitir una factura ligada a este caso'}
              icon={<Receipt className="w-4 h-4" aria-hidden="true" />}
            >
              Facturar
            </Button>
          </div>
          {motivoSinFacturar && <p className="px-5 sm:px-6 pt-3 text-xs text-fg-muted" role="note">{motivoSinFacturar}</p>}
          <div className="p-4 sm:p-5 space-y-4">
            <dl className={`grid grid-cols-2 ${columnasResumen} gap-3 text-sm`}>
              {calculo === 'MONTO' && (
                <div className="bg-surface-muted rounded-card p-3 border border-border">
                  <dt className="text-xs font-semibold text-fg-muted">Pactado</dt>
                  <dd className="mt-1 font-semibold text-fg tabular-nums">{resumen?.pactado != null ? moneda(resumen.pactado) : 'Sin pactar'}</dd>
                </div>
              )}
              {calculo === 'CONSULTA' && (
                <div className="bg-surface-muted rounded-card p-3 border border-border">
                  <dt className="text-xs font-semibold text-fg-muted">Tarifa por consulta</dt>
                  <dd className="mt-1 font-semibold text-fg tabular-nums">{casoAbierto.honorariosPactados != null ? moneda(casoAbierto.honorariosPactados) : 'Sin tarifa'}</dd>
                </div>
              )}
              <div className="bg-surface-muted rounded-card p-3 border border-border">
                <dt className="text-xs font-semibold text-fg-muted">Facturado</dt>
                <dd className="mt-1 font-semibold text-fg tabular-nums">{moneda(resumen?.facturado ?? 0)}</dd>
              </div>
              <div className="bg-surface-muted rounded-card p-3 border border-border">
                <dt className="text-xs font-semibold text-fg-muted">Cobrado</dt>
                <dd className="mt-1 font-semibold text-fg tabular-nums">{moneda(resumen?.cobrado ?? 0)}</dd>
              </div>
              <div className="bg-surface-muted rounded-card p-3 border border-border">
                <dt className="text-xs font-semibold text-fg-muted">Por cobrar</dt>
                <dd className={`mt-1 font-semibold tabular-nums ${(resumen?.porCobrar ?? 0) > 0 ? 'text-warning' : 'text-fg'}`}>{moneda(resumen?.porCobrar ?? 0)}</dd>
              </div>
              {calculo === 'MONTO' && (facturadoDeMas > 0 || porFacturar != null) && (
                <div className="bg-surface-muted rounded-card p-3 border border-border">
                  <dt className="text-xs font-semibold text-fg-muted">{facturadoDeMas > 0 ? 'Facturado de más' : 'Por facturar'}</dt>
                  <dd className={`mt-1 font-semibold tabular-nums ${facturadoDeMas > 0 ? 'text-warning' : 'text-fg'}`}>{moneda(facturadoDeMas > 0 ? facturadoDeMas : (porFacturar ?? 0))}</dd>
                </div>
              )}
              {calculo === 'CONSULTA' && (
                <div className="bg-surface-muted rounded-card p-3 border border-border">
                  <dt className="text-xs font-semibold text-fg-muted">Consultas por facturar</dt>
                  <dd className="mt-1 font-semibold text-fg tabular-nums">
                    {consultasPorFacturar}
                    {consultasPorFacturar > 0 && casoAbierto.honorariosPactados != null && (
                      <span className="block text-xs font-normal text-fg-muted">Estimado {moneda(consultasPorFacturar * casoAbierto.honorariosPactados)}</span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            {calculo === 'MONTO' && resumen?.pactado != null && (
              <p className="text-xs text-fg-muted">
                {casoAbierto.honorariosIncluyenIva
                  ? 'El monto pactado incluye IVA: se compara con lo facturado con IVA.'
                  : 'El monto pactado no incluye IVA: se compara con lo facturado sin IVA.'}
              </p>
            )}
            {facturadoPrueba > 0 && (
              <p className="text-xs text-fg-muted tabular-nums">De prueba (no enviados a Hacienda): {moneda(facturadoPrueba)}</p>
            )}
            {!resumen || resumen.facturas.length === 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="text-sm text-fg-muted flex-1">Aún no se ha facturado este caso.</p>
              </div>
            ) : (
              <ul className="divide-y divide-border border border-border rounded-card" aria-label="Comprobantes del caso">
                {resumen.facturas.map(f => {
                  const est = ESTADO_COMPROBANTE[f.estado] || { texto: f.estado, tono: 'neutral' as BadgeTone };
                  return (
                    <li key={f.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-fg font-mono break-all">{f.consecutivo}</span>
                        <span className="block text-xs text-fg-muted">{TIPO_COMPROBANTE[f.tipoDocumento] || 'Comprobante'} · {fechaLegible(f.fechaEmision.slice(0, 10))}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className="text-sm font-semibold text-fg tabular-nums">{moneda(f.total)}</span>
                        <Badge tone={est.tono}>{est.texto}</Badge>
                        {f.saldoPendiente != null && f.saldoPendiente > 0 && (
                          <span className="text-xs text-warning font-semibold tabular-nums">Saldo {moneda(f.saldoPendiente)}</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden" aria-labelledby="caso-plazos" role="region">
          <div className="px-5 sm:px-6 py-3 border-b border-border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 bg-surface-muted/60">
            <h3 id="caso-plazos" className="text-body font-semibold text-fg">Plazos y audiencias</h3>
            <Button variant="secondary" size="sm" className="max-sm:hidden" disabled={!!motivoSinAgendar} title={motivoSinAgendar || undefined} onClick={() => onAgendarCaso(casoAbierto)} icon={<CalendarPlus className="w-4 h-4" aria-hidden="true" />}>
              Agendar cita
            </Button>
          </div>
          {motivoSinAgendar && <p className="px-5 sm:px-6 pt-3 text-xs text-fg-muted" role="note">{motivoSinAgendar}</p>}
          {plazos.length === 0 && citasCaso.length === 0 ? (
            <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="text-sm text-fg-muted flex-1">No hay plazos, audiencias ni citas registrados para este caso.</p>
              <Button variant="secondary" size="sm" onClick={() => enfocarBitacora('PLAZO')} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                Agregar plazo o audiencia
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {plazos.map(a => {
                const vencido = !a.cumplida && a.fecha < hoy;
                const proximo = !a.cumplida && !vencido && a.fecha <= limiteProximo;
                return (
                  <li key={a.id} className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer min-h-10">
                      <input
                        type="checkbox"
                        checked={a.cumplida}
                        disabled={ocupado}
                        onChange={e => guardarActuacion(casoAbierto, { ...a, cumplida: e.target.checked })}
                        className="mt-0.5 w-5 h-5 shrink-0"
                        style={{ accentColor: themeColor }}
                        aria-label={`Marcar como cumplida: ${a.descripcion}`}
                      />
                      <span className="min-w-0">
                        <span className={`block text-sm font-semibold ${a.cumplida ? 'text-fg-subtle line-through' : 'text-fg'}`}>{a.descripcion}</span>
                        <span className="block text-xs text-fg-muted">{TIPO_ACTUACION[a.tipo]} · {fechaLegible(a.fecha)}{a.hora ? ` ${a.hora}` : ''} · {a.cumplida ? 'Cumplida' : 'Pendiente'}</span>
                      </span>
                    </label>
                    {vencido && <Badge tone="danger" className="self-start sm:self-auto">Vencido</Badge>}
                    {proximo && <Badge tone="warning" className="self-start sm:self-auto">Próximo</Badge>}
                  </li>
                );
              })}
              {citasCaso.map(c => (
                <li key={`cita-${c.id}`} className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg">Cita · {fechaHoraLegible(c.fechaHora)}</span>
                    {c.notas && <span className="block text-xs text-fg-muted break-words">{c.notas}</span>}
                  </span>
                  <Badge tone={c.estadoCita === 'CANCELADA' || c.estadoCita === 'NO_ASISTIO' ? 'neutral' : 'info'} className="self-start sm:self-auto">{ESTADO_CITA[c.estadoCita] || c.estadoCita}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden" aria-labelledby="caso-bitacora" role="region">
          <div className="px-5 sm:px-6 py-3 border-b border-border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 bg-surface-muted/60">
            <h3 id="caso-bitacora" className="text-body font-semibold text-fg">Bitácora de actuaciones</h3>
            <Button
              variant="secondary"
              size="sm"
              aria-expanded={bitacoraAbierta}
              aria-controls="act-form"
              onClick={() => (bitacoraAbierta ? setBitacoraAbierta(false) : abrirBitacora())}
              icon={<Plus className="w-4 h-4" aria-hidden="true" />}
            >
              Registrar actuación
            </Button>
          </div>
          {bitacoraAbierta && (
          <form id="act-form" onSubmit={enviarActuacion} className="p-4 sm:p-5 border-b border-border grid grid-cols-1 sm:grid-cols-4 gap-4 bg-surface-muted/40">
            <div className="sm:col-span-4">
              <span id="act-tipo-label" className={labelBase}>Tipo</span>
              <SegmentedControl
                ariaLabelledBy="act-tipo-label"
                value={borradorAct.tipo}
                onChange={tipo => setBorradorAct({ ...borradorAct, tipo })}
                options={(Object.keys(TIPO_ACTUACION) as ActuacionCaso['tipo'][]).map(t => ({ value: t, label: TIPO_ACTUACION[t] }))}
              />
            </div>
            <div>
              <label htmlFor="act-fecha" className={labelBase}>{borradorAct.tipo === 'ACTUACION' ? 'Fecha *' : 'Fecha de vencimiento o audiencia *'}</label>
              <input id="act-fecha" type="date" required value={borradorAct.fecha} onChange={e => setBorradorAct({ ...borradorAct, fecha: e.target.value })} className={`${inputBase} px-2.5!`} />
            </div>
            <div>
              <label htmlFor="act-hora" className={labelBase}>Hora (opcional)</label>
              <input id="act-hora" type="time" value={borradorAct.hora} onChange={e => setBorradorAct({ ...borradorAct, hora: e.target.value })} className={`${inputBase} px-2.5!`} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="act-descripcion" className={labelBase}>Descripción *</label>
              <input id="act-descripcion" required maxLength={500} value={borradorAct.descripcion} onChange={e => setBorradorAct({ ...borradorAct, descripcion: e.target.value })} placeholder="ej: Se presentó la demanda" className={inputBase} />
            </div>
            <div className="sm:col-span-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setBorradorAct(actuacionVacia(hoy)); setBitacoraAbierta(false); }}>
                {borradorAct.id != null ? 'Cancelar edición' : 'Cancelar'}
              </Button>
              <Button type="submit" size="sm" loading={ocupado} icon={ocupado ? undefined : <Save className="w-4 h-4" aria-hidden="true" />}>
                {borradorAct.id != null ? 'Guardar cambios' : 'Registrar'}
              </Button>
            </div>
          </form>
          )}
          {bitacora.length === 0 ? (
            <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="text-sm text-fg-muted flex-1">Aún no hay actuaciones registradas en este caso.</p>
              <Button variant="secondary" size="sm" onClick={() => enfocarBitacora()} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                Registrar la primera
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {bitacora.map(a => (
                <li key={a.id} className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg break-words">{a.descripcion}</span>
                    <span className="block text-xs text-fg-muted">{TIPO_ACTUACION[a.tipo]} · {fechaLegible(a.fecha)}{a.hora ? ` ${a.hora}` : ''}</span>
                  </span>
                  <div className="flex gap-1 self-end sm:self-auto">
                    <IconButton
                      label={`Editar: ${a.descripcion}`}
                      icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                      onClick={() => {
                        setBorradorAct({ id: a.id, tipo: a.tipo, fecha: a.fecha, hora: a.hora || '', descripcion: a.descripcion, cumplida: a.cumplida });
                        abrirBitacora({ enDescripcion: true });
                      }}
                    />
                    <IconButton
                      label={`Eliminar: ${a.descripcion}`}
                      icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                      className="hover:text-danger hover:bg-danger-soft"
                      onClick={() => eliminarActuacion(casoAbierto, a)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden" aria-labelledby="caso-documentos" role="region">
          <div className="px-5 sm:px-6 py-3 border-b border-border flex justify-between items-center gap-3 bg-surface-muted/60">
            <h3 id="caso-documentos" className="text-body font-semibold text-fg">Documentos ({pendientes.length} pendiente{pendientes.length === 1 ? '' : 's'})</h3>
            {!borradorDoc && (
              <Button variant="ghost" size="sm" onClick={() => setBorradorDoc(documentoVacio())} icon={<Plus className="w-4 h-4" aria-hidden="true" />} className="text-brand-ink">
                Agregar
              </Button>
            )}
          </div>

          {borradorDoc && (
            <form onSubmit={enviarDoc} className="p-4 sm:p-5 border-b border-border grid grid-cols-1 sm:grid-cols-4 gap-4 bg-surface-muted/40">
              <div className="sm:col-span-2">
                <label htmlFor="doc-nombre" className={labelBase}>Documento *</label>
                <input id="doc-nombre" required autoFocus maxLength={150} value={borradorDoc.nombre} onChange={e => setBorradorDoc({ ...borradorDoc, nombre: e.target.value })} placeholder="ej: Cédula, Certificación de nacimiento" className={inputBase} />
              </div>
              <div>
                <label htmlFor="doc-folio" className={labelBase}>Folio</label>
                <input id="doc-folio" maxLength={60} value={borradorDoc.folio} onChange={e => setBorradorDoc({ ...borradorDoc, folio: e.target.value })} placeholder="ej: f. 12-15" className={inputBase} />
              </div>
              <div>
                <label htmlFor="doc-limite" className={labelBase}>Fecha límite</label>
                <input id="doc-limite" type="date" value={borradorDoc.fechaLimite} onChange={e => setBorradorDoc({ ...borradorDoc, fechaLimite: e.target.value })} className={`${inputBase} px-2.5!`} />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="doc-notas" className={labelBase}>Notas</label>
                <input id="doc-notas" value={borradorDoc.notas} onChange={e => setBorradorDoc({ ...borradorDoc, notas: e.target.value })} className={inputBase} />
              </div>
              <div className="flex items-end gap-2">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setBorradorDoc(null)}>Cancelar</Button>
                <Button type="submit" size="sm" className="flex-1" loading={ocupado}>Guardar</Button>
              </div>
            </form>
          )}

          {casoAbierto.documentos.length === 0 ? (
            <EmptyState
              icon={<FolderOpen />}
              title="Aún no hay documentos en este caso"
              description="Agregue los documentos que el cliente debe entregar para llevar su control."
            />
          ) : (
            <ul className="divide-y divide-border">
              {casoAbierto.documentos.map(d => {
                const vencido = d.estado === 'PENDIENTE' && !!d.fechaLimite && d.fechaLimite < hoy;
                return (
                  <li key={d.id} className="px-5 sm:px-6 py-3 min-h-11 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer min-h-11">
                      <input
                        type="checkbox"
                        checked={d.estado === 'RECIBIDO'}
                        disabled={ocupado}
                        onChange={e => guardarDocumento(casoAbierto, { ...d, estado: e.target.checked ? 'RECIBIDO' : 'PENDIENTE', fechaRecibido: null })}
                        className="mt-0.5 w-5 h-5 shrink-0"
                        style={{ accentColor: themeColor }}
                        aria-label={`Marcar "${d.nombre}" como recibido`}
                      />
                      <span className="min-w-0">
                        <span className={`block text-sm font-semibold ${d.estado === 'RECIBIDO' ? 'text-fg-subtle line-through' : 'text-fg'}`}>{d.nombre}</span>
                        <span className="block text-xs text-fg-muted">
                          {d.folio ? `Folio ${d.folio}` : 'Sin folio'}
                          {d.estado === 'RECIBIDO' && d.fechaRecibido ? ` · Recibido ${fechaLegible(d.fechaRecibido.slice(0, 10))}` : ''}
                          {d.estado === 'PENDIENTE' && d.fechaLimite ? ' · ' : ''}
                          {d.estado === 'PENDIENTE' && d.fechaLimite && (
                            <span className={vencido ? 'text-danger font-semibold' : ''}>{vencido ? 'Vencido' : 'Entregar antes del'} {fechaLegible(d.fechaLimite!)}</span>
                          )}
                          {d.notas ? ` · ${d.notas}` : ''}
                        </span>
                      </span>
                    </label>
                    <div className="flex gap-1 self-end sm:self-auto">
                      <IconButton
                        label={`Editar ${d.nombre}`}
                        icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                        onClick={() => setBorradorDoc({ id: d.id, nombre: d.nombre, folio: d.folio, fechaLimite: d.fechaLimite || '', notas: d.notas, estado: d.estado, fechaRecibido: d.fechaRecibido })}
                      />
                      <IconButton
                        label={`Eliminar ${d.nombre}`}
                        icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                        className="hover:text-danger hover:bg-danger-soft"
                        onClick={() => eliminarDocumento(casoAbierto, d)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Acciones principales siempre a mano en móvil (el contenedor deja espacio abajo para no taparlo) */}
        <div
          role="toolbar"
          aria-label="Acciones del caso"
          className="sm:hidden fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 gap-2 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-surface border-t border-border shadow-md"
        >
          <Button
            onClick={facturar}
            disabled={!!motivoSinFacturar}
            icon={<Receipt className="w-4 h-4" aria-hidden="true" />}
            className="min-h-11 flex-col gap-0.5 px-1! text-xs leading-tight whitespace-normal!"
          >
            Facturar
          </Button>
          <Button
            variant="secondary"
            disabled={!!motivoSinAgendar}
            onClick={() => onAgendarCaso(casoAbierto)}
            icon={<CalendarPlus className="w-4 h-4" aria-hidden="true" />}
            className="min-h-11 flex-col gap-0.5 px-1! text-xs leading-tight whitespace-normal!"
          >
            Agendar cita
          </Button>
          <Button
            variant="secondary"
            onClick={() => abrirBitacora()}
            icon={<Plus className="w-4 h-4" aria-hidden="true" />}
            aria-label="Registrar actuación"
            className="min-h-11 flex-col gap-0.5 px-1! text-xs leading-tight whitespace-normal!"
          >
            Actuación
          </Button>
        </div>
      </div>
    );
  }

  // ---------- Lista de casos ----------
  const clienteFiltrado = idClienteFiltro != null ? clientePorId.get(idClienteFiltro) : undefined;
  return (
    <div className="space-y-5" style={{ '--brand': themeColor } as React.CSSProperties}>
      <Card className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="buscar-casos" className="sr-only">Buscar casos</label>
          <Search className="w-4 h-4 text-fg-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            id="buscar-casos"
            type="search"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar por cliente, expediente o ubicación…"
            autoComplete="off"
            className={`${controlBase} pl-10 pr-3.5`}
          />
        </div>
        <label htmlFor="filtro-estado-casos" className="sr-only">Estado</label>
        <Select id="filtro-estado-casos" value={filtroEstado} onChange={(e: any) => setFiltroEstado(e.target.value as typeof filtroEstado)} wrapperClassName="sm:w-auto">
          <option value="ABIERTO">Abiertos</option>
          <option value="CERRADO">Cerrados</option>
          <option value="TODOS">Todos</option>
        </Select>
        <Button
          disabled={clientes.length === 0}
          title={clientes.length === 0 ? 'Registre primero un cliente' : undefined}
          onClick={() => setBorradorCaso(casoVacio(idClienteFiltro ?? 0))}
          icon={<Plus className="w-4 h-4" aria-hidden="true" />}
        >
          Nuevo caso
        </Button>
      </Card>

      {clienteFiltrado && (
        <p className="text-sm text-fg-muted flex items-center gap-2">
          Casos de <strong className="text-fg">{clienteFiltrado.nombreCompleto}</strong>
          <Button variant="secondary" size="sm" onClick={onQuitarFiltroCliente} icon={<X className="w-3.5 h-3.5" aria-hidden="true" />}>
            Ver todos
          </Button>
        </p>
      )}

      {casosFiltrados.length === 0 ? (
        <Card className="border-dashed border-border-strong">
          <EmptyState
            icon={<Archive />}
            title={casos.length === 0 ? 'Aún no hay casos' : 'Ningún caso coincide con el filtro'}
            description={casos.length === 0 ? 'Cree un caso para llevar el control de los documentos del cliente y dónde están archivados.' : 'Pruebe otra búsqueda o cambie el estado.'}
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {casosFiltrados.map(c => {
            const pendientes = pendientesDe(c).length;
            const vencidos = vencidosDe(c).length;
            const porCobrar = c.resumen?.porCobrar ?? 0;
            const proximoPlazo = plazosPendientesDe(c)[0];
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setCasoAbiertoId(c.id)} className="w-full h-full text-left bg-surface rounded-card border border-border p-5 shadow-xs hover:border-brand/40 hover:shadow-md transition-[border-color,box-shadow] space-y-3">
                  <span className="flex justify-between items-start gap-2">
                    <span className="min-w-0">
                      <span className="block font-semibold text-fg text-body truncate">{c.titulo}</span>
                      <span className="block text-xs text-fg-muted truncate">{clientePorId.get(c.idPaciente)?.nombreCompleto || 'Cliente no encontrado'}</span>
                    </span>
                    {c.estado === 'CERRADO' && <Badge>Cerrado</Badge>}
                  </span>
                  <span className="block text-xs text-fg-muted">
                    {c.numeroExpediente && <span className="font-mono">{c.numeroExpediente} · </span>}
                    <Archive className="w-3.5 h-3.5 inline -mt-0.5" aria-hidden="true" /> {c.ubicacionFisica || 'Ubicación sin registrar'}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Badge tone={pendientes ? 'warning' : 'success'}>
                      {pendientes ? `${pendientes} pendiente${pendientes === 1 ? '' : 's'}` : 'Documentos completos'}
                    </Badge>
                    {vencidos > 0 && <Badge tone="danger">{vencidos} vencido{vencidos === 1 ? '' : 's'}</Badge>}
                    {c.resumen?.calculo && c.resumen.calculo !== 'MONTO' && c.resumen.nombreModalidad && (
                      <Badge tone="info">{c.resumen.nombreModalidad}</Badge>
                    )}
                    {porCobrar > 0 && <Badge tone="warning">Por cobrar {moneda(porCobrar)}</Badge>}
                  </span>
                  {proximoPlazo && (
                    <span className={`block text-xs ${proximoPlazo.fecha < hoy ? 'text-danger font-semibold' : 'text-fg-muted'}`}>
                      {proximoPlazo.fecha < hoy ? 'Vencido' : 'Próximo'}: {TIPO_ACTUACION[proximoPlazo.tipo].toLowerCase()} del {proximoPlazo.fecha.split('-').reverse().join('/')}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
