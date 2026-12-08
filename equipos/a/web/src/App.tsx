import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { PanelAdministracion } from './cuentas/Administracion';
import { PaginaCuentas } from './cuentas/Pantallas';
import { EditorCuestionario } from './cuestionarios/Editor';
import { ImportarCuestionario } from './cuestionarios/Importar';
import { ListaCuestionarios } from './cuestionarios/Lista';
import { idCuestionario, navegar, resolverRuta, RUTA_INICIAL, type Ruta } from './rutas';

function rutaActual(): Ruta {
  const ruta = resolverRuta(window.location.pathname);
  if (ruta) return ruta;
  window.history.replaceState(null, '', RUTA_INICIAL);
  return resolverRuta(RUTA_INICIAL)!;
}

function Enlace({ a, actual, children }: { a: string; actual: boolean; children: ReactNode }) {
  const alPulsar = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    navegar(a);
  };
  return (
    <a href={a} onClick={alPulsar} aria-current={actual ? 'page' : undefined}>
      {children}
    </a>
  );
}

export function App() {
  const [ruta, setRuta] = useState(rutaActual);

  useEffect(() => {
    const alCambiar = () => setRuta(rutaActual());
    window.addEventListener('popstate', alCambiar);
    return () => window.removeEventListener('popstate', alCambiar);
  }, []);

  return (
    <>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <header className="cabecera">
        <span className="marca">Cuestionarios en Vivo</span>
        <nav aria-label="Secciones">
          <Enlace a="/cuentas/ingresar" actual={ruta.seccion === 'cuentas'}>Cuentas</Enlace>
          <Enlace a="/cuestionarios" actual={ruta.seccion === 'cuestionarios'}>Mis cuestionarios</Enlace>
        </nav>
      </header>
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
    </>
  );
}
