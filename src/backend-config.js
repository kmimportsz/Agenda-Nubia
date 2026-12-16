const url=String(import.meta.env.VITE_SUPABASE_URL||'').trim();
const key=String(import.meta.env.VITE_SUPABASE_KEY||'').trim();
const ref=String(import.meta.env.VITE_NUBIA_PROJECT_REF||'').trim();
if(!ref||!key||url!==('https://'+ref+'.supabase.co'))throw new Error('Configure o projeto exclusivo da Agenda Núbia antes de publicar.');
export const publicBackend={url,key};
