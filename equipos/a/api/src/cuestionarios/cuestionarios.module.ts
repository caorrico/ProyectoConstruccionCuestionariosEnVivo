import { BadRequestException, Body, ConflictException, Controller, Delete, DynamicModule, Get, Header, HttpCode, Inject } from '@nestjs/common';
import { Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req, UnprocessableEntityException, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { Pool, PoolClient } from 'pg';
import type { SolicitudAutenticada } from '../cuentas/autenticacion';
import { PG_POOL } from '../database';
import { ServicioGuard } from '../cuentas/acceso-interno';
import { ImportacionController } from '../importacion/carga';
import { DocenteGuard, IDENTIDAD, IdentidadM1 } from './identidad';
import { SnapshotController } from './snapshot';
import { LIMITES, TIPOS, validarCuestionario, validarPregunta, type Errores, type Tipo } from './validacion';

const ESTADOS = ['BORRADOR', 'PUBLICADO', 'ARCHIVADO'];

export class TituloDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(120, { message: 'El título admite hasta 120 caracteres' })
  @IsNotEmpty({ message: 'Escribe un título' })
  @IsString({ message: 'El título debe ser texto' })
  title!: string;
}

export class GuardarDto extends TituloDto {
  @ArrayMaxSize(LIMITES.preguntas[1], { message: `Admite hasta ${LIMITES.preguntas[1]} preguntas` })
  @IsArray({ message: 'Envía la lista de preguntas' })
  questions!: unknown[];
}

// El borrador puede estar incompleto (RF-06), pero cada pregunta debe caber en la tabla:
// tipo admitido, enunciado de texto, tiempo de 5 a 120 s y data/correct_answer como objetos.
const esObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function erroresDeForma(lista: unknown[]): Errores {
  const e: Errores = {};
  lista.forEach((p, i) => {
    const q = esObj(p) ? p : {};
    const s = q.time_limit_seconds;
    const cabe = TIPOS.includes(q.type as Tipo) && typeof q.prompt === 'string' && q.prompt.length <= LIMITES.enunciado
      && Number.isInteger(s) && (s as number) >= LIMITES.segundos[0] && (s as number) <= LIMITES.segundos[1]
      && esObj(q.data) && esObj(q.correct_answer);
    if (!cabe) e[`questions.${i + 1}`] = Object.values(validarPregunta(p))[0] ?? 'La pregunta no tiene el formato esperado';
  });
  return e;
}

type FilaPregunta = { id: string; orden: number; tipo: string; enunciado: string; tiempo_segundos: number; datos: object; respuesta_correcta: object | null };
const pregunta = (f: FilaPregunta) =>
  ({ type: f.tipo, prompt: f.enunciado, time_limit_seconds: f.tiempo_segundos, data: f.datos, correct_answer: f.respuesta_correcta ?? {} });

type Fila = { id: string; titulo: string; estado: string; actualizado_en: Date | string };
const resumen = (f: Fila) => ({ quiz_id: f.id, title: f.titulo, status: f.estado, updated_at: new Date(f.actualizado_en).toISOString() });
const NO_EXISTE = 'No existe un cuestionario tuyo con ese identificador';
const SQL_PREGUNTAS = `SELECT id, orden, tipo, enunciado, tiempo_segundos, datos, respuesta_correcta
  FROM preguntas WHERE cuestionario_id = $1 ORDER BY orden`;
type Consulta = Pick<PoolClient, 'query'>;

// RF-04: toda consulta filtra por propietario_id; un cuestionario ajeno responde 404 como si no existiera.
@Injectable()
export class CuestionariosService {
  constructor(@Inject(PG_POOL) private readonly pool: Pick<Pool, 'query' | 'connect'>) {}

  async listar(dueno: string, estado?: string) {
    if (estado !== undefined && !ESTADOS.includes(estado)) {
      throw new BadRequestException({ statusCode: 400, message: 'Estado no válido', errors: { status: `Usa uno de: ${ESTADOS.join(', ')}` } });
    }
    const { rows } = await this.pool.query<Fila>(
      `SELECT id, titulo, estado, actualizado_en FROM cuestionarios
       WHERE propietario_id = $1 AND ($2::text IS NULL OR estado = $2) ORDER BY actualizado_en DESC, id LIMIT 200`,
      [dueno, estado ?? null],
    );
    // Contrato v1: el catálogo de publicados que consume B es exactamente {items:[{quiz_id, title}]}.
    if (estado === 'PUBLICADO') return { items: rows.map(f => ({ quiz_id: f.id, title: f.titulo })) };
    return { items: rows.map(resumen) };
  }

  async crear(dueno: string, titulo: string) {
    const { rows } = await this.pool.query<Fila>(
      'INSERT INTO cuestionarios (propietario_id, titulo) VALUES ($1, $2) RETURNING id, titulo, estado, actualizado_en',
      [dueno, titulo],
    );
    return resumen(rows[0]);
  }

  async obtener(dueno: string, id: string) {
    const { rows } = await this.pool.query<Fila>(
      'SELECT id, titulo, estado, actualizado_en FROM cuestionarios WHERE id = $1 AND propietario_id = $2', [id, dueno]);
    if (!rows[0]) throw new NotFoundException(NO_EXISTE);
    const questions = (await this.pool.query<FilaPregunta>(SQL_PREGUNTAS, [id])).rows.map(pregunta);
    // Los errores por pregunta salen de los mismos validadores que usará la publicación (RF-06).
    return { ...resumen(rows[0]), questions, validation: validarCuestionario(rows[0].titulo, questions) };
  }

  // RF-04: reemplaza título y preguntas de un borrador propio en una transacción; el orden es la posición.
  async guardar(dueno: string, id: string, titulo: string, preguntas: unknown[]) {
    const forma = erroresDeForma(preguntas);
    if (Object.keys(forma).length > 0) throw new BadRequestException({ statusCode: 400, message: 'Revisa las preguntas marcadas', errors: forma });
    await this.enTransaccion(async c => {
      await this.bloquear(c, dueno, id, 'Solo se editan borradores; copia el cuestionario para cambiarlo');
      await c.query('UPDATE cuestionarios SET titulo = $2, actualizado_en = now() WHERE id = $1', [id, titulo]);
      await c.query('DELETE FROM preguntas WHERE cuestionario_id = $1', [id]);
      await c.query(
        `INSERT INTO preguntas (cuestionario_id, orden, tipo, enunciado, tiempo_segundos, datos, respuesta_correcta)
         SELECT $1, t.orden, t.q->>'type', t.q->>'prompt', (t.q->>'time_limit_seconds')::int, t.q->'data', t.q->'correct_answer'
         FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS t(q, orden)`, [id, JSON.stringify(preguntas)]);
    });
    return this.obtener(dueno, id);
  }

  // RF-04/RF-06: congela el borrador en una versión inmutable con el formato del snapshot del contrato v1.
  // Solo se publica si los validadores del servidor aprueban todo; si no, 422 con los errores por pregunta.
  async publicar(dueno: string, id: string) {
    const version = await this.enTransaccion(async c => {
      const titulo = await this.bloquear(c, dueno, id, 'Solo se publican borradores');
      const filas = (await c.query<FilaPregunta>(SQL_PREGUNTAS, [id])).rows;
      const validation = validarCuestionario(titulo, filas.map(pregunta));
      if (!validation.valid) throw new UnprocessableEntityException({ statusCode: 422, message: 'Corrige los errores antes de publicar', validation });
      const questions = filas.map(f => ({ id: f.id, order: f.orden, ...pregunta(f) }));
      const { rows } = await c.query<{ id: string; numero: number }>(
        `INSERT INTO versiones_publicadas (cuestionario_id, numero, propietario_id, titulo, preguntas)
         SELECT $1, COALESCE(MAX(numero), 0) + 1, $2, $3, $4::jsonb FROM versiones_publicadas WHERE cuestionario_id = $1
         RETURNING id, numero`, [id, dueno, titulo, JSON.stringify(questions)]);
      await c.query(`UPDATE cuestionarios SET estado = 'PUBLICADO', actualizado_en = now() WHERE id = $1`, [id]);
      return rows[0];
    });
    return { ...(await this.obtener(dueno, id)), version_id: version.id, version: version.numero };
  }

  // Solo se archivan publicados; sus versiones se conservan para las partidas históricas.
  async archivar(dueno: string, id: string) {
    await this.cambiarSi(dueno, id, `UPDATE cuestionarios SET estado = 'ARCHIVADO', actualizado_en = now()
      WHERE id = $1 AND propietario_id = $2 AND estado = 'PUBLICADO' RETURNING id`, 'Solo se archivan cuestionarios publicados');
    return this.obtener(dueno, id);
  }

  async eliminar(dueno: string, id: string) {
    await this.cambiarSi(dueno, id, `DELETE FROM cuestionarios WHERE id = $1 AND propietario_id = $2 AND estado = 'BORRADOR' RETURNING id`,
      'Solo se eliminan borradores; archiva el cuestionario publicado');
  }

  // RF-04: copia título y preguntas de un cuestionario propio (en cualquier estado) a un borrador nuevo.
  async copiar(dueno: string, id: string) {
    const { rows } = await this.pool.query<Fila>(
      `WITH o AS (SELECT id, titulo FROM cuestionarios WHERE id = $1 AND propietario_id = $2),
            n AS (INSERT INTO cuestionarios (propietario_id, titulo, copiado_de)
                  SELECT $2, left('Copia de ' || titulo, 120), id FROM o RETURNING id, titulo, estado, actualizado_en),
            p AS (INSERT INTO preguntas (cuestionario_id, orden, tipo, enunciado, tiempo_segundos, datos, respuesta_correcta)
                  SELECT n.id, q.orden, q.tipo, q.enunciado, q.tiempo_segundos, q.datos, q.respuesta_correcta
                  FROM preguntas q CROSS JOIN n WHERE q.cuestionario_id = $1)
       SELECT * FROM n`, [id, dueno]);
    if (!rows[0]) throw new NotFoundException(NO_EXISTE);
    return resumen(rows[0]);
  }

  // Aplica la sentencia y distingue en la misma consulta "no existe" (404) de "estado no permitido" (409).
  private async cambiarSi(dueno: string, id: string, sentencia: string, conflicto: string) {
    const { rows } = await this.pool.query<{ hecho: boolean }>(
      `WITH c AS (SELECT estado FROM cuestionarios WHERE id = $1 AND propietario_id = $2), d AS (${sentencia})
       SELECT EXISTS (SELECT 1 FROM d) AS hecho FROM c`, [id, dueno]);
    if (!rows[0]) throw new NotFoundException(NO_EXISTE);
    if (!rows[0].hecho) throw new ConflictException(conflicto);
  }

  // Bloquea el borrador propio hasta el fin de la transacción y devuelve su título.
  private async bloquear(c: Consulta, dueno: string, id: string, conflicto: string) {
    const { rows } = await c.query<{ estado: string; titulo: string }>(
      'SELECT estado, titulo FROM cuestionarios WHERE id = $1 AND propietario_id = $2 FOR UPDATE', [id, dueno]);
    if (!rows[0]) throw new NotFoundException(NO_EXISTE);
    if (rows[0].estado !== 'BORRADOR') throw new ConflictException(conflicto);
    return rows[0].titulo;
  }

  private async enTransaccion<T>(trabajo: (c: Consulta) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const r = await trabajo(c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
}

const UUID_404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('api/v1/quizzes')
@UseGuards(DocenteGuard)
export class CuestionariosController {
  constructor(private readonly servicio: CuestionariosService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Req() req: SolicitudAutenticada, @Query('status') estado?: string) {
    return this.servicio.listar(req.actorId!, estado);
  }

  @Post()
  @HttpCode(201)
  crear(@Req() req: SolicitudAutenticada, @Body() dto: TituloDto) {
    return this.servicio.crear(req.actorId!, dto.title);
  }

  @Get(':id')
  obtener(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string) {
    return this.servicio.obtener(req.actorId!, id);
  }

  @Put(':id')
  guardar(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string, @Body() dto: GuardarDto) {
    return this.servicio.guardar(req.actorId!, id, dto.title, dto.questions);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publicar(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string) {
    return this.servicio.publicar(req.actorId!, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archivar(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string) {
    return this.servicio.archivar(req.actorId!, id);
  }

  @Post(':id/copy')
  @HttpCode(201)
  copiar(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string) {
    return this.servicio.copiar(req.actorId!, id);
  }

  @Delete(':id')
  @HttpCode(204)
  eliminar(@Req() req: SolicitudAutenticada, @Param('id', UUID_404) id: string) {
    return this.servicio.eliminar(req.actorId!, id);
  }
}

@Module({})
export class CuestionariosModule {
  static forIdentidad(identidad: IdentidadM1): DynamicModule {
    return {
      module: CuestionariosModule,
      controllers: [ImportacionController, CuestionariosController, SnapshotController],
      providers: [CuestionariosService, DocenteGuard, ServicioGuard, { provide: IDENTIDAD, useValue: identidad }],
    };
  }
}
