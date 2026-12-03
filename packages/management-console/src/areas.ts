export type OperationalArea = { id:string; name:string; apps:string[]; responsibilities:string };
export const areas: OperationalArea[] = [
 {id:'commerce',name:'Commerce',apps:['shopping','grocery','food','pharmacy'],responsibilities:'Merchants, listings, orders, fulfilment, complaints and refunds'},
 {id:'transport',name:'Transport and delivery',apps:['drive','logistics'],responsibilities:'Drivers, couriers, vehicles, dispatch, trips, deliveries and incidents'},
 {id:'payments',name:'Payments and subscriptions',apps:['wallet','business','one'],responsibilities:'Verification, payments, settlements, commissions, subscriptions and disputes'},
 {id:'travel',name:'Travel and reservations',apps:['booking','flights','hotels','travel'],responsibilities:'Providers, reservations, cancellations and booking disputes'},
 {id:'listings',name:'Public listings',apps:['property','jobs','events'],responsibilities:'Listing verification, fraud reports, organisers and complaints'},
 {id:'social',name:'Social and communities',apps:['zimzam','bicord','bazcircle','bazforum','bazclips','video'],responsibilities:'Public-content reports, moderation, community safety and creator issues'},
 {id:'entertainment',name:'Entertainment',apps:['baztune','biflix','bazasport','bazgames'],responsibilities:'Content rights, publishers, reports, subscriptions and fair-play cases'},
 {id:'communication',name:'Communication',apps:['bchat','bmail','bazmeet','phone'],responsibilities:'Abuse reports, spam, account restrictions and communication-service issues'},
 {id:'creation',name:'Transfers and creation',apps:['bazsend','bazcut','studio'],responsibilities:'Transfer failures, processing jobs, quotas, subscriptions and rights complaints'},
 {id:'discovery',name:'Discovery and publishing',apps:['search','news','bmap','places','sites'],responsibilities:'Publishers, public listings, corrections, abuse reports and service quality'},
 {id:'distribution',name:'App distribution',apps:['bazstore','marketplace'],responsibilities:'Developer submissions, app reviews, extensions and reported violations'},
 {id:'storage',name:'Cloud and storage',apps:['bcloud','box','vault','photos'],responsibilities:'Capacity, quotas, recovery requests and storage-service incidents'},
 {id:'identity',name:'Identity and protection',apps:['bazid','bazshield','authenticator'],responsibilities:'Identity cases, account compromise, recovery and security incidents'},
 {id:'education',name:'Education',apps:['learn','school'],responsibilities:'Institution verification, course reports, safeguarding and service complaints'},
 {id:'family',name:'Family services',apps:['kids','family'],responsibilities:'Safeguarding reports, guardian-access disputes and escalations'},
 {id:'care',name:'Health and care',apps:['health','care'],responsibilities:'Provider verification and appointment or service complaints where offered'},
 {id:'public',name:'Public services and signing',apps:['gov','sign'],responsibilities:'Organisation verification, service requests and signing disputes'},
 {id:'ai',name:'AI services',apps:['nova','bazlens'],responsibilities:'Reported outputs, processing failures, usage limits and provider incidents'},
 {id:'service',name:'Customer service',apps:['support'],responsibilities:'Cases, agents, escalations, response times and resolutions'},
];
export const concernedAppIds = new Set(areas.flatMap(area=>area.apps));
export function areaForApp(id:string){ return areas.find(area=>area.apps.includes(id)); }
export const sections = [
 ['', 'Executive overview'], ['apps', 'Apps & launch'], ['operations', 'Operations oversight'],
 ['analytics', 'Company Analytics'], ['finance', 'Finance & commissions'], ['staff', 'Staff & permissions'],
 ['verification', 'Identity governance'], ['approvals', 'Review centre'], ['policies', 'Policies & flags'],
 ['appearance', 'App appearance'], ['audit', 'Audit trail'], ['settings', 'Connections & settings'],
 ['website', 'Website Manager'], ['development', 'Development Centre'], ['deployment', 'Deployment Centre'],
 ['monitoring', 'Monitoring'], ['announcements', 'Announcements'], ['media', 'Media & assets'],
] as const;

export const productNames:Record<string,string>={bchat:"BChat",bmail:"BMail",bazcut:"BazCut",bazsend:"BSend",baztune:"BTune",biflix:"Biflix",bazasport:"Bazasport",bazid:"Account / BazID",bmap:"BMap",bcloud:"BCloud",bazlens:"BazLens",one:"Bazaara One",zimzam:"ZimZam",bicord:"Bicord",bazcircle:"BazCircle",bazforum:"BazForum",bazclips:"BazClips",bazmeet:"BazMeet",bazstore:"BazStore",bazgames:"BazGames",bazshield:"BazShield"};
