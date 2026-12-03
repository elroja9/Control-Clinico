import { LogOut } from 'lucide-react';
import { Button } from './ui/Button';
import CambiarContrasena from './CambiarContrasena';

interface Props {
  /** Se llama cuando la contraseña propia ya quedó guardada. */
  onListo: () => void;
  onCerrarSesion: () => void;
}

/**
 * Pantalla completa que bloquea la app mientras el usuario tenga una contraseña temporal
 * (alta o restablecimiento). El servidor también rechaza toda la API hasta que la cambie.
 */
export default function CambioContrasenaObligatorio({ onListo, onCerrarSesion }: Props) {
  return (
    <div className="min-h-screen min-h-dvh bg-bg font-sans text-fg overflow-y-auto">
      <main className="min-h-dvh flex flex-col items-center px-4 sm:px-8 pt-safe pb-safe">
        <div className="w-full max-w-xl py-8 my-auto">
          <div className="text-center mb-6">
            <img src="/logo-tuanis-192.webp" alt="" width={64} height={64} className="w-16 h-16 mx-auto mb-3" />
            <h1 className="text-title font-semibold tracking-tight">Cree su contraseña</h1>
            <p className="text-sm text-fg-muted mt-1.5 max-w-sm mx-auto">
              Su contraseña es temporal. Cree una propia para continuar.
            </p>
          </div>

          <CambiarContrasena
            titulo="Contraseña propia"
            descripcion="Escriba la contraseña temporal que recibió y elija una nueva."
            etiquetaActual="Contraseña temporal"
            onListo={onListo}
          />

          <div className="mt-4 text-center">
            <Button variant="ghost" onClick={onCerrarSesion} icon={<LogOut className="w-4 h-4" aria-hidden="true" />}>
              Cerrar sesión
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
