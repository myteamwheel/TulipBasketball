import test from 'node:test';import assert from 'node:assert/strict';
import {researchDate} from './researchDates';
test('research timestamps have the same Eastern calendar date on the server and client',()=>{
 assert.equal(researchDate('2026-12-08T02:27:45.883Z'),'Dec 7, 2026');
 assert.equal(researchDate('2026-12-08T20:35:40.372Z'),'Dec 8, 2026');
 assert.equal(researchDate('2026-06-01T03:30:00Z'),'May 31, 2026');
});
