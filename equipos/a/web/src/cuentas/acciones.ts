// RF-02 / RN-03: qué puede hacer el administrador con cada cuenta verificada. Refleja las transiciones de M1,
// que sigue siendo quien decide; la interfaz solo evita ofrecer botones que el servidor rechazaría.
export type Estado = 'PENDIENTE' | 'ACTIVA' | 'RECHAZADA' | 'SUSPENDIDA';
export type Accion = 'approve' | 'reject' | 'suspend' | 'reactivate';

export interface Cuenta { user_id: string; nombres: string; apellidos: string; correo: string; status: Estado; created_at: string }

export const ESTADOS: readonly { estado: Estado; titulo: string }[] = [
  { estado: 'PENDIENTE', titulo: 'Por revisar' },
  { estado: 'ACTIVA', titulo: 'Activas' },
  { estado: 'SUSPENDIDA', titulo: 'Suspendidas' },
  { estado: 'RECHAZADA', titulo: 'Rechazadas' },
];

export const ACCIONES: Record<Accion, { texto: string; pideMotivo: boolean; hecho: string }> = {
  approve: { texto: 'Aprobar', pideMotivo: false, hecho: 'aprobada' },
  reject: { texto: 'Rechazar', pideMotivo: true, hecho: 'rechazada' },
  suspend: { texto: 'Suspender', pideMotivo: true, hecho: 'suspendida' },
  reactivate: { texto: 'Reactivar', pideMotivo: false, hecho: 'reactivada' },
};

const POR_ESTADO: Record<Estado, Accion[]> = {
  PENDIENTE: ['approve', 'reject'],
  ACTIVA: ['suspend'],
  SUSPENDIDA: ['reactivate'],
  RECHAZADA: [],
};

export const accionesPara = (estado: Estado): Accion[] => POR_ESTADO[estado] ?? [];

/** Fecha corta en español para la lista ("3 nov 2026"). */
export const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Guayaquil' }).format(new Date(iso));
