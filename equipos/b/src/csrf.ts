import { timingSafeEqual } from 'node:crypto';

/** Fail closed for cookie-based writes. expectedOrigin is configured, never derived from Host. */
export function validCsrf(cookieHeader: string | undefined, header: string | undefined, origin: string | undefined, expectedOrigin: string | undefined): boolean {
 if(!expectedOrigin || !origin || !header || !cookieHeader) return false;
 let allowed: URL;
 try { allowed=new URL(expectedOrigin); if(!['https:','http:'].includes(allowed.protocol) || allowed.origin!==expectedOrigin || allowed.username || allowed.password) return false; }
 catch { return false; }
 if(origin!==allowed.origin || !/^[A-Za-z0-9_-]{43}$/.test(header)) return false;
 const cookies=cookieHeader.split(';').map(x=>x.trim()).filter(x=>x.startsWith('cv_csrf='));
 if(cookies.length!==1) return false;
 const value=cookies[0].slice('cv_csrf='.length);
 if(!/^[A-Za-z0-9_-]{43}$/.test(value)) return false;
 return timingSafeEqual(Buffer.from(value,'ascii'),Buffer.from(header,'ascii'));
}
