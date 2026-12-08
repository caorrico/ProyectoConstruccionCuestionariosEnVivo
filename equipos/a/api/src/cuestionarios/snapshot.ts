import { Controller, Get, Header, Inject, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import type { Pool } from 'pg';
import { ServicioGuard } from '../cuentas/acceso-interno';
import { PG_POOL } from '../database';

type Obj = Record<string, unknown>;
export interface PreguntaSnapshot {
  id: string; order: number; prompt: string; time_limit_seconds: number; type: string; data: Obj; correct_answer: Obj;
}
export interface Snapshot { quiz_id: string; version_id: string; owner_id: string; title: string; questions: PreguntaSnapshot[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_PUBLICADO = 'No hay un cuestionario publicado de ese docente con ese identificador';

// Solo los campos del contrato v1, en orden ascendente y con `order` desde 1: aunque la versión
// guardada trajera metadatos extra, no se filtran hacia B.
export function aSnapshot(fila: { id: string; cuestionario_id: string; propietario_id: string; titulo: string; preguntas: Obj[] }): Snapshot {
  const questions = [...fila.preguntas]
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((q, i) => ({
      id: String(q.id),
      order: i + 1,
      prompt: String(q.prompt),
      time_limit_seconds: Number(q.time_limit_seconds),
      type: String(q.type),
      data: (q.data ?? {}) as Obj,
      correct_answer: (q.correct_answer ?? {}) as Obj,
    }));
  return { quiz_id: fila.cuestionario_id, version_id: fila.id, owner_id: fila.propietario_id, title: fila.titulo, questions };
}

// Contrato v1: B pide el snapshot al crear una partida, con `Authorization: Bearer <SERVICE_TOKEN>`.
// Credencial inválida → 401 (ServicioGuard). Cuestionario inexistente, de otro docente, en borrador
// o archivado → 404 con el mismo mensaje, para no revelar cuál de los casos ocurrió.
// Se entrega la última versión publicada; las anteriores siguen inmutables para partidas históricas.
@Controller('internal/v1/quizzes')
@UseGuards(ServicioGuard)
export class SnapshotController {
  constructor(@Inject(PG_POOL) private readonly pool: Pick<Pool, 'query'>) {}

  @Get(':id/published-snapshot')
  @Header('Cache-Control', 'no-store')
  async snapshot(@Param('id') id: string, @Query('owner_id') dueno?: string): Promise<Snapshot> {
    if (!UUID.test(id) || typeof dueno !== 'string' || !UUID.test(dueno)) throw new NotFoundException(NO_PUBLICADO);
    const { rows } = await this.pool.query<{ id: string; cuestionario_id: string; propietario_id: string; titulo: string; preguntas: Obj[] }>(
      `SELECT v.id, v.cuestionario_id, v.propietario_id, v.titulo, v.preguntas
       FROM versiones_publicadas v JOIN cuestionarios c ON c.id = v.cuestionario_id
       WHERE v.cuestionario_id = $1 AND c.propietario_id = $2 AND v.propietario_id = $2 AND c.estado = 'PUBLICADO'
       ORDER BY v.numero DESC LIMIT 1`,
      [id, dueno],
    );
    if (!rows[0]) throw new NotFoundException(NO_PUBLICADO);
    return aSnapshot(rows[0]);
  }
}
