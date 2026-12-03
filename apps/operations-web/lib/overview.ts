export type Overview = {
  generatedAt:string;
  totals:{users:number;organizations:number;merchants:number};
  workload:{shoppingOpen:number;groceryOpen:number;foodOpen:number;pharmacyOpen:number;driveOpen:number;logisticsOpen:number;supportOpen:number;riskOpen:number};
  finance:{payFundingPending:number;payWithdrawalsPending:number;businessSettlementsPending:number;loanApplicationsPending:number};
};
const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
export function readOverview(value:unknown):Overview|null {
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>;
  if(typeof row.generatedAt!=='string'||!Number.isFinite(Date.parse(row.generatedAt)))return null;
  for(const [group,keys] of Object.entries({totals:['users','organizations','merchants'],workload:['shoppingOpen','groceryOpen','foodOpen','pharmacyOpen','driveOpen','logisticsOpen','supportOpen','riskOpen'],finance:['payFundingPending','payWithdrawalsPending','businessSettlementsPending','loanApplicationsPending']})) {
    const record=row[group];if(!record||typeof record!=='object'||!keys.every(key=>count((record as Record<string,unknown>)[key])))return null;
  }
  return value as Overview;
}
export function telemetryState(data:Overview|null, error:string, now:number):'unknown'|'stale'|'current' {
  if(!data)return 'unknown';
  const age=now-Date.parse(data.generatedAt);
  return error||age>45000||age< -5000?'stale':'current';
}
