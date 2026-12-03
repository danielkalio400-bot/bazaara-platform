export type CostumeJournal={reference:string;kind:string;currency:string;entries:{direction:string;amountMinor:bigint;account:{currency:string;wallet:{ownerKey:string}|null}}[]};
export function reconcileCostumeBooking(booking:{id:string;userId:string;totalMinor:number;currency:string;status:string},journals:CostumeJournal[]){
 const half=BigInt(booking.totalMinor)/2n,escrow='system:drive-costume-escrow',driver='user:'+booking.userId,subsidy='system:drive-costume-subsidy';
 const expected=[['costume-driver:','DRIVE_COSTUME_PAYMENT',driver,escrow],['costume-subsidy:','DRIVE_COSTUME_SUBSIDY',subsidy,escrow],['costume-driver-refund:','DRIVE_COSTUME_REFUND',escrow,driver],['costume-subsidy-reversal:','DRIVE_COSTUME_SUBSIDY_REVERSAL',escrow,subsidy]] as const;
 const issues:string[]=booking.currency==='NGN'?[]:['UNVALIDATED_PACKAGE_CURRENCY'],transactions:{reference:string;transactionPresent:boolean;required:boolean;valid:boolean}[]=[];
 if(booking.totalMinor<400000||booking.totalMinor>1000000||booking.totalMinor%2!==0)issues.push('PACKAGE_SPLIT_OUTSIDE_APPROVED_RANGE');
 for(const [index,[prefix,kind,source,destination]]of expected.entries()){
  const reference=prefix+booking.id,row=journals.find(item=>item.reference===reference),required=index<2||booking.status==='REFUNDED';
  const valid=Boolean(row&&row.kind===kind&&row.currency===booking.currency&&row.entries.length===2&&row.entries.every(entry=>entry.amountMinor===half&&entry.account.currency===booking.currency)&&row.entries.some(entry=>entry.direction==='DEBIT'&&entry.account.wallet?.ownerKey===source)&&row.entries.some(entry=>entry.direction==='CREDIT'&&entry.account.wallet?.ownerKey===destination));
  if(required&&!row)issues.push('MISSING:'+reference);else if(row&&!required)issues.push('UNEXPECTED:'+reference);else if(row&&!valid)issues.push('INVALID:'+reference);
  transactions.push({reference,transactionPresent:Boolean(row),required,valid});
 }
 return {bookingId:booking.id,currency:booking.currency,totalMinor:String(booking.totalMinor),driverShareMinor:half.toString(),subsidyShareMinor:half.toString(),status:issues.length?'VARIANCE':'MATCHED',issues,transactions};
}
