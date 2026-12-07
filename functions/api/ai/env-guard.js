/* Which Supabase project an AI endpoint may use, decided by host AND configuration together.
 * - Branch Preview hosts (*.memory-lane-photography.pages.dev) -> staging only.
 * - Production hosts -> production only, and only when AI_ENV=production is set in Cloudflare.
 * Anything else (local, other domains, mismatched config) gets null and the endpoint stays off.
 * This module has no request handlers, so Cloudflare Pages does not expose it as an API route.
 */
export const STAGING_URL="https://livorstsjtixdgksuzou.supabase.co";
export const PRODUCTION_URL="https://dwqnbzugacobmmjbcswr.supabase.co";
export const PRODUCTION_HOSTS=["memorylaneadelaide.com","www.memorylaneadelaide.com","memory-lane-photography.pages.dev"];
export function aiProject(env,request){
 const host=new URL(request.url).hostname;
 const url=String(env?.SUPABASE_URL||"").replace(/\/$/,"");
 const preview=host.endsWith(".memory-lane-photography.pages.dev")&&host!=="memory-lane-photography.pages.dev";
 if(preview&&url===STAGING_URL)return STAGING_URL;
 if(PRODUCTION_HOSTS.includes(host)&&url===PRODUCTION_URL&&env?.AI_ENV==="production")return PRODUCTION_URL;
 return null;
}
