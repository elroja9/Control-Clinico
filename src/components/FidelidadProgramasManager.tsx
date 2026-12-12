import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Gift, Plus, Edit, Power } from 'lucide-react';
import type { Servicio } from '../data/mockData';
import { notify } from './ui/Feedback';
import { Card, CardBody, CardHeader } from './ui/Card';
import { ResponsiveModal } from './ui/ResponsiveModal';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { Field } from './ui/Field';
import { Input } from './ui/Input';
import { Select } from './ui/Select';
import { Textarea } from './ui/Textarea';
import { EmptyState } from './ui/EmptyState';
import { FidelidadSellos } from './FidelidadSellos';
import {
  COLOR_FONDO_RESPALDO, COLOR_TEXTO_RESPALDO, pedirFidelidad, plural,
  type ConfiguracionFidelidadApi, type ProgramaFidelidadApi, type TipoTarjetaCompania
} from '../utils/fidelidad';

interface FidelidadProgramasManagerProps {
  /** Catálogo de servicios de la empresa (solo los de tipo SERVICIO activos pueden sumar sellos o ser el premio). */
  servicios: Servicio[];
  /** Solo el Administrador configura el programa. */
  soloLectura?: boolean;
}

interface FormPrograma {
  id: number | null;
  nombre: string;
  descripcion: string;
  sellosRequeridos: string;
  idServicioPremio: string;
  vigenciaMeses: string;
  colorFondo: string;
  colorTexto: string;
  activo: boolean;
  idsServicios: number[];
  tarjetasEnCurso: number;
}

const formVacio = (): FormPrograma => ({
  id: null, nombre: '', descripcion: '', sellosRequeridos: '', idServicioPremio: '', vigenciaMeses: '',
  colorFondo: COLOR_FONDO_RESPALDO, colorTexto: COLOR_TEXTO_RESPALDO, activo: true, idsServicios: [], tarjetasEnCurso: 0
});

/** Configuración del programa de fidelidad de la clínica: interruptor, tipo de tarjeta y programas de sellos. */
export default function FidelidadProgramasManager({ servicios, soloLectura = false }: FidelidadProgramasManagerProps) {
  const [programas, setProgramas] = useState<ProgramaFidelidadApi[]>([]);
  const [config, setConfig] = useState<ConfiguracionFidelidadApi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [form, setForm] = useState<FormPrograma | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [guardandoConfig, setGuardandoConfig] = useState(false);

  const serviciosElegibles = useMemo(
    () => servicios.filter(s => s.tipo === 'SERVICIO' && s.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [servicios]
  );
  const nombreServicio = useMemo(() => new Map(servicios.map(s => [s.id, s.nombre])), [servicios]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga('');
    try {
      const [cfg, lista] = await Promise.all([
        pedirFidelidad<ConfiguracionFidelidadApi>('/api/fidelidad/configuracion'),
        soloLectura ? Promise.resolve<ProgramaFidelidadApi[]>([]) : pedirFidelidad<ProgramaFidelidadApi[]>('/api/fidelidad/programas')
      ]);
      setConfig(cfg);
      setProgramas(lista);
    } catch (err: any) {
      setErrorCarga(err.message || 'No se pudo cargar el programa de fidelidad.');
    } finally {
      setCargando(false);
    }
  }, [soloLectura]);

  useEffect(() => { cargar(); }, [cargar]);

  const guardarConfig = async (cambios: Partial<Pick<ConfiguracionFidelidadApi, 'fidelidadActiva' | 'fidelidadTipoTarjeta'>>) => {
    setGuardandoConfig(true);
    try {
      const nueva = await pedirFidelidad<ConfiguracionFidelidadApi>('/api/fidelidad/configuracion', { method: 'PUT', body: cambios });
      setConfig(nueva);
      notify.success('Configuración de fidelidad guardada.');
    } catch (err: any) {
      notify.error(err.message || 'No se pudo guardar la configuración.');
    } finally {
      setGuardandoConfig(false);
    }
  };

  const abrirNuevo = () => { setError(''); setForm(formVacio()); };

  const abrirEditar = (p: ProgramaFidelidadApi) => {
    setError('');
    setForm({
      id: p.id, nombre: p.nombre, descripcion: p.descripcion ?? '', sellosRequeridos: String(p.sellosRequeridos),
      idServicioPremio: String(p.idServicioPremio), vigenciaMeses: p.vigenciaMeses == null ? '' : String(p.vigenciaMeses),
      colorFondo: p.colorFondo || COLOR_FONDO_RESPALDO, colorTexto: p.colorTexto || COLOR_TEXTO_RESPALDO, activo: p.activo,
      idsServicios: [...p.idsServicios], tarjetasEnCurso: p.tarjetasEnCurso
    });
  };

  const cambiar = <K extends keyof FormPrograma>(campo: K, valor: FormPrograma[K]) => setForm(f => (f ? { ...f, [campo]: valor } : f));

  const alternarServicio = (id: number) =>
    setForm(f => (f ? { ...f, idsServicios: f.idsServicios.includes(id) ? f.idsServicios.filter(x => x !== id) : [...f.idsServicios, id] } : f));

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const sellos = Number(form.sellosRequeridos);
    if (!form.nombre.trim()) return setError('Indique el nombre del programa.');
    if (!Number.isInteger(sellos) || sellos < 2) return setError('Los sellos requeridos deben ser un número entero de 2 o más.');
    if (!form.idServicioPremio) return setError('Elija el servicio que se regala al completar la tarjeta.');
    if (form.idsServicios.length === 0) return setError('Elija al menos un servicio que sume sellos.');
    setGuardando(true);
    setError('');
    try {
      await pedirFidelidad<ProgramaFidelidadApi>('/api/fidelidad/programas', {
        method: 'POST',
        body: {
          id: form.id ?? undefined,
          nombre: form.nombre.trim(),
          descripcion: form.descripcion.trim() || null,
          sellosRequeridos: sellos,
          idServicioPremio: Number(form.idServicioPremio),
          vigenciaMeses: form.vigenciaMeses.trim() === '' ? null : Number(form.vigenciaMeses),
          colorFondo: form.colorFondo,
          colorTexto: form.colorTexto,
          activo: form.activo,
          idsServicios: form.idsServicios
        }
      });
      setForm(null);
      notify.success(form.id == null ? 'Programa creado.' : 'Programa actualizado.');
      await cargar();
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar el programa.');
    } finally {
      setGuardando(false);
    }
  };

  const alternarActivo = async (p: ProgramaFidelidadApi) => {
    try {
      await pedirFidelidad<ProgramaFidelidadApi>(`/api/fidelidad/programas/${p.id}/activo`, { method: 'POST', body: { activo: !p.activo } });
      notify.success(p.activo ? `${p.nombre} quedó inactivo.` : `${p.nombre} quedó activo.`);
      await cargar();
    } catch (err: any) {
      notify.error(err.message || 'No se pudo actualizar el programa.');
    }
  };

  if (cargando) return <p role="status" className="text-sm text-fg-muted">Cargando programa de fidelidad…</p>;
  if (errorCarga) {
    return (
      <div role="alert" className="p-3 rounded-control bg-danger-soft border border-danger/20 text-sm text-danger font-semibold">
        {errorCarga} <button type="button" className="underline" onClick={cargar}>Reintentar</button>
      </div>
    );
  }

  const bloqueaSellos = form?.id != null && form.tarjetasEnCurso > 0;

  return (
    <section aria-labelledby="fidelidad-titulo" className="space-y-4">
      <Card>
        <CardHeader
          title={<span id="fidelidad-titulo">Programa de fidelidad</span>}
          description="Tarjeta de sellos: cada servicio facturado del programa suma un sello y al completarla el paciente recibe una sesión gratis."
        />
        <CardBody className="space-y-4">
          <label className="flex items-start gap-3 min-h-11">
            <input
              type="checkbox"
              className="mt-1 w-5 h-5 shrink-0"
              checked={config?.fidelidadActiva ?? false}
              disabled={soloLectura || guardandoConfig}
              onChange={e => guardarConfig({ fidelidadActiva: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-semibold text-fg">Usar el programa de fidelidad en esta clínica</span>
              <span className="block text-xs text-fg-muted">Mientras esté apagado no se suman sellos nuevos ni se muestran las tarjetas.</span>
            </span>
          </label>

          <Field
            label="Tarjeta para el paciente"
            hint={config?.puedeElegirWallet
              ? 'La versión para Apple Wallet es un extra pagado: aún no genera el pase, solo queda registrada la opción.'
              : 'La tarjeta web se comparte por enlace. Apple Wallet es un servicio adicional; solicítelo al administrador de la plataforma.'}
          >
            <Select
              value={config?.fidelidadTipoTarjeta ?? 'WEB'}
              disabled={soloLectura || guardandoConfig}
              onChange={(e: any) => guardarConfig({ fidelidadTipoTarjeta: e.target.value as TipoTarjetaCompania })}
            >
              <option value="WEB">Tarjeta web (enlace)</option>
              <option value="WEB_WALLET" disabled={!config?.puedeElegirWallet && config?.fidelidadTipoTarjeta !== 'WEB_WALLET'}>
                Tarjeta web y Apple Wallet (extra)
              </option>
            </Select>
          </Field>
        </CardBody>
      </Card>

      {!soloLectura && (
        <Card>
          <CardHeader
            title="Programas de sellos"
            description="Cada programa define cuántos sellos se necesitan, qué servicios suman y qué sesión se regala."
            actions={<Button onClick={abrirNuevo} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>Nuevo programa</Button>}
          />
          {programas.length === 0 ? (
            <EmptyState
              icon={<Gift />}
              title="Aún no hay programas"
              description="Cree el primero, por ejemplo: 10 sesiones de fisioterapia y la décima gratis."
            />
          ) : (
            <ul className="divide-y divide-border">
              {programas.map(p => (
                <li key={p.id} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-fg">{p.nombre}</p>
                      <Badge tone={p.activo ? 'success' : 'neutral'}>{p.activo ? 'Activo' : 'Inactivo'}</Badge>
                    </div>
                    <p className="text-sm text-fg-muted mt-0.5">
                      {plural(p.sellosRequeridos, 'sello', 'sellos')} · premio: {p.servicioPremioNombre ?? nombreServicio.get(p.idServicioPremio) ?? 'servicio'}
                      {' · '}{p.vigenciaMeses == null ? 'no vence' : `vence a los ${plural(p.vigenciaMeses, 'mes', 'meses')}`}
                      {' · '}{plural(p.tarjetasEnCurso, 'tarjeta en curso', 'tarjetas en curso')}
                    </p>
                    <p className="text-xs text-fg-subtle mt-0.5">
                      Suman: {p.idsServicios.map(id => nombreServicio.get(id) ?? `#${id}`).join(', ') || 'ningún servicio'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconButton label={`Editar ${p.nombre}`} icon={<Edit className="w-4 h-4" aria-hidden="true" />} onClick={() => abrirEditar(p)} />
                    <IconButton
                      label={p.activo ? `Desactivar ${p.nombre}` : `Activar ${p.nombre}`}
                      icon={<Power className="w-4 h-4" aria-hidden="true" />}
                      onClick={() => alternarActivo(p)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ResponsiveModal
        open={form != null}
        onClose={() => setForm(null)}
        title={form?.id != null ? 'Editar programa' : 'Nuevo programa'}
        icon={<Gift aria-hidden="true" />}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setForm(null)}>Cancelar</Button>
            <Button type="submit" form="form-fidelidad-programa" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar programa'}
            </Button>
          </>
        }
      >
        {form && (
          <form id="form-fidelidad-programa" onSubmit={guardar} className="space-y-4">
            {error && <p role="alert" className="p-2.5 rounded-control bg-danger-soft border border-danger/20 text-xs text-danger font-semibold">{error}</p>}

            <Field label="Nombre" required>
              <Input type="text" maxLength={100} value={form.nombre} onChange={(e: any) => cambiar('nombre', e.target.value)} />
            </Field>
            <Field label="Descripción" hint="Opcional. Se muestra en la tarjeta del paciente.">
              <Textarea rows={2} maxLength={255} value={form.descripcion} onChange={(e: any) => cambiar('descripcion', e.target.value)} />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field
                label="Sellos requeridos"
                required
                hint={bloqueaSellos ? 'No se puede cambiar mientras haya tarjetas en curso.' : 'Mínimo 2. Al completarlos se gana la sesión gratis.'}
              >
                <Input type="number" inputMode="numeric" min={2} step={1} disabled={bloqueaSellos} value={form.sellosRequeridos} onChange={(e: any) => cambiar('sellosRequeridos', e.target.value)} />
              </Field>
              <Field label="Vigencia de la tarjeta (meses)" hint="Vacío = la tarjeta no vence.">
                <Input type="number" inputMode="numeric" min={1} step={1} value={form.vigenciaMeses} onChange={(e: any) => cambiar('vigenciaMeses', e.target.value)} />
              </Field>
            </div>

            <Field label="Servicio que se regala" required>
              <Select value={form.idServicioPremio} onChange={(e: any) => cambiar('idServicioPremio', e.target.value)}>
                <option value="">Elija un servicio…</option>
                {serviciosElegibles.map(s => <option key={s.id} value={String(s.id)}>{s.nombre}</option>)}
              </Select>
            </Field>

            <fieldset>
              <legend className="block text-xs font-semibold text-fg mb-1.5">Servicios que suman sellos <span className="text-danger" aria-hidden="true">*</span></legend>
              {serviciosElegibles.length === 0 ? (
                <p className="text-xs text-fg-muted">No hay servicios activos en el catálogo.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-48 overflow-y-auto border border-border rounded-control p-2">
                  {serviciosElegibles.map(s => (
                    <label key={s.id} className="flex items-center gap-2.5 min-h-11 px-2 rounded-control hover:bg-surface-muted text-sm text-fg">
                      <input type="checkbox" className="w-5 h-5 shrink-0" checked={form.idsServicios.includes(s.id)} onChange={() => alternarServicio(s.id)} />
                      <span className="min-w-0 break-words">{s.nombre}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Color de fondo">
                <input type="color" aria-label="Color de fondo de la tarjeta" className="w-full h-11 rounded-control border border-border-strong bg-surface cursor-pointer" value={form.colorFondo} onChange={e => cambiar('colorFondo', e.target.value)} />
              </Field>
              <Field label="Color del texto">
                <input type="color" aria-label="Color del texto de la tarjeta" className="w-full h-11 rounded-control border border-border-strong bg-surface cursor-pointer" value={form.colorTexto} onChange={e => cambiar('colorTexto', e.target.value)} />
              </Field>
            </div>

            <div className="rounded-card p-4 text-center" style={{ backgroundColor: form.colorFondo, color: form.colorTexto }} aria-label="Vista previa de la tarjeta">
              <p className="font-bold">{form.nombre || 'Nombre del programa'}</p>
              <div className="mt-3">
                <FidelidadSellos
                  sellos={Math.min(3, Math.max(0, Number(form.sellosRequeridos) - 1))}
                  requeridos={Number(form.sellosRequeridos) >= 2 ? Math.min(Number(form.sellosRequeridos), 30) : 10}
                  colorFondo={form.colorFondo}
                  colorTexto={form.colorTexto}
                  compacto
                />
              </div>
            </div>

            <label className="flex items-center gap-3 min-h-11">
              <input type="checkbox" className="w-5 h-5 shrink-0" checked={form.activo} onChange={e => cambiar('activo', e.target.checked)} />
              <span className="text-sm font-semibold text-fg">Programa activo</span>
            </label>
          </form>
        )}
      </ResponsiveModal>
    </section>
  );
}
