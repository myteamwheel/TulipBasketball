import test from 'node:test';
import assert from 'node:assert/strict';
import {profileResolver} from '../../scripts/lib/researchProfiles.mjs';
import metadata from '@/data/manager-research-metadata.json';
const player={gsis_id:'00-123',espn_id:'456',display_name:'T.J. Hockenson',first_name:'Thomas',last_name:'Hockenson',football_name:'T.J.',birth_date:'1997-07-03'};
test('research profile joins normalize IDs and support an exact ESPN identity',()=>{
 const find=profileResolver([player]);
 assert.equal(find({gsis_id:' 00-123 ',full_name:'T.J. Hockenson'}),player);
 assert.equal(find({espn_id:456,full_name:'T.J. Hockenson'}),player);
});
test('a unique normalized name plus exact birth date can resolve missing cross-provider IDs',()=>{
 const find=profileResolver([player]);
 assert.equal(find({full_name:'TJ Hockenson Jr.',birth_date:'1997-07-03'}),player);
 assert.equal(find({full_name:'TJ Hockenson',birth_date:'1998-07-03'}),null);
 assert.equal(profileResolver([player,{...player,gsis_id:'00-999'}])({full_name:'TJ Hockenson',birth_date:'1997-07-03'}),null);
});
test('a stale provider ID cannot attach a different named player',()=>{
 const other={...player,gsis_id:'00-999',espn_id:'789',display_name:'Ryan Izzo',first_name:'Ryan',football_name:'Ryan',last_name:'Izzo',birth_date:'1995-12-21'};
 const conklin={...player,gsis_id:'00-888',espn_id:'321',display_name:'Tyler Conklin',first_name:'Tyler',football_name:'Tyler',last_name:'Conklin',birth_date:'1995-07-30'};
 const find=profileResolver([other,conklin]);
 assert.equal(find({gsis_id:'00-999',full_name:'Tyler Conklin',birth_date:'1995-07-30'}),conklin);
 assert.equal(find({gsis_id:'00-999',full_name:'Unrelated Person'}),null);
});
test('collected metadata preserves entry seasons across the provider-ID transition',()=>{
 for(const [id,year] of [['5844',2019],['5849',2019],['6794',2020],['7564',2021],['7610',2021]] as const)assert.equal(metadata.players[id].entryYear,year);
});
