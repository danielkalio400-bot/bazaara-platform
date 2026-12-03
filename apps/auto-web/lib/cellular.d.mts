export type CellularStatus = { networkType?: string; carrier?: string; signalBars?: number; profileName?: string; roaming?: boolean; dataEnabled?: boolean };
export declare function normalizeCellularStatus(raw: unknown): CellularStatus | null;
export declare function cellularConnectionState(input: {browserOnline: boolean | null; adapterReady: boolean; status: CellularStatus | null}): 'offline' | 'device-required' | 'active' | 'not-reported';
