import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Company, User } from '../data/mockData';
import { notify } from './ui/Feedback';
import { Button, Field, ResponsiveModal, Select } from './ui';
import { apiJson } from './IntegracionErpCard';

interface Props {
  open: boolean;
  onClose: () => void;
  companies: Company[];
  users: User[];
  /** Empresa preseleccionada al abrir (null: el administrador la escoge). */
  empresaInicialId: number | null;
}

const porTexto = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

/** Restablece la contraseña de un usuario de una empresa cliente: se envía una temporal a su correo. */
export default function RestablecerContrasenaModal({ open, onClose, companies, users, empresaInicialId }: Props) {
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [usuarioId, setUsuarioId] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);

  // Estado limpio cada vez que se abre (o cambia la empresa preseleccionada).
  useEffect(() => {
    if (!open) return;
    setEmpresaId(empresaInicialId);
    setUsuarioId(null);
    setEnviando(false);
    enviandoRef.current = false;
  }, [open, empresaInicialId]);

  const empresasOrdenadas = useMemo(
    () => [...companies].sort((a, b) => porTexto(a.nombreComercial, b.nombreComercial)),
    [companies]
  );
  const usuariosEmpresa = useMemo(
    () => (empresaId == null ? [] : users.filter(u => u.idCompania === empresaId).sort((a, b) => porTexto(a.nombre, b.nombre))),
    [users, empresaId]
  );
  const usuario = usuariosEmpresa.find(u => u.id === usuarioId) ?? null;

  const motivoBloqueo = (u: User) => (!u.activo ? 'inactivo' : !u.correo?.trim() ? 'sin correo' : '');

  const cerrar = () => {
    if (!enviandoRef.current) onClose();
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviandoRef.current || !usuario || empresaId == null) return;
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const r = await apiJson<{ ok: boolean; correo: string }>(`/api/saas/usuarios/${usuario.id}/restablecer-contrasena`, {
        method: 'POST',
        body: JSON.stringify({ idCompania: empresaId })
      });
      notify.success(`Contraseña temporal enviada a ${r.correo}.`);
      enviandoRef.current = false;
      setEnviando(false);
      onClose();
    } catch (err: any) {
      const mensaje = err?.message === 'Error 404'
        ? 'El servidor aún no tiene esta función; reinícielo o actualícelo.'
        : err?.message || 'No se pudo restablecer la contraseña.';
      notify.error(mensaje);
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={cerrar}
      title="Restablecer contraseña"
      icon={<KeyRound />}
      size="md"
      closeDisabled={enviando}
      footer={
        <>
          <Button variant="ghost" onClick={cerrar} disabled={enviando}>Cancelar</Button>
          <Button type="submit" form="form-restablecer-contrasena" loading={enviando} disabled={!usuario || !!motivoBloqueo(usuario)}>
            Restablecer y enviar
          </Button>
        </>
      }
    >
      <form id="form-restablecer-contrasena" onSubmit={enviar} className="space-y-4">
        <Field label="Empresa" required>
          {(p) => (
            <Select
              {...p}
              value={empresaId ?? ''}
              disabled={enviando}
              onChange={(e) => {
                setEmpresaId(e.target.value ? Number(e.target.value) : null);
                setUsuarioId(null);
              }}
            >
              <option value="">Seleccione una empresa</option>
              {empresasOrdenadas.map(c => (
                <option key={c.id} value={c.id}>{c.nombreComercial} · {c.identificacion}</option>
              ))}
            </Select>
          )}
        </Field>

        <Field
          label="Usuario"
          required
          hint={empresaId == null ? 'Primero seleccione una empresa.' : undefined}
          error={empresaId != null && usuariosEmpresa.length === 0 ? 'Esta empresa no tiene usuarios registrados.' : undefined}
        >
          {(p) => (
            <Select
              {...p}
              value={usuarioId ?? ''}
              disabled={enviando || empresaId == null || usuariosEmpresa.length === 0}
              onChange={(e) => setUsuarioId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Seleccione un usuario</option>
              {usuariosEmpresa.map(u => {
                const motivo = motivoBloqueo(u);
                return (
                  <option key={u.id} value={u.id} disabled={!!motivo}>
                    {u.nombre} ({u.usuario}) · {u.rol}{motivo ? ` — ${motivo}` : ''}
                  </option>
                );
              })}
            </Select>
          )}
        </Field>

        {usuario && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm rounded-control border border-border bg-surface-muted/60 p-3">
            <div className="min-w-0">
              <dt className="text-xs text-fg-muted">Nombre</dt>
              <dd className="font-semibold text-fg break-words">{usuario.nombre}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-fg-muted">Usuario</dt>
              <dd className="font-semibold text-fg break-all">{usuario.usuario}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-fg-muted">Correo de envío</dt>
              <dd className="font-semibold text-fg break-all">{usuario.correo}</dd>
            </div>
          </dl>
        )}

        <p className="text-xs text-fg-muted">
          Se enviará una contraseña temporal al correo del usuario. La contraseña actual dejará de funcionar y se cerrarán sus
          sesiones abiertas. Al ingresar con ella, se le pedirá crear una contraseña propia. Si el correo no se puede
          enviar, no se cambia nada.
        </p>
      </form>
    </ResponsiveModal>
  );
}
