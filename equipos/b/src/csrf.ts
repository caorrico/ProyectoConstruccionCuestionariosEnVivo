import { timingSafeEqual } from 'node:crypto';

function configuredOrigins(expected: string | undefined): string[] | null {
 if(!expected) return null;
 const values=expected.split(',').map(x=>x.trim()).filter(Boolean);
 if(!values.length) return null;
 for(const value of values) {
  try { const url=new URL(value); if(!['https:','http:'].includes(url.protocol) || url.origin!==value || url.username || url.password) return null; }
  catch { return null; }
 }
 return values;
}

/** Private-network origins (localhost, 10/8, 172.16/12, 192.168/16) for classroom LAN use, never for the internet. */
export function isPrivateOrigin(origin: string): boolean {
 try {
  const url=new URL(origin);
  if(url.origin!==origin || !['http:','https:'].includes(url.protocol)) return false;
  const host=url.hostname;
  if(host==='localhost' || host==='127.0.0.1' || host==='[::1]' || host.endsWith('.local')) return true;
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host); if(!m) return false;
  const [a,b]=[Number(m[1]),Number(m[2])];
  return a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168);
 } catch { return false; }
}

/**
 * Fail closed for cookie-based writes. The expected origins are configured (comma separated), never derived
 * from Host. With allowLan the request may also come from a private-network address (LAN deployments where
 * the computer's IP can change).
 */
export function validCsrf(cookieHeader: string | undefined, header: string | undefined, origin: string | undefined, expectedOrigin: string | undefined, allowLan = false): boolean {
 const allowed=configuredOrigins(expectedOrigin);
 if(!allowed || !origin || !header || !cookieHeader) return false;
 if(!allowed.includes(origin) && !(allowLan && isPrivateOrigin(origin))) return false;
 if(!/^[A-Za-z0-9_-]{43}$/.test(header)) return false;
 const cookies=cookieHeader.split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_csrf='));
 if(cookies.length!==1) return false;
 const value=cookies[0].slice('cv_csrf='.length);
 if(!/^[A-Za-z0-9_-]{43}$/.test(value)) return false;
 return timingSafeEqual(Buffer.from(value,'ascii'),Buffer.from(header,'ascii'));
}
