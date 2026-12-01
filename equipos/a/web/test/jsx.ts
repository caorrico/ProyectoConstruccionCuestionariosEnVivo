// Permite importar componentes .tsx en `node --test` sin otro empaquetador: Node quita los tipos
// de los .ts, pero no transforma JSX. Este gancho compila los .tsx con el TypeScript del proyecto
// y resuelve las importaciones sin extensión que usa Vite ('../api' → '../api.ts').
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (contexto.parentURL && /^\.\.?\//.test(especificador) && !/\.[cm]?[jt]sx?$/.test(especificador)) {
      for (const ext of ['.ts', '.tsx']) {
        const url = new URL(especificador + ext, contexto.parentURL);
        if (existsSync(fileURLToPath(url))) return siguiente(url.href, contexto);
      }
    }
    return siguiente(especificador, contexto);
  },
  load(url, contexto, siguiente) {
    if (!url.endsWith('.tsx')) return siguiente(url, contexto);
    const ruta = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(ruta, 'utf8'), {
      fileName: ruta,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
