import { BadRequestException, Body, ConflictException, Controller, Delete, DynamicModule, Get, HttpCode, Inject } from '@nestjs/common';
import { Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { Pool } from 'pg';
import type { SolicitudAutenticada } from '../cuentas/autenticacion';
import { PG_POOL } from '../database';
import { DocenteGuard, IDENTIDAD, IdentidadM1 } from './identidad';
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

type FilaPregunta = { tipo: string; enunciado: string; tiempo_segundos: number; datos: object; respuesta_correcta: object | null };
const pregunta = (f: FilaPregunta) =>
  ({ type: f.tipo, prompt: f.enunciado, time_limit_seconds: f.tiempo_segundos, data: f.datos, correct_answer: f.respuesta_correcta ?? {} });

type Fila ={ id: string; titulo: string; estado: string; actualizado_en: Date | string };
const resumen = (f: Fila) => ({ quiz_id: f.id, title: f.titulo, status: f.estado, updated_at: new Date(f.actualizado_en).toISOString() });
const NO_EXISTE = 'No existe un cuestionario tuyo con ese identificador';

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
    const q = await this.pool.query<FilaPregunta>(
      'SELECT tipo, enunciado, tiempo_segundos, datos, respuesta_correcta FROM preguntas WHERE cuestionario_id = $1 ORDER BY orden', [id]);
    const questions = q.rows.map(pregunta);
    // Los errores por pregunta salen de los mismos validadores que usará la publicación (RF-06).
    return { ...resumen(rows[0]), questions, validation: validarCuestionario(rows[0].titulo, questions) };
  }

  // RF-04: reemplaza título y preguntas de un borrador propio en una transacción; el orden es la posición.
  async guardar(dueno: string, id: string, titulo: string, preguntas: unknown[]) {
    const forma = erroresDeForma(preguntas);
    if (Object.keys(forma).length > 0) throw new BadRequestException({ statusCode: 400, message: 'Revisa las preguntas marcadas', errors: forma });
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const { rows } = await c.query<{ estado: string }>(
        'SELECT estado FROM cuestionarios WHERE id = $1 AND propietario_id = $2 FOR UPDATE', [id, dueno]);
      if (!rows[0]) throw new NotFoundException(NO_EXISTE);
      if (rows[0].estado !== 'BORRADOR') throw new ConflictException('Solo se editan borradores; copia el cuestionario para cambiarlo');
      await c.query('UPDATE cuestionarios SET titulo = $2, actualizado_en = now() WHERE id = $1', [id, titulo]);
      await c.query('DELETE FROM preguntas WHERE cuestionario_id = $1', [id]);
      await c.query(
        `INSERT INTO preguntas (cuestionario_id, orden, tipo, enunciado, tiempo_segundos, datos, respuesta_correcta)
         SELECT $1, t.orden, t.q->>'type', t.q->>'prompt', (t.q->>'time_limit_seconds')::int, t.q->'data', t.q->'correct_answer'
         FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS t(q, orden)`, [id, JSON.stringify(preguntas)]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
    return this.obtener(dueno, id);
  }

  // Solo se eliminan borradores propios; el estado se comprueba en la misma sentencia.
  async eliminar(dueno: string, id: string) {
    const { rows } = await this.pool.query<{ borrado: boolean }>(
      `WITH c AS (SELECT estado FROM cuestionarios WHERE id = $1 AND propietario_id = $2),
            d AS (DELETE FROM cuestionarios WHERE id = $1 AND propietario_id = $2 AND estado = 'BORRADOR' RETURNING id)
       SELECT EXISTS (SELECT 1 FROM d) AS borrado FROM c`, [id, dueno]);
    if (!rows[0]) throw new NotFoundException(NO_EXISTE);
    if (!rows[0].borrado) throw new ConflictException('Solo se eliminan borradores; archiva el cuestionario publicado');
  }
}

const UUID_404 = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@Controller('api/v1/quizzes')
@UseGuards(DocenteGuard)
export class CuestionariosController {
  constructor(private readonly servicio: CuestionariosService) {}

  @Get()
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
      controllers: [CuestionariosController],
      providers: [CuestionariosService, DocenteGuard, { provide: IDENTIDAD, useValue: identidad }],
    };
  }
}
