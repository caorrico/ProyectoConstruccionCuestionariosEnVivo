import { BadRequestException, Body, ConflictException, Controller, Delete, DynamicModule, Get, HttpCode, Inject } from '@nestjs/common';
import { Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { Pool } from 'pg';
import type { SolicitudAutenticada } from '../cuentas/autenticacion';
import { PG_POOL } from '../database';
import { DocenteGuard, IDENTIDAD, IdentidadM1 } from './identidad';

const ESTADOS = ['BORRADOR', 'PUBLICADO', 'ARCHIVADO'];

export class TituloDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(120, { message: 'El título admite hasta 120 caracteres' })
  @IsNotEmpty({ message: 'Escribe un título' })
  @IsString({ message: 'El título debe ser texto' })
  title!: string;
}

type Fila = { id: string; titulo: string; estado: string; actualizado_en: Date | string };
const resumen = (f: Fila) => ({ quiz_id: f.id, title: f.titulo, status: f.estado, updated_at: new Date(f.actualizado_en).toISOString() });
const NO_EXISTE = 'No existe un cuestionario tuyo con ese identificador';

// RF-04: toda consulta filtra por propietario_id; un cuestionario ajeno responde 404 como si no existiera.
@Injectable()
export class CuestionariosService {
  constructor(@Inject(PG_POOL) private readonly pool: Pick<Pool, 'query'>) {}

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
    return resumen(rows[0]);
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
