import { confirmar } from '../components/ui/Feedback';

// Cuando una operación toca un período del D-104/D-101 ya cerrado, el servidor responde 409 con
// { requiereConfirmacion: 'PERIODO_CERRADO' }. Aquí se le muestra su mensaje al usuario y, si acepta,
// se reenvía la misma petición con confirmarPeriodoCerrado: true.

/** El usuario canceló el diálogo de período cerrado: no es un error que deba mostrarse. */
export class OperacionCancelada extends Error {
  constructor() {
    super('Operación cancelada.');
    this.name = 'OperacionCancelada';
  }
}

export interface RespuestaJson<T = any> {
  ok: boolean;
  status: number;
  data: T;
}

/** POST JSON con el flujo de confirmación de período cerrado. Lanza OperacionCancelada si el usuario cancela. */
export async function postConConfirmacionPeriodo<T = any>(url: string, body: Record<string, unknown>): Promise<RespuestaJson<T>> {
  const enviar = async (cuerpo: Record<string, unknown>): Promise<RespuestaJson<T>> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  const primera = await enviar(body);
  if (primera.status === 409 && (primera.data as any)?.requiereConfirmacion === 'PERIODO_CERRADO') {
    const aceptar = await confirmar({
      title: 'Período fiscal cerrado',
      message: (primera.data as any).error || 'Esta operación afecta un período fiscal ya cerrado.',
      confirmText: 'Continuar de todas formas',
      cancelText: 'Cancelar',
      tone: 'warning'
    });
    if (!aceptar) throw new OperacionCancelada();
    return enviar({ ...body, confirmarPeriodoCerrado: true });
  }
  return primera;
}
