export type CancellationLock = { attempts:number; lockLevel:number; lockedUntil:Date|null };
export function cancellationLocked(row:CancellationLock|null,now=new Date()) {
  return Boolean(row?.lockedUntil && +row.lockedUntil > +now);
}
export function cancellationLockMessage(row:CancellationLock,now=new Date()) {
  const seconds=Math.max(1,Math.ceil((+(row.lockedUntil??now)-+now)/1000));
  return `Too many incorrect codes. Try again in ${Math.floor(seconds/60)}m ${seconds%60}s.`;
}
export function cancellationAttempts(row:CancellationLock,now=new Date()) {
  return row.lockedUntil && +row.lockedUntil<=+now ? 0 : row.attempts;
}
export function wrongCancellationCode(row:CancellationLock,now=new Date()):CancellationLock {
  const attempts=cancellationAttempts(row,now)+1;
  if(attempts<3)return {attempts,lockLevel:row.lockLevel,lockedUntil:null};
  const lockLevel=row.lockLevel+1;
  // Saturate only at the largest representable date; never wrap or shorten a penalty.
  const minutes=2**Math.min(lockLevel-1,53);
  return {attempts:3,lockLevel,lockedUntil:new Date(Math.min(8.64e15,+now+minutes*60000))};
}
