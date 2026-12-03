import crypto from 'node:crypto';
import { bad, coordinate } from './place-index.mjs';

/** BM1 encodes rounded WGS84 microdegrees; checksum catches accidental transcription errors. */
export function encodePin(lat,lon){const a=Math.round((coordinate(lat,90)+90)*1e6).toString(36).toUpperCase(),b=Math.round((coordinate(lon,180)+180)*1e6).toString(36).toUpperCase();const body=`BM1-${a}-${b}`;return body+'-'+crypto.createHash('sha256').update(body).digest('hex').slice(0,4).toUpperCase();}
export function decodePin(value){const match=String(value).toUpperCase().match(/^BM1-([0-9A-Z]{1,6})-([0-9A-Z]{1,6})-([0-9A-F]{4})$/);if(!match)throw bad('Invalid BMap Pin.');const body=`BM1-${match[1]}-${match[2]}`;if(crypto.createHash('sha256').update(body).digest('hex').slice(0,4).toUpperCase()!==match[3])throw bad('BMap Pin checksum failed.');const lat=coordinate(parseInt(match[1],36)/1e6-90,90),lon=coordinate(parseInt(match[2],36)/1e6-180,180);return {lat,lon,pin:encodePin(lat,lon),algorithm:'BM1 / WGS84 microdegrees',postalAddress:false};}
