import React, { useEffect, useState } from 'react';
import { AlertCircle, Edit, ShieldCheck, Trash2, Plus, Lock } from 'lucide-react';
import { Badge, Button, CardBody, CollapsibleSection, EmptyState, Field, IconButton, Input, Select, notify, confirmar } from './ui';
import type { CollapsibleSectionProps } from './ui';
import {
  MODULOS,
  MODULOS_POR_ROL_BASE,
  RUTA_ROLES,
  ROLES_BASE_EDITABLES,
  type DefinicionModulo,
  type GuardarRolPeticion,
  type ModuloId,
  type RolBaseEditable,
  type RolCompania
} from '../utils/rolesModulos';
import { aplicarSeleccion, moduloAplicaAPerfil } from '../utils/accesoModulos';

// Qué significa cada rol base (el rol propio de la empresa parte de uno y solo puede restringir módulos).
const EXPLICACION_ROL_BASE: Record<RolBaseEditable, string> = {
  Profesional: 'Opera la clínica y la facturación: atiende pacientes, agenda y emite comprobantes.',
  Contador: 'Finanzas en solo lectura: consulta facturación, cuentas por pagar y reportes fiscales, sin datos clínicos.'
};

const GRUPOS: DefinicionModulo['grupo'][] = ['Clínica', 'Finanzas', 'Configuración'];

type ModoFormulario = { tipo: 'crear' } | { tipo: 'editar'; rol: RolCompania };

interface RolesManagerProps {
  /** Props del acordeón de la sección (abierta, bloqueada, etc.), tal como las arma CompanySettings. */
  seccion: Omit<CollapsibleSectionProps, 'title' | 'icon' | 'description' | 'actions' | 'badge' | 'className' | 'children'>;
  roles: RolCompania[];
  cargando: boolean;
  error: string | null;
  perfilCompania?: string | null;
  /** Se llama tras crear, editar o borrar un rol: quien lo usa recarga la lista de roles y la sesión. */
  onCambio: () => void;
  /** Avisa si el formulario está abierto (la sección no se puede plegar con un formulario a medio llenar). */
  onEdicionChange?: (editando: boolean) => void;
}

const esRolBaseEditable = (rol: RolCompania): rol is RolCompania & { rolBase: RolBaseEditable } =>
  rol.editable && (ROLES_BASE_EDITABLES as readonly string[]).includes(rol.rolBase);

export default function RolesManager({ seccion, roles, cargando, error, perfilCompania, onCambio, onEdicionChange }: RolesManagerProps) {
  const [modo, setModo] = useState<ModoFormulario | null>(null);
  const [nombre, setNombre] = useState('');
  const [rolBase, setRolBase] = useState<RolBaseEditable>('Profesional');
  const [modulos, setModulos] = useState<ModuloId[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null);

  useEffect(() => {
    onEdicionChange?.(modo !== null);
  }, [modo, onEdicionChange]);

  const permitidosDeBase = (base: RolBaseEditable) => MODULOS_POR_ROL_BASE[base];
  // Módulos que se ofrecen: los que permite el rol base y que aplican al perfil de la empresa.
  const visiblesDeBase = (base: RolBaseEditable) =>
    MODULOS.filter(m => permitidosDeBase(base).includes(m.id) && moduloAplicaAPerfil(m.id, perfilCompania));

  const abrirCrear = () => {
    setModo({ tipo: 'crear' });
    setNombre('');
    setRolBase('Profesional');
    setModulos(visiblesDeBase('Profesional').map(m => m.id));
    setErrorFormulario(null);
  };

  const abrirEditar = (rol: RolCompania) => {
    if (!esRolBaseEditable(rol)) return;
    setModo({ tipo: 'editar', rol });
    setNombre(rol.nombre);
    setRolBase(rol.rolBase);
    setModulos([...rol.modulos]);
    setErrorFormulario(null);
  };

  const cerrarFormulario = () => {
    setModo(null);
    setErrorFormulario(null);
  };

  const cambiarRolBase = (base: RolBaseEditable) => {
    setRolBase(base);
    // Al cambiar de base se quitan los módulos que esa base no permite y se marcan los que ofrece.
    setModulos(visiblesDeBase(base).map(m => m.id));
  };

  const alternarModulo = (id: ModuloId, marcado: boolean) => {
    setModulos(prev => marcado ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter(m => m !== id));
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modo) return;
    const nombreLimpio = nombre.trim();
    const editaBase = modo.tipo === 'editar' && modo.rol.esSistema;
    if (!editaBase && !nombreLimpio) {
      setErrorFormulario('Escriba el nombre del rol.');
      return;
    }
    // Solo se envían módulos que el rol base permite; los ocultos por el perfil de la empresa se conservan.
    const permitidos = permitidosDeBase(rolBase);
    const modulosEnvio = modulos.filter(m => permitidos.includes(m));

    let url = RUTA_ROLES;
    let metodo: 'POST' | 'PUT' = 'POST';
    let cuerpo: GuardarRolPeticion | { modulos: ModuloId[] } = { nombre: nombreLimpio, rolBase, modulos: modulosEnvio };
    if (modo.tipo === 'editar') {
      metodo = 'PUT';
      if (modo.rol.esSistema) {
        url = `${RUTA_ROLES}/base/${modo.rol.rolBase}`;
        cuerpo = { modulos: modulosEnvio };
      } else {
        url = `${RUTA_ROLES}/${modo.rol.id}`;
      }
    }

    setGuardando(true);
    setErrorFormulario(null);
    try {
      const res = await fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorFormulario(data?.error || 'No se pudo guardar el rol.');
        return;
      }
      notify.success(modo.tipo === 'crear' ? `Rol «${nombreLimpio}» creado.` : 'Rol actualizado.');
      cerrarFormulario();
      onCambio();
    } catch {
      setErrorFormulario('Error de conexión al guardar el rol.');
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (rol: RolCompania) => {
    const ok = await confirmar({
      title: `¿Eliminar el rol «${rol.nombre}»?`,
      message: rol.usuarios > 0
        ? `Tiene ${rol.usuarios} ${rol.usuarios === 1 ? 'usuario asignado' : 'usuarios asignados'}: primero cámbieles el rol.`
        : 'Esta acción no se puede deshacer.',
      confirmText: 'Eliminar',
      tone: 'danger'
    });
    if (!ok) return;
    try {
      const res = await fetch(`${RUTA_ROLES}/${rol.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 409: el rol aún tiene usuarios asignados; se muestra el mensaje del servidor.
        notify.error(data?.error || 'No se pudo eliminar el rol.');
        return;
      }
      notify.success(`Rol «${rol.nombre}» eliminado.`);
      onCambio();
    } catch {
      notify.error('Error de conexión al eliminar el rol.');
    }
  };

  const resumenModulos = (rol: RolCompania): string => {
    if (!rol.editable) return 'Acceso completo';
    const base: RolBaseEditable = rol.rolBase === 'Contador' ? 'Contador' : 'Profesional';
    const total = visiblesDeBase(base).length;
    const asignados = rol.modulos.filter(m => moduloAplicaAPerfil(m, perfilCompania) && permitidosDeBase(base).includes(m)).length;
    return `${asignados} de ${total} módulos`;
  };

  const editandoBase = modo?.tipo === 'editar' && modo.rol.esSistema;
  const visibles = visiblesDeBase(rolBase);
  const idsVisibles = visibles.map(m => m.id);
  const afectados = modo?.tipo === 'editar' ? modo.rol.usuarios : 0;

  return (
    <CollapsibleSection
      {...seccion}
      icon={<ShieldCheck />}
      title="Roles y accesos"
      description="Define a qué módulos entra cada rol de tu empresa."
      actions={!modo ? (
        <Button size="sm" onClick={abrirCrear} icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
          Nuevo rol
        </Button>
      ) : undefined}
    >
      <CardBody className="space-y-5">
        <p className="p-3 rounded-control bg-info-soft border border-info/20 text-info text-sm flex items-start gap-2" role="note">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="min-w-0">
            Aquí solo eliges a qué módulos entra cada rol. Lo que se puede hacer dentro de cada módulo depende del rol base:
            por ejemplo, solo el Administrador anula facturas y el Contador siempre es de solo lectura.
          </span>
        </p>

        {error && (
          <p className="p-3 rounded-control bg-danger-soft border border-danger/20 text-danger text-sm flex items-start gap-2" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0">{error}</span>
          </p>
        )}

        {modo && (
          <form onSubmit={guardar} className="-mx-4 sm:mx-0 px-4 py-5 sm:p-5 bg-surface-muted/50 border-y sm:border border-border sm:rounded-card space-y-5" aria-label={modo.tipo === 'crear' ? 'Nuevo rol' : `Editar el rol ${modo.rol.nombre}`}>
            <h4 className="text-sm font-semibold text-fg">
              {modo.tipo === 'crear' ? 'Nuevo rol' : `Editar el rol ${modo.rol.nombre}`}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <Field label="Nombre del rol" required hint={editandoBase ? 'Los roles base no se renombran.' : undefined}>
                <Input type="text" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={editandoBase || guardando} />
              </Field>
              <Field
                label="Rol base"
                required
                hint={modo.tipo === 'editar' ? 'El rol base no se puede cambiar una vez creado el rol.' : EXPLICACION_ROL_BASE[rolBase]}
              >
                <Select value={rolBase} onChange={(e) => cambiarRolBase(e.target.value as RolBaseEditable)} disabled={modo.tipo === 'editar' || guardando}>
                  {ROLES_BASE_EDITABLES.map(r => <option key={r} value={r}>{r}</option>)}
                </Select>
              </Field>
            </div>
            {modo.tipo === 'editar' && (
              <p className="text-xs text-fg-muted">{EXPLICACION_ROL_BASE[rolBase]}</p>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p id="roles-modulos-titulo" className="text-xs font-semibold text-fg">Módulos a los que entra</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setModulos(prev => aplicarSeleccion(prev, idsVisibles, true))} disabled={guardando}>
                    Marcar todos
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setModulos(prev => aplicarSeleccion(prev, idsVisibles, false))} disabled={guardando}>
                    Ninguno
                  </Button>
                </div>
              </div>

              <div role="group" aria-labelledby="roles-modulos-titulo" className="space-y-4">
                {GRUPOS.map(grupo => {
                  const delGrupo = visibles.filter(m => m.grupo === grupo);
                  if (delGrupo.length === 0) return null;
                  return (
                    <fieldset key={grupo} className="min-w-0">
                      <legend className="text-xs font-semibold text-fg-muted uppercase tracking-wide mb-1">{grupo}</legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                        {delGrupo.map(m => (
                          <label key={m.id} htmlFor={`rol-modulo-${m.id}`} className="flex items-start gap-3 min-h-10 py-1 cursor-pointer text-sm text-fg">
                            <input
                              id={`rol-modulo-${m.id}`}
                              type="checkbox"
                              className="mt-0.5 w-5 h-5 shrink-0 accent-brand-solid"
                              checked={modulos.includes(m.id)}
                              onChange={(e) => alternarModulo(m.id, e.target.checked)}
                              disabled={guardando}
                            />
                            <span>{m.nombre}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  );
                })}
              </div>
              {modulos.filter(m => idsVisibles.includes(m)).length === 0 && (
                <p className="text-xs text-fg-muted">Sin módulos, quien tenga este rol solo verá Mi Perfil y el Manual de Usuario.</p>
              )}
            </div>

            {modo.tipo === 'editar' && (
              <p className="text-sm text-fg-muted" role="note">
                {afectados === 0
                  ? 'Ningún usuario tiene este rol por ahora.'
                  : `Este cambio afecta a ${afectados} ${afectados === 1 ? 'usuario' : 'usuarios'} con este rol (activos e inactivos).`}
              </p>
            )}

            {errorFormulario && (
              <p className="text-sm font-medium text-danger flex items-start gap-1.5" role="alert">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{errorFormulario}</span>
              </p>
            )}

            <div className="flex gap-2 sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button variant="outline" onClick={cerrarFormulario} disabled={guardando}>Cancelar</Button>
              <Button type="submit" loading={guardando}>{modo.tipo === 'crear' ? 'Crear rol' : 'Guardar cambios'}</Button>
            </div>
          </form>
        )}

        {cargando && roles.length === 0 ? (
          <p className="text-sm text-fg-muted" role="status">Cargando roles…</p>
        ) : roles.length === 0 ? (
          !error && <EmptyState icon={<ShieldCheck />} title="Sin roles" description="No se encontraron roles para esta empresa." />
        ) : (
          <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
            {roles.map(rol => (
              <li key={`${rol.rolBase}-${rol.id ?? 'base'}-${rol.nombre}`} className="flex items-center gap-3 px-3 py-2.5 sm:px-4 sm:py-3 bg-surface">
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-sm text-fg flex items-center gap-1.5 min-w-0">
                    <span className="truncate" title={rol.nombre}>{rol.nombre}</span>
                    {!rol.editable && <Lock className="w-3.5 h-3.5 shrink-0 text-fg-muted" aria-label="Rol fijo" />}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone={rol.rolBase === 'Administrador' ? 'brand' : rol.rolBase === 'Contador' ? 'info' : 'neutral'}>
                      {rol.esSistema ? 'Rol base' : `Base: ${rol.rolBase}`}
                    </Badge>
                    <Badge tone="neutral">{rol.usuarios} {rol.usuarios === 1 ? 'usuario' : 'usuarios'}</Badge>
                    <Badge tone={rol.editable ? 'success' : 'brand'}>{resumenModulos(rol)}</Badge>
                    {!rol.editable && <span className="text-xs text-fg-muted">Fijo: no se edita</span>}
                  </span>
                </div>
                {esRolBaseEditable(rol) && (
                  <IconButton
                    label={`Editar el rol ${rol.nombre}`}
                    icon={<Edit className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => abrirEditar(rol)}
                    disabled={modo !== null}
                  />
                )}
                {!rol.esSistema && rol.editable && (
                  <IconButton
                    label={`Eliminar el rol ${rol.nombre}`}
                    icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => eliminar(rol)}
                    disabled={modo !== null}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </CollapsibleSection>
  );
}
