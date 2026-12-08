import {getManagerResearch} from '@/lib/managerResearch';
export const dynamic='force-dynamic';
export async function GET(){return Response.json(await getManagerResearch(),{headers:{'Cache-Control':'no-store'}});}
