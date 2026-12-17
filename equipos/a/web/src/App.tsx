import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { consultar, enviar } from './api';
import { PanelAdministracion } from './cuentas/Administracion';
import { PaginaCuentas } from './cuentas/Pantallas';
import { EditorCuestionario } from './cuestionarios/Editor';
import { ImportarCuestionario } from './cuestionarios/Importar';
import { ListaCuestionarios } from './cuestionarios/Lista';
import { idCuestionario, navegar, resolverRuta, RUTA_INICIAL, type Ruta } from './rutas';

export type Perfil = { user_id: string; correo: string; nombres: string; apellidos: string; roles: string[] };

function rutaActual(): Ruta {
  const ruta = resolverRuta(window.location.pathname);
  if (ruta) return ruta;
  window.history.replaceState(null, '', RUTA_INICIAL);
  return resolverRuta(RUTA_INICIAL)!;
}

function Enlace({ a, actual, children, externo }: { a: string; actual: boolean; children: ReactNode; externo?: boolean }) {
  const alPulsar = (e: MouseEvent<HTMLAnchorElement>) => {
    if (externo || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    navegar(a);
  };
  return <a href={a} onClick={alPulsar} aria-current={actual ? 'page' : undefined}>{children}</a>;
}

const PUBLICAS = ['ingresar', 'registro', 'verificar', 'recuperar', 'restablecer'];

export function App() {
  const [ruta, setRuta] = useState(rutaActual);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);

  useEffect(() => {
    const alCambiar = () => setRuta(rutaActual());
    window.addEventListener('popstate', alCambiar);
    return () => window.removeEventListener('popstate', alCambiar);
  }, []);
  useEffect(() => { void consultar<Perfil>('/api/v1/auth/me').then(r => setPerfil(r.datos ?? null)); }, [ruta.seccion, ruta.pagina]);

  const publica = ruta.seccion === 'cuentas' && PUBLICAS.includes(ruta.pagina);
  // Las páginas privadas llevan al inicio de sesión cuando no hay sesión vigente.
  useEffect(() => { if (perfil === null && !publica) navegar('/cuentas/ingresar'); }, [perfil, publica]);
  const docente = perfil?.roles.includes('DOCENTE');
  const admin = perfil?.roles.includes('ADMINISTRADOR');

  async function salir() {
    await enviar('/api/v1/auth/logout', {});
    setPerfil(null);
    navegar('/cuentas/ingresar');
  }

  return (
    <>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      {!publica && (
        <header className="cabecera barra">
          <div className="barra-interior">
            <a className="marca" href={admin && !docente ? '/cuentas/administracion' : '/cuestionarios'}><span className="marca-logo" aria-hidden="true">?</span>Cuestionarios en Vivo</a>
            <nav className="navegacion" aria-label="Secciones">
              {docente && <Enlace a="/cuestionarios" actual={ruta.seccion === 'cuestionarios'}>Mis cuestionarios</Enlace>}
              {docente && <Enlace a="/partidas/historial" actual={false} externo>Historial y reportes</Enlace>}
              {admin && <Enlace a="/cuentas/administracion" actual={ruta.pagina === 'administracion'}>Cuentas docentes</Enlace>}
              {admin && <Enlace a="/admin/partidas" actual={false} externo>Monitoreo de partidas</Enlace>}
              {perfil && (
                <span className="usuario">
                  <span className="avatar" aria-hidden="true">{`${perfil.nombres[0] ?? ''}${perfil.apellidos[0] ?? ''}`.toUpperCase()}</span>
                  <span className="usuario-nombre">{perfil.nombres} {perfil.apellidos}</span>
                  <button type="button" className="enlace-nav" onClick={() => void salir()}>Salir</button>
                </span>
              )}
            </nav>
          </div>
        </header>
      )}
      <main id="contenido" tabIndex={-1}>
        {ruta.seccion === 'cuentas' && ruta.pagina === 'administracion' ? (
          <PanelAdministracion />
        ) : ruta.seccion === 'cuentas' ? (
          <PaginaCuentas key={ruta.pagina} pagina={ruta.pagina} />
        ) : ruta.pagina === 'importar' ? (
          <ImportarCuestionario />
        ) : idCuestionario(ruta) ? (
          <EditorCuestionario key={ruta.pagina} id={ruta.pagina} />
        ) : (
          <ListaCuestionarios />
        )}
      </main>
      <footer className="pie">Universidad de las Fuerzas Armadas ESPE · Cuestionarios en Vivo</footer>
    </>
  );
}
