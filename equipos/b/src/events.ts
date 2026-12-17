import { randomUUID } from 'node:crypto';
import { Client, Pool } from 'pg';

type Queryable = Pick<Pool, 'query'>;
export type Audience = 'all' | 'teacher';
const CHANNEL = 'game_events';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Publishes a change through PostgreSQL NOTIFY. Inside a transaction the event is delivered on COMMIT,
 * so clients never fetch a state that has not been persisted. Works across several M3 instances.
 */
export async function notifyGame(db: Queryable, gameId: string, audience: Audience = 'all'): Promise<void> {
 await db.query('SELECT pg_notify($1,$2)', [CHANNEL, `${gameId}:${audience}`]);
}

export async function audit(db: Queryable, gameId: string, actorId: string | null, role: 'DOCENTE' | 'ADMINISTRADOR' | 'SISTEMA', action: string, detail?: string | null): Promise<void> {
 await db.query('INSERT INTO game_audit(id,game_id,actor_id,actor_role,action,detail) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), gameId, actorId, role, action, detail ?? null]);
}

type Listener = (audience: Audience) => void;

/** Fan-out of NOTIFY messages to the Server-Sent Events connections held by this process. */
export class GameEventHub {
 private readonly listeners = new Map<string, Set<Listener>>();
 private client: Client | null = null;
 private stopped = false;
 private retry: NodeJS.Timeout | undefined;
 constructor(private readonly connectionString: string | undefined) {}

 start(): void { void this.connect(); }

 private async connect(): Promise<void> {
  if (this.stopped || !this.connectionString) return;
  const client = new Client({ connectionString: this.connectionString });
  client.on('notification', message => {
   const [gameId, audience] = (message.payload ?? '').split(':');
   if (!uuid.test(gameId ?? '')) return;
   this.emit(gameId, audience === 'teacher' ? 'teacher' : 'all');
  });
  client.on('error', () => this.reconnect(client));
  client.on('end', () => this.reconnect(client));
  try {
   await client.connect();
   await client.query(`LISTEN ${CHANNEL}`);
   this.client = client;
   // After a reconnection every client refreshes once, in case a notification was missed.
   for (const gameId of this.listeners.keys()) this.emit(gameId, 'all');
  } catch {
   this.reconnect(client);
  }
 }

 private reconnect(client: Client): void {
  if (this.client === client) this.client = null;
  client.removeAllListeners('end');
  client.end().catch(() => undefined);
  if (this.stopped || this.retry) return;
  this.retry = setTimeout(() => { this.retry = undefined; void this.connect(); }, 2000);
 }

 emit(gameId: string, audience: Audience): void {
  for (const listener of this.listeners.get(gameId) ?? []) {
   try { listener(audience); } catch { /* a broken connection must not affect others */ }
  }
 }

 subscribe(gameId: string, listener: Listener): () => void {
  let set = this.listeners.get(gameId);
  if (!set) { set = new Set(); this.listeners.set(gameId, set); }
  set.add(listener);
  return () => { set!.delete(listener); if (set!.size === 0) this.listeners.delete(gameId); };
 }

 connections(): number { let n = 0; for (const set of this.listeners.values()) n += set.size; return n; }

 stop(): void {
  this.stopped = true;
  if (this.retry) clearTimeout(this.retry);
  const client = this.client; this.client = null;
  if (client) { client.removeAllListeners('end'); client.end().catch(() => undefined); }
 }
}
