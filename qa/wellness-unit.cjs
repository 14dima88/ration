'use strict';
const assert=require('node:assert/strict'); const {clean,validate,stats,dateOK,offset}=require('../ration-iphone/wellness.js');
for(const bad of ['2025-02-29','2026-02-31','2026-11-31','12/19/26','2026-00-00','1899-12-31','2200-01-01',null])assert(!dateOK(bad));
assert(dateOK('2024-02-29'));assert.equal(offset('2026-03-30',-1),'2026-03-29');assert.equal(offset('2026-01-01',-1),'2025-12-31');assert.equal(offset('2026-10-25',1),'2026-10-26');
const s=clean(),day='2026-12-19', water=(id,ml,date=day)=>({id,ml,date,kind:'water'}),measure=(id,val,date=day)=>({id,date,kind:'measure',field:'kg',value:val}),work=(title,min)=>({id:'c',date:day,kind:'workout',title,min});
s.entries=[water('old',900,'2026-12-12'),water('a',250),water('b',550),measure('m',72.1,'2026-12-13'),measure('n',72.7),work('Ходьба',17)];s.goal=1900;assert.deepEqual(validate(s),s);const r=stats(s,day);assert.deepEqual([r.water,r.waterDays,r.minutes,r.workouts,r.delta],[800,1,17,1,0.6]);assert.deepEqual(r.weights,[72.1,72.7]);assert.equal(stats(clean(),day).delta,null);assert.equal(r.days.length,7);assert.equal(r.days[0].date,'2026-12-13');
for(const bad of [[water('a',0)],[water('a',-3)],[water('a',23.3)],[water('a',20001)],[water('same',10),water('same',10)],[measure('a',72),measure('b',74)],[measure('a',72.12)],[{...measure('a',1),field:'__proto__'}],[{...measure('a',1),field:'toString'}],[work(' ',50)],[work('test',1500)]])assert.throws(()=>validate({...s,entries:bad}));
for(const bad of [null,{},[],{...s,format:'ration'}, {...s,goal:'2000'}, {...s,version:2}])assert.throws(()=>validate(bad));
console.log('PASS: validation, duplicate ids/measurements, decimal precision, weekly totals, local calendar/DST, no synthetic missing values.');
