type Destination = {href:string;label:string;icon:string;keywords:string};

export const primaryNavigation: Destination[] = [
  {href:'/',label:'Overview',icon:'overview',keywords:'home dashboard'},
  {href:'/work',label:'Work queue',icon:'work',keywords:'case assignment issues'},
  {href:'/support',label:'Customer support',icon:'communication',keywords:'conversations email appeals inbox'},
];

export const operationsNavigation: {label:string;items:Destination[]}[] = [
  {label:'Commerce',items:[
    {href:'/commerce',label:'Shopping',icon:'commerce',keywords:'retail orders returns ads packaging'},
    {href:'/support?appId=marketplace',label:'Marketplace cases',icon:'listings',keywords:'seller disputes review'},
    {href:'/commerce/checkout-recovery',label:'Checkout recovery',icon:'payments',keywords:'abandoned cart failed payment buyer approval'},
    {href:'/grocery',label:'Grocery',icon:'commerce',keywords:'stores substitutions inventory'},
    {href:'/food',label:'Food',icon:'commerce',keywords:'restaurant orders meals delivery'},
  ]},
  {label:'Transport',items:[
    {href:'/drive',label:'Drive Rider',icon:'transport',keywords:'rides dispatch trip'},
    {href:'/drive?section=drivers',label:'Drive Driver',icon:'identity',keywords:'verification fleet restrictions'},
    {href:'/logistics',label:'Logistics',icon:'distribution',keywords:'courier delivery tracking'},
  ]},
  {label:'Business',items:[
    {href:'/businesses',label:'Bazaara Business',icon:'listings',keywords:'merchant verification stores'},
    {href:'/apps/analytics',label:'Business Analytics',icon:'reports',keywords:'merchant insights'},
    {href:'/apps/business-premium-analytics',label:'Premium Analytics',icon:'reports',keywords:'business plan'},
    {href:'/reports',label:'Service reports',icon:'reports',keywords:'business analytics performance'},
  ]},
  {label:'Internal',items:[
    {href:'/risk',label:'Risk review',icon:'identity',keywords:'fraud security'},
    {href:'/access',label:'Staff & permissions',icon:'social',keywords:'workforce roles access'},
    {href:'/audit',label:'Audit trail',icon:'audit',keywords:'history employee activity'},
    {href:'/settings',label:'Settings',icon:'settings',keywords:'feature flags connections'},
  ]},
  {label:'Core',items:[
    {href:'/support?appId=bazid',label:'BazID cases',icon:'identity',keywords:'account recovery identity'},
    {href:'/pay',label:'Wallet',icon:'payments',keywords:'ledger finance settlements refunds'},
    {href:'/apps/workspace',label:'Workspace',icon:'apps',keywords:'collaboration'},
    {href:'/apps',label:'App directory',icon:'apps',keywords:'workspace integrations launch applications'},
  ]},
];

export const serviceDesks = [
  {label:'Shopping',href:'/commerce',icon:'commerce',tone:'blue',description:'Retail orders and returns',count:'shoppingOpen'},
  {label:'Grocery',href:'/grocery',icon:'commerce',tone:'rose',description:'Store orders and substitutions',count:'groceryOpen'},
  {label:'Food',href:'/food',icon:'commerce',tone:'sky',description:'Restaurant orders and delivery',count:'foodOpen'},
  {label:'Drive',href:'/drive',icon:'transport',tone:'violet',description:'Rides, drivers and verification',count:'driveOpen'},
  {label:'Logistics',href:'/logistics',icon:'distribution',tone:'amber',description:'Dispatch, couriers and deliveries',count:'logisticsOpen'},
  {label:'Wallet',href:'/pay',icon:'payments',tone:'teal',description:'Payments, disputes and settlements',count:null},
] as const;

// Existing specialist and planning tools stay discoverable from page search.
export const otherDestinations: Destination[] = [
  {href:'/areas',label:'Operational areas',icon:'areas',keywords:'service directory'},
  {href:'/mobility',label:'Mobility overview',icon:'transport',keywords:'rides deliveries'},
  {href:'/feedback',label:'Product feedback',icon:'communication',keywords:'bugs feature requests'},
  {href:'/support-tools',label:'Support tools',icon:'work',keywords:'queues shortcuts'},
  {href:'/tickets',label:'Tickets',icon:'work',keywords:'queue'},
  {href:'/drive-review',label:'Drive policy review',icon:'identity',keywords:'trip regional'},
  {href:'/drive/verification',label:'Driver verification',icon:'identity',keywords:'evidence applications'},
  {href:'/drive/safety-audio',label:'Trip safety evidence',icon:'identity',keywords:'drive audio'},
  {href:'/drive/programs',label:'Drive programs',icon:'transport',keywords:'promotions driver plus'},
  {href:'/planning',label:'Revenue scenario',icon:'reports',keywords:'financial planning'},
];
