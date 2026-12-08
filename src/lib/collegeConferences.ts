import json from '@/data/college-conferences.json';
export type CollegeBackground={conference:string;division:string;season:number|null;schoolId:string|null};
const archive=json as unknown as {checkedAt:string;firstYear:number;latestYear:number;credit:string;sources:string[];index:Record<string,string>;memberships:Record<string,[string,string]>};
export const collegeReference={checkedAt:archive.checkedAt,firstYear:archive.firstYear,latestYear:archive.latestYear,credit:archive.credit,sources:archive.sources};
const key=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
export function collegeBackground(college:string|null,entryYear:number|null,era:'entry'|'current'='entry'):CollegeBackground{
 const unknown={conference:'Unknown',division:'Unknown',season:null,schoolId:null};
 if(!college||/[;|]/.test(college))return unknown;
 if(['nocollege','vcu'].includes(key(college)))return {conference:'Other pathways',division:'No college football',season:null,schoolId:null};
 const schoolId=archive.index[key(college)];
 const season=era==='current'?archive.latestYear:entryYear===null?null:entryYear-1;
 if(!schoolId||season===null)return {...unknown,season,schoolId:schoolId??null};
 const found=archive.memberships[`${schoolId}:${season}`];
 return found?{conference:found[0],division:found[1],season,schoolId}:{...unknown,season,schoolId};
}
