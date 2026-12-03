/** Manufacturer paint data is scoped to model year, market and exact variant. */
export const MIN_VERIFIED_MODEL_YEAR = 2005;
export const DRIVER_CATEGORIES=[
 {id:'GO',name:'Bazaara',tagline:'Everyday, your way',passengers:4},
 {id:'COMFORT',name:'Comfort',tagline:'2005 or newer · room to relax',passengers:4},
 {id:'XL',name:'XL',tagline:'Bring your people',passengers:6},
 {id:'PREMIUM',name:'Premium',tagline:'2005 or newer · arrive in style',passengers:4},
 {id:'TRAVELLERS',name:'Travellers',tagline:'The whole crew, together',passengers:8},
] as const;
export type OnboardingRideClass=typeof DRIVER_CATEGORIES[number]['id'];
export type VehicleMake={id:string;name:string;source:string};
export type VehicleModel={id:string;makeId:string;name:string};
export type FactoryPaint={id:string;name:string;family:string;swatch:string;code?:string};
export type VehicleCatalogEntry={id:string;makeId:string;make:string;modelId:string;model:string;year:number;market:string;trim:string;powertrain:'EV'|'PETROL'|'DIESEL'|'HYBRID'|'PHEV'|'OTHER';maxTotalSeats:number;body:'SEDAN'|'HATCHBACK'|'SUV'|'MPV'|'VAN';paints:FactoryPaint[];sources:{url:string;title:string;checkedAt:string}[]};
export type VehicleSelection={makeId:string;modelId:string;year:number;market:string;catalogId:string|null;paintId:string|null;registrationCountry:string;plateType:'STANDARD'|'OTHER';plateJurisdiction:string;plateNumber:string;rideClass:OnboardingRideClass;capacity:4|6|8};
export const VEHICLE_PHOTO_KINDS = ['VEHICLE_FRONT','VEHICLE_REAR','VEHICLE_LEFT','VEHICLE_RIGHT','VEHICLE_DASHBOARD','VEHICLE_REAR_SEATS','VEHICLE_SEAT_BELTS','VEHICLE_PLATE'] as const;
export const VERIFICATION_KINDS=[...VEHICLE_PHOTO_KINDS,'DRIVER_LICENCE_BACK','OWNERSHIP_REVERSE','VEHICLE_USE_AUTHORIZATION','VEHICLE_REGISTRATION','OWNERSHIP_PROOF','VEHICLE_INSURANCE','VEHICLE_INSPECTION','DRIVER_LICENCE','GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK','SELFIE_LEFT','SELFIE_RIGHT','SELFIE_UP','SELFIE_FRONT','ADDITIONAL_DOCUMENT'] as const;
export type VerificationKind=typeof VERIFICATION_KINDS[number];
export const EVIDENCE_LABELS:Record<VerificationKind,string>={VEHICLE_FRONT:'Front exterior',VEHICLE_REAR:'Rear exterior',VEHICLE_LEFT:'Left exterior',VEHICLE_RIGHT:'Right exterior',VEHICLE_DASHBOARD:'Dashboard and front interior',VEHICLE_REAR_SEATS:'Rear passenger seats',VEHICLE_SEAT_BELTS:'Seat belts and seating condition',VEHICLE_PLATE:'Registration plate',DRIVER_LICENCE_BACK:'Driving licence reverse',OWNERSHIP_REVERSE:'Ownership certificate reverse',VEHICLE_USE_AUTHORIZATION:'Authorization to use the vehicle',VEHICLE_REGISTRATION:'Vehicle licence / registration',OWNERSHIP_PROOF:'Ownership / permission to drive',VEHICLE_INSURANCE:'Vehicle insurance',VEHICLE_INSPECTION:'Roadworthiness / vehicle inspection',DRIVER_LICENCE:'Driving licence',GOVERNMENT_ID_FRONT:'Government ID · photo page / front',GOVERNMENT_ID_BACK:'Government ID · back',SELFIE_LEFT:'Face · turn left',SELFIE_RIGHT:'Face · turn right',SELFIE_UP:'Face · look up',SELFIE_FRONT:'Face · look straight',ADDITIONAL_DOCUMENT:'Additional vehicle documents / permits'};
export const EXPIRING_DOCUMENTS=['VEHICLE_REGISTRATION','VEHICLE_INSURANCE','VEHICLE_INSPECTION','DRIVER_LICENCE'] as const;
export const REVIEW_CHECKS=[['vehicleMatches','The eight vehicle photos, make, model, actual model year, paint and plate match the vehicle documents. Comfort and Premium require model year 2005 or newer.'],['documentsValid','Ownership or documented authorization to use the vehicle, registration, insurance for the intended service, inspection and driving licence are authentic, legible and current.'],['identityMatches','The ID, licence, face captures and provider live capture belong to this driver.'],['seatsVerified','Installed passenger seats and seat belts match the capacity; the driver is excluded.'],['categoryEligible','The vehicle meets this category and local operating requirements.']] as const;
export type VerificationEvidence={id:string;kind:VerificationKind;expiresAt:string|null;capturedAt:string|null;createdAt:string};
export type DriverVerificationSolution = 'PRESENCE' | 'DOCUMENT_SELFIE';
export type DriverVerificationCase={id:string;version:number;status:string;vehicle:VehicleSelection|null;operatingArea?:{label:string;coordinates:{latitude:number;longitude:number}|null}|null;identityType:'PASSPORT'|'NATIONAL_ID'|'RESIDENCE_PERMIT'|'DRIVERS_LICENSE';identityCountry:string;ninStatus?:'NOT_CONFIGURED';providerStatus:string;providerConfigured:boolean;providerNotice?:string|null;providerName:string|null;providerDecisionAt:string|null;providerSolution?:DriverVerificationSolution|null;requiredProviderSolution?:DriverVerificationSolution;challengeId:string|null;challengeOrder:VerificationKind[];challengeExpiresAt:string|null;consentedAt:string|null;reviewNote:string|null;evidence:VerificationEvidence[];submittedAt:string|null;updatedAt:string};

export function needsDocumentSelfieCheck(application: Pick<DriverVerificationCase, 'requiredProviderSolution' | 'providerSolution'>) {
  return application.requiredProviderSolution === 'DOCUMENT_SELFIE' && application.providerSolution !== 'DOCUMENT_SELFIE';
}
export function minimumVehicleModelYear(rideClass: string) {
  return rideClass === 'COMFORT' || rideClass === 'PREMIUM' ? MIN_VERIFIED_MODEL_YEAR : null;
}

export function vehicleModelYearIssue(rideClass: string, year: unknown) {
  const minimum = minimumVehicleModelYear(rideClass);
  if (minimum === null || typeof year === 'number' && Number.isInteger(year) &&
      year >= minimum && year <= new Date().getFullYear() + 1) return null;
  const category = rideClass === 'PREMIUM' ? 'Premium' : 'Comfort';
  return `${category} requires a model year of ${minimum} or newer. Use the model year shown on the vehicle documents.`;
}

export function vehicleModelYearEligible(vehicle: { rideClass: string; modelYear?: number | null; modelYearVerifiedAt?: Date | string | null }) {
  return minimumVehicleModelYear(vehicle.rideClass) === null ||
    Boolean(vehicle.modelYearVerifiedAt && !vehicleModelYearIssue(vehicle.rideClass, vehicle.modelYear));
}
export function categoryPassengers(value:string){return DRIVER_CATEGORIES.find(c=>c.id===value)?.passengers??4;}
export function plateLimit(country:string,type:string){return type==='STANDARD'&&country==='NG'?9:type==='STANDARD'&&country==='GB'?8:16;}
export function formatPlate(raw:string,country:string,type:string){const x=raw.toUpperCase().replace(/[^A-Z0-9 -]/g,'');if(type==='STANDARD'&&country==='NG'){const p=x.replace(/[^A-Z0-9]/g,'').slice(0,8);return p.length>3?p.slice(0,3)+'-'+p.slice(3):p;}if(type==='STANDARD'&&country==='GB'){const p=x.replace(/[^A-Z0-9]/g,'').slice(0,7);return p.length>4?p.slice(0,4)+' '+p.slice(4):p;}return x.replace(/ +/g,' ').slice(0,16);}
export function plateIssue(v:Pick<VehicleSelection,'plateNumber'|'registrationCountry'|'plateType'|'plateJurisdiction'>){if(v.plateNumber!==formatPlate(v.plateNumber,v.registrationCountry,v.plateType))return 'Use the plate format shown.';if(v.registrationCountry==='NG'&&v.plateType==='STANDARD'&&!/^[A-Z]{3}-[0-9]{3}[A-Z]{2}$/.test(v.plateNumber))return 'Use ABC-123DE for a standard Nigerian plate, or choose Other plate format.';if(v.registrationCountry==='GB'&&v.plateType==='STANDARD'&&!/^[A-Z]{2}[0-9]{2} [A-Z]{3}$/.test(v.plateNumber))return 'Use AB12 CDE for a current GB plate, or choose Other plate format.';if(!/^[A-Z0-9][A-Z0-9 -]{0,15}$/.test(v.plateNumber)||!/[A-Z0-9]$/.test(v.plateNumber))return 'Use 1–16 letters/numbers, spaces or hyphens.';if(!v.plateJurisdiction.trim()||v.plateJurisdiction.length>60)return 'Enter the state / registration authority.';return null;}
export function selectionIssue(v:VehicleSelection,e:VehicleCatalogEntry|null){const p=plateIssue(v);if(p)return p;const yearIssue=vehicleModelYearIssue(v.rideClass,v.year);if(yearIssue)return yearIssue;const c=DRIVER_CATEGORIES.find(c=>c.id===v.rideClass);if(!c||c.passengers!==v.capacity)return 'Choose matching category and passenger capacity.';if(!e)return 'Factory options need catalog review before approval.';if(e.id!==v.catalogId||e.makeId!==v.makeId||e.modelId!==v.modelId||e.year!==v.year||e.market!==v.market)return 'Vehicle selection changed. Choose the year, market and trim again.';if(!e.paints.some(p=>p.id===v.paintId))return 'Choose a factory colour listed for this exact year, market and trim.';if(v.capacity+1>e.maxTotalSeats)return 'This variant has too few seats. Passenger capacity excludes the driver.';return null;}
export function requiredEvidence(identityType:string){return VERIFICATION_KINDS.filter(k=>!['ADDITIONAL_DOCUMENT','OWNERSHIP_REVERSE','DRIVER_LICENCE_BACK','VEHICLE_USE_AUTHORIZATION'].includes(k)&&(k!=='GOVERNMENT_ID_BACK'||identityType!=='PASSPORT'));}
export function evidenceIssues(list:{kind:string;expiresAt:string|null}[],identityType:string,now=Date.now(),requireVerifiedDates=true){return requiredEvidence(identityType).flatMap(kind=>{const e=list.find(e=>e.kind===kind);if(!e)return [EVIDENCE_LABELS[kind]+' is missing.'];const expiryRequired=(EXPIRING_DOCUMENTS as readonly string[]).includes(kind)||kind==='GOVERNMENT_ID_FRONT'&&identityType!=='NATIONAL_ID';if(requireVerifiedDates&&expiryRequired&&(!e.expiresAt||Date.parse(e.expiresAt)<=now))return [EVIDENCE_LABELS[kind]+' needs a future expiry date.'];if(e.expiresAt&&(!Number.isFinite(Date.parse(e.expiresAt))||Date.parse(e.expiresAt)<=now))return [EVIDENCE_LABELS[kind]+' has expired.'];return [];});}
