import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { consultar, enviar } from '../api';
import { ACCIONES, accionesPara, ESTADOS, fechaCorta, type Accion, type Cuenta, type Estado } from './acciones';
import { Mensaje, type Aviso } from './Pantallas';

// RF-02: el administrador aprueba, rechaza, suspende y reactiva cuentas docentes verificadas.
// Cada estado tiene su pestaña con nombre en texto; M1 audita y notifica cada resolución.
function Resolucion({ cuenta, accion, alTerminar }: { cuenta: Cuenta; accion: Accion; alTerminar: (a: Aviso, cambio: boolean) => void }) {
  const { texto, pideMotivo, hecho } = ACCIONES[accion];
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const idMotivo = `motivo-${cuenta.user_id}`;

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (pideMotivo && !motivo.trim()) return setError('Escribe el motivo; se enviará a la persona por correo');
    setEnviando(true);
    const r = await enviar(`/api/v1/accounts/${cuenta.user_id}/${accion}`, pideMotivo ? { motivo } : {});
    setEnviando(false);
    if (r.errores.motivo) return setError(r.errores.motivo);
    alTerminar(r.ok ? { tipo: 'exito', texto: `Cuenta de ${cuenta.correo} ${hecho}. Se le avisó por correo.` } : { tipo: 'error', texto: r.mensaje }, r.ok);
  }

  return (
    <form className="resolucion" onSubmit={confirmar} noValidate>
      {pideMotivo && (
        <div className="campo">
          <label htmlFor={idMotivo}>Motivo para {texto.toLowerCase()} (obligatorio)</label>
          <textarea id={idMotivo} value={motivo} maxLength={500} rows={3} autoFocus aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${idMotivo}-error` : undefined} onChange={e => setMotivo(e.target.value)} />
          {error && <span id={`${idMotivo}-error`} className="error-campo">{error}</span>}
        </div>
      )}
      <button type="submit" className="boton" disabled={enviando} autoFocus={!pideMotivo}>{enviando ? 'Guardando…' : `Confirmar: ${texto}`}</button>{' '}
      <button type="button" className="boton boton-secundario" onClick={() => alTerminar(null, false)}>Cancelar</button>
    </form>
  );
}

export function PanelAdministracion() {
  const [estado, setEstado] = useState<Estado>('PENDIENTE');
  const [cuentas, setCuentas] = useState<Cuenta[] | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [abierta, setAbierta] = useState<{ id: string; accion: Accion } | null>(null);
  const [sinSesion, setSinSesion] = useState(false);
  const ultima = useRef(0);

  // Solo se aplica la respuesta de la última consulta, aunque se cambie de pestaña rápido.
  const cargar = useCallback(async (e: Estado) => {
    const n = ++ultima.current;
    setCuentas(null);
    const r = await consultar<{ items: Cuenta[] }>(`/api/v1/accounts?status=${e}`);
    if (n !== ultima.current) return;
    if (!r.ok) setAviso({ tipo: 'error', texto: r.mensaje });
    setSinSesion(r.status === 401 || r.status === 403);
    setCuentas(r.datos?.items ?? []);
  }, []);
  useEffect(() => void cargar(estado), [estado, cargar]);

  const terminar = (a: Aviso, cambio: boolean) => {
    setAbierta(null);
    setAviso(a);
    if (cambio) void cargar(estado);
  };
  const titulo = ESTADOS.find(e => e.estado === estado)!.titulo;

  return (
    <section className="tarjeta tarjeta-lavanda" aria-labelledby="titulo">
      <h1 id="titulo">Administración de cuentas</h1>
      <div className="pestanas" role="group" aria-label="Filtrar por estado">
        {ESTADOS.map(e => (
          <button key={e.estado} type="button" aria-pressed={e.estado === estado} onClick={() => { setAviso(null); setEstado(e.estado); }}>
            {e.titulo}
          </button>
        ))}
      </div>
      <Mensaje aviso={aviso} />
      {sinSesion && <p><a href="/cuentas/ingresar">Iniciar sesión como administrador</a></p>}
      <h2>{titulo}</h2>
      {cuentas === null ? <p role="status">Cargando cuentas…</p> : cuentas.length === 0 ? <p>No hay cuentas en este estado.</p> : (
        <ul className="lista-cuentas">
          {cuentas.map(c => (
            <li key={c.user_id} className="cuenta">
              <p><strong>{c.nombres} {c.apellidos}</strong><br />{c.correo}<br />
                <small>Registrada el {fechaCorta(c.created_at)} · Estado: {c.status}</small></p>
              {abierta?.id === c.user_id ? <Resolucion cuenta={c} accion={abierta.accion} alTerminar={terminar} /> : (
                <div className="acciones">
                  {accionesPara(c.status).map(a => (
                    <button key={a} type="button" className={`boton ${a === 'approve' || a === 'reactivate' ? '' : 'boton-secundario'}`}
                      aria-label={`${ACCIONES[a].texto} la cuenta de ${c.correo}`} onClick={() => setAbierta({ id: c.user_id, accion: a })}>
                      {ACCIONES[a].texto}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
