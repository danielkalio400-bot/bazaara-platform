import type {Prisma} from '@bazaara/db';
export const supportedOperationApps=new Set(['shopping', 'grocery', 'food', 'pharmacy', 'drive', 'logistics', 'wallet', 'business', 'one', 'booking', 'flights', 'hotels', 'travel', 'property', 'jobs', 'events', 'zimzam', 'bicord', 'bazcircle', 'bazforum', 'bazclips', 'video', 'baztune', 'biflix', 'bazasport', 'bazgames', 'bchat', 'bmail', 'bazmeet', 'phone', 'bazsend', 'bazcut', 'studio', 'search', 'news', 'bmap', 'places', 'sites', 'bazstore', 'marketplace', 'bcloud', 'box', 'vault', 'photos', 'bazid', 'bazshield', 'authenticator', 'learn', 'school', 'kids', 'family', 'health', 'care', 'gov', 'sign', 'nova', 'bazlens', 'support']);
export function caseAppWhere(appId:string):Prisma.SupportCaseWhereInput {
 if(!supportedOperationApps.has(appId))throw new Error('Unsupported operational app');
 const matches:Prisma.SupportCaseWhereInput[]=[{context:{path:['appId'],equals:appId}}];
 const legacy:Record<string,string[]>={food:['FOOD'],drive:['DRIVE'],logistics:['LOGISTICS','GO'],business:['BUSINESS'],wallet:['PAYMENT'],bazid:['ACCOUNT']};
 if(legacy[appId])matches.push({category:{in:legacy[appId]}});
 if(['shopping','grocery'].includes(appId))matches.push({order:{vertical:appId.toUpperCase()}});
 return {OR:matches};
}
