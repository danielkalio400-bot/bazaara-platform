export type Capability={id:string;product:string;group:string;name:string;availability:"local"|"native"|"device"|"service";source:string};
export const capabilities:Capability[];export const groups:Record<string,Record<string,string>>;export const sources:Record<string,string>;export const productTools:Record<string,string[]>;
