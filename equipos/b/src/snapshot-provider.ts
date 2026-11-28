import { Pool } from 'pg';
import { Principal } from './identity';
import { createRoom, RoomError } from './rooms';
import { Snapshot, validateSnapshot } from './snapshot';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export interface SnapshotProviderConfig { baseUrl: string; serviceToken: string; production: boolean; }

/** Retrieve a published snapshot using the authenticated owner, never a caller-supplied owner. */
export async function fetchOwnedSnapshot(principal: Principal, quizId: string, config: SnapshotProviderConfig): Promise<Snapshot> {
 try {
  if(!principal.roles.includes('DOCENTE') || !uuid.test(principal.userId) || !uuid.test(quizId) || !config.serviceToken || config.serviceToken.length<32 || /\s/.test(config.serviceToken)) throw new Error();
  const base=new URL(config.baseUrl);
  if(!['http:','https:'].includes(base.protocol) || (config.production && base.protocol!=='https:') || base.username || base.password || base.search || base.hash) throw new Error();
  const path=base.pathname.replace(/\/$/,'');
  base.pathname=`${path}/${quizId}/published-snapshot`;
  base.searchParams.set('owner_id',principal.userId);
  const response=await fetch(base, {headers:{authorization:`Bearer ${config.serviceToken}`},signal:AbortSignal.timeout(5000),redirect:'error'});
  if(!response.ok) throw new Error();
  if(!response.body) throw new Error();
  const reader=response.body.getReader(); const chunks: Buffer[]=[]; let length=0;
  try { for(;;) { const {done,value}=await reader.read(); if(done) break; length+=value.byteLength; if(length>1024*1024) { await reader.cancel(); throw new Error(); } chunks.push(Buffer.from(value)); } }
  finally { reader.releaseLock(); }
  return validateSnapshot(JSON.parse(Buffer.concat(chunks).toString('utf8')),quizId,principal.userId);
 } catch { throw new RoomError('No se pudo obtener un cuestionario publicado válido'); }
}

/** Must receive a principal verified by authorizeTeacherOrAdmin; never expose snapshot to callers. */
export async function createRoomFromProvider(pool: Pool, principal: Principal, quizId: string, config: SnapshotProviderConfig) {
 const snapshot=await fetchOwnedSnapshot(principal,quizId,config);
 return createRoom(pool,principal,quizId,snapshot);
}
