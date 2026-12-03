export type SeasonalAudioPreferences={voice:boolean;effects:boolean;scary:boolean};
export type SeasonalRecording={data:string;sha256:string;kind:'GREETING'|'EFFECT';event:string;playbackPolicy?:{usage:string;scary:boolean;nightOnly:boolean;startHour?:number;endHour?:number}|null};
export function normalizeSeasonalAudio(raw:unknown):SeasonalAudioPreferences;
export function seasonalRecordingAllowed(recording:Pick<SeasonalRecording,'kind'|'event'|'playbackPolicy'>,preferences:SeasonalAudioPreferences,localHour:number):boolean;
export function seasonalRecordingBlob(recording:SeasonalRecording):Promise<Blob>;

export function seasonalPublicationFresh(value:unknown,now?:number):boolean;
