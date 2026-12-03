import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound, Lock, LockOpen, Users } from 'lucide-react';
import { Company, User } from '../data/mockData';
import { notify, confirmar } from './ui/Feedback';
import { Badge, Button, EmptyState, Field, Input, ResponsiveModal, Select } from './ui';
import { apiJson } from './IntegracionErpCard';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Todas las empresas, incluida la de plataforma. */
  companies: Company[];
  users: User[];
  /** Usuario con la sesión abierta: no puede bloquearse ni restablecerse a sí mismo desde aquí. */
  currentUserId: number;
  /** Empresa preseleccionada al abrir (null: el administrador la escoge). */
  empresaInicialId: number | null;
  /** Se llama tras bloquear/desbloquear, para reflejarlo en el estado de la app. */
  onUsuarioActualizado: (userId: number, cambios: { activo: boolean }) => void;
}

const porTexto = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });
const UMBRAL_BUSCADOR = 8;

/** Mensaje legible; el 404 sin cuerpo JSON significa que el servidor aún no tiene la ruta. */
const mensajeError = (err: any, porDefecto: string) =>
  err?.message === 'Error 404'
    ? 'El servidor aún no tiene esta función; reinícielo o actualícelo.'
    : err?.message || porDefecto;

/** Bloquea/desbloquea usuarios de una empresa cliente y les restablece la contraseña. */
export default function GestionUsuariosModal({
  open,
  onClose,
  companies,
  users,
  currentUserId,
  empresaInicialId,
  onUsuarioActualizado
}: Props) {
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState('');
  // Fila y acción en curso (solo una petición a la vez).
  const [trabajando, setTrabajando] = useState<{ id: number; accion: 'estado' | 'clave' } | null>(null);
  const trabajandoRef = useRef(false);

  // Estado limpio cada vez que se abre (o cambia la empresa preseleccionada).
  useEffect(() => {
    if (!open) return;
    setEmpresaId(empresaInicialId);
    setBusqueda('');
    setTrabajando(null);
    trabajandoRef.current = false;
  }, [open, empresaInicialId]);

  const empresasOrdenadas = useMemo(
    () => [...companies].sort((a, b) => porTexto(a.nombreComercial, b.nombreComercial)),
    [companies]
  );
  const usuariosEmpresa = useMemo(
    () => (empresaId == null ? [] : users.filter(u => u.idCompania === empresaId).sort((a, b) => porTexto(a.nombre, b.nombre))),
    [users, empresaId]
  );
  const usuariosVisibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || usuariosEmpresa.length <= UMBRAL_BUSCADOR) return usuariosEmpresa;
    return usuariosEmpresa.filter(u => [u.nombre, u.usuario, u.correo].some(v => (v || '').toLowerCase().includes(q)));
  }, [usuariosEmpresa, busqueda]);

  const cerrar = () => {
    if (!trabajandoRef.current) onClose();
  };

  /** Ejecuta una sola petición a la vez; `peticion` devuelve el mensaje de éxito. */
  const ejecutar = async (u: User, accion: 'estado' | 'clave', errorPorDefecto: string, peticion: () => Promise<void>) => {
    if (trabajandoRef.current || empresaId == null) return;
    trabajandoRef.current = true;
    setTrabajando({ id: u.id, accion });
    try {
      await peticion();
    } catch (err: any) {
      notify.error(mensajeError(err, errorPorDefecto));
    } finally {
      trabajandoRef.current = false;
      setTrabajando(null);
    }
  };

  const cambiarEstado = async (u: User, activo: boolean) => {
    if (trabajandoRef.current || empresaId == null) return;
    if (!activo) {
      const ok = await confirmar({
        title: `¿Bloquear a ${u.nombre}?`,
        message: `${u.nombre} (${u.usuario}) no podrá ingresar al sistema y se cerrarán sus sesiones abiertas.`,
        confirmText: 'Bloquear',
        tone: 'danger'
      });
      if (!ok) return;
    }
    await ejecutar(u, 'estado', activo ? 'No se pudo desbloquear al usuario.' : 'No se pudo bloquear al usuario.', async () => {
      const r = await apiJson<{ ok: boolean; activo: boolean }>(`/api/saas/usuarios/${u.id}/estado`, {
        method: 'POST',
        body: JSON.stringify({ idCompania: empresaId, activo })
      });
      const nuevoActivo = typeof r?.activo === 'boolean' ? r.activo : activo;
      onUsuarioActualizado(u.id, { activo: nuevoActivo });
      notify.success(nuevoActivo ? `${u.nombre} fue desbloqueado.` : `${u.nombre} fue bloqueado y sus sesiones se cerraron.`);
    });
  };

  const restablecer = async (u: User) => {
    if (trabajandoRef.current || empresaId == null) return;
    const ok = await confirmar({
      title: `¿Restablecer la contraseña de ${u.nombre}?`,
      message:
        `Se enviará una contraseña temporal a ${u.correo}. La contraseña actual dejará de funcionar y se cerrarán sus sesiones abiertas. ` +
        'Al ingresar con ella, se le pedirá crear una contraseña propia. Si el correo no se puede enviar, no se cambia nada.',
      confirmText: 'Restablecer y enviar',
      tone: 'warning'
    });
    if (!ok) return;
    await ejecutar(u, 'clave', 'No se pudo restablecer la contraseña.', async () => {
      const r = await apiJson<{ ok: boolean; correo: string }>(`/api/saas/usuarios/${u.id}/restablecer-contrasena`, {
        method: 'POST',
        body: JSON.stringify({ idCompania: empresaId })
      });
      notify.success(`Contraseña temporal enviada a ${r.correo}.`);
    });
  };

  const ocupado = trabajando !== null;

  return (
    <ResponsiveModal
      open={open}
      onClose={cerrar}
      title="Usuarios de la empresa"
      icon={<Users />}
      size="lg"
      closeDisabled={ocupado}
      footer={<Button variant="ghost" onClick={cerrar} disabled={ocupado}>Cerrar</Button>}
    >
      <div className="space-y-4">
        <Field label="Empresa" required>
          {(p) => (
            <Select
              {...p}
              value={empresaId ?? ''}
              disabled={ocupado}
              onChange={(e) => {
                setEmpresaId(e.target.value ? Number(e.target.value) : null);
                setBusqueda('');
              }}
            >
              <option value="">Seleccione una empresa</option>
              {empresasOrdenadas.map(c => (
                <option key={c.id} value={c.id}>{c.nombreComercial} · {c.identificacion}</option>
              ))}
            </Select>
          )}
        </Field>

        {empresaId == null ? (
          <p className="text-sm text-fg-muted">Seleccione una empresa para ver sus usuarios.</p>
        ) : usuariosEmpresa.length === 0 ? (
          <EmptyState icon={<Users />} title="Sin usuarios" description="Esta empresa no tiene usuarios registrados." />
        ) : (
          <>
            {usuariosEmpresa.length > UMBRAL_BUSCADOR && (
              <Field label="Buscar usuario">
                {(p) => (
                  <Input
                    {...p}
                    type="search"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Nombre, usuario o correo"
                  />
                )}
              </Field>
            )}

            {usuariosVisibles.length === 0 ? (
              <p className="text-sm text-fg-muted" role="status">Ningún usuario coincide con la búsqueda.</p>
            ) : (
              <ul className="divide-y divide-border rounded-control border border-border" aria-label="Usuarios de la empresa">
                {usuariosVisibles.map(u => {
                  const esPropio = u.id === currentUserId;
                  const sinCorreo = !u.correo?.trim();
                  const filaTrabajando = trabajando?.id === u.id;
                  const motivoClave = sinCorreoMotivo(u, sinCorreo);
                  return (
                    <li key={u.id} className="p-3 sm:p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-fg break-words">{u.nombre}</span>
                          <Badge tone={u.activo ? 'success' : 'danger'}>{u.activo ? 'Activo' : 'Bloqueado'}</Badge>
                        </div>
                        <p className="text-sm text-fg-muted break-all">{u.usuario} · {u.rol}</p>
                        <p className="text-sm text-fg-muted break-all">{u.correo?.trim() || 'Sin correo'}</p>
                      </div>

                      <div className="flex flex-col gap-1.5 sm:items-start lg:items-end shrink-0">
                        {esPropio ? (
                          <p className="text-sm font-medium text-fg-muted min-h-11 flex items-center">Su usuario</p>
                        ) : (
                          <>
                            <div className="flex flex-col sm:flex-row gap-2">
                              {u.activo ? (
                                <Button
                                  variant="danger"
                                  className="min-h-11"
                                  loading={filaTrabajando && trabajando?.accion === 'estado'}
                                  disabled={ocupado}
                                  onClick={() => cambiarEstado(u, false)}
                                  icon={<Lock className="w-4 h-4" aria-hidden="true" />}
                                >
                                  Bloquear
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  className="min-h-11"
                                  loading={filaTrabajando && trabajando?.accion === 'estado'}
                                  disabled={ocupado}
                                  onClick={() => cambiarEstado(u, true)}
                                  icon={<LockOpen className="w-4 h-4" aria-hidden="true" />}
                                >
                                  Desbloquear
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                className="min-h-11"
                                loading={filaTrabajando && trabajando?.accion === 'clave'}
                                disabled={ocupado || !!motivoClave}
                                onClick={() => restablecer(u)}
                                icon={<KeyRound className="w-4 h-4" aria-hidden="true" />}
                              >
                                Restablecer contraseña
                              </Button>
                            </div>
                            {motivoClave && <p className="text-xs text-fg-muted">{motivoClave}</p>}
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </ResponsiveModal>
  );
}

/** Motivo (visible) por el que no se puede restablecer la contraseña; cadena vacía si se puede. */
function sinCorreoMotivo(u: User, sinCorreo: boolean): string {
  if (!u.activo) return 'Restablecer no disponible: el usuario está bloqueado.';
  if (sinCorreo) return 'Restablecer no disponible: el usuario no tiene correo.';
  return '';
}
