// RF-05 / RN-06: carga de archivos para importar preguntas. Cada solicitud recibe su propia
// carpeta temporal, que se borra al terminar, tanto si la importación sale bien como si falla
// (archivo rechazado, error de multer o excepción inesperada). El archivo se escribe en disco
// solo después de que DocenteGuard aprueba la sesión, y nunca se ejecuta: se lee como bytes.
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  BadRequestException, CallHandler, Controller, ExecutionContext, HttpCode, HttpException, Injectable, NestInterceptor,
  PayloadTooLargeException, Post, UnprocessableEntityException, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { catchError, concatMap, finalize, type Observable } from 'rxjs';
import type { SolicitudAutenticada } from '../cuentas/autenticacion';
import { DocenteGuard } from '../cuestionarios/identidad';
import { ErrorImportacion, importarTxt, LIMITE_BYTES, verificarArchivo } from './archivo';
import { importarDocx } from './docx';
import { importarPdf } from './pdf';

type SolicitudCarga = SolicitudAutenticada & { dirTemporal?: string };
type ArchivoSubido = { originalname: string; path: string; size: number };

export const raizTemporal = (env: NodeJS.ProcessEnv = process.env) => env.IMPORT_TMP_DIR || tmpdir();
const MENSAJE_GRANDE = `El archivo supera el máximo de ${LIMITE_BYTES / 1048576} MB`;

// Motor de almacenamiento de multer: escribe en la carpeta temporal de la solicitud.
// Si multer aborta (por ejemplo, al pasar el límite de tamaño), llama a _removeFile.
const almacenTemporal = {
  _handleFile(req: SolicitudCarga, file: { stream: Readable }, cb: (e: Error | null, info?: Partial<ArchivoSubido>) => void) {
    if (!req.dirTemporal) return cb(new Error('Falta la carpeta temporal de la solicitud'));
    const path = join(req.dirTemporal, 'subida');
    let size = 0;
    file.stream.on('data', (trozo: Buffer) => { size += trozo.length; });
    pipeline(file.stream, createWriteStream(path, { flags: 'wx' })).then(() => cb(null, { path, size }), cb);
  },
  _removeFile(_req: Request, file: { path?: string }, cb: (e: Error | null) => void) {
    if (!file.path) return cb(null);
    unlink(file.path).then(() => cb(null), () => cb(null));
  },
};

// Crea la carpeta temporal antes de multer y la borra antes de responder, con éxito o con error.
// También traduce al español los errores de formulario que genera multer.
@Injectable()
export class TemporalesInterceptor implements NestInterceptor {
  async intercept(contexto: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = contexto.switchToHttp().getRequest<SolicitudCarga>();
    const dir = await mkdtemp(join(raizTemporal(), 'cv-import-'));
    req.dirTemporal = dir;
    const limpiar = () => rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    return next.handle().pipe(
      concatMap(async r => { await limpiar(); return r; }),
      catchError(async e => { await limpiar(); throw traducir(e); }),
      finalize(() => void limpiar()), // por si el cliente corta la conexión
    );
  }
}

function traducir(e: unknown): unknown {
  if (e instanceof PayloadTooLargeException) {
    return new PayloadTooLargeException({ statusCode: 413, code: 'ARCHIVO_GRANDE', message: MENSAJE_GRANDE });
  }
  if (e instanceof BadRequestException && !(e.getResponse() as { code?: string }).code) {
    return new BadRequestException({ statusCode: 400, code: 'FORMULARIO_INVALIDO', message: 'Envía un solo archivo en el campo «file» de un formulario multipart' });
  }
  return e;
}

function respuestaDeError(e: ErrorImportacion): HttpException {
  const cuerpo = { code: e.codigo, message: e.message };
  return e.codigo === 'ARCHIVO_GRANDE'
    ? new PayloadTooLargeException({ statusCode: 413, ...cuerpo })
    : new UnprocessableEntityException({ statusCode: 422, ...cuerpo });
}

@Controller('api/v1/quizzes/import')
@UseGuards(DocenteGuard)
export class ImportacionController {
  // RF-05: devuelve la vista previa (título propuesto, preguntas y errores por pregunta); no guarda nada.
  @Post()
  @HttpCode(200)
  @UseInterceptors(TemporalesInterceptor, FileInterceptor('file', {
    storage: almacenTemporal,
    limits: { fileSize: LIMITE_BYTES, files: 1, fields: 0, parts: 1 },
    defParamCharset: 'utf8',
  }))
  async importar(@UploadedFile() archivo?: ArchivoSubido) {
    if (!archivo) throw new BadRequestException({ statusCode: 400, code: 'SIN_ARCHIVO', message: 'Adjunta un archivo TXT, DOCX o PDF en el campo «file»' });
    try {
      const bytes = await readFile(archivo.path);
      const tipo = verificarArchivo(archivo.originalname, bytes);
      const resultado = tipo === 'PDF' ? await importarPdf(bytes) : tipo === 'DOCX' ? importarDocx(bytes) : importarTxt(bytes);
      return { file_name: archivo.originalname, file_type: tipo, ...resultado };
    } catch (e) {
      throw e instanceof ErrorImportacion ? respuestaDeError(e) : e;
    }
  }
}
