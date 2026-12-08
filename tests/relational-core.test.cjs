'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../relational-core.js');
const P=(kind,outer='A',inner='D',left='B',right='C',style='after')=>({kind,outer,inner,left,right,style});
const rng=seed=>({next(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;}});
function value(model,chain,object){let n=model.values[object];for(const f of chain){const row=model.functions.find(r=>r.function===f&&r.input===n);n=row?row.output:0;}return n;}
function holds(p,m){const a=value(m,[p.inner,p.outer],p.left),b=value(m,[p.inner,p.outer],p.right);if(p.kind==='distinct')return a!==b;if(a!==b)return false;return p.kind!=='erase'||value(m,[p.inner],p.left)!==value(m,[p.inner],p.right);}
function conclusion(d,m){if(d.kind==='relation')return Number(value(m,d.chain,d.left)!==value(m,d.chain,d.right))===d.status;const s=d.observations.map(q=>value(m,q.chain,q.left)!==value(m,q.chain,q.right));return s[0]!==s[1];}
test('four letters and spoken/displayed operation order agree',()=>{
  for(const kind of ['distinct','merge','erase'])for(const style of ['before','after']){
    const p=P(kind,'A','D','B','C',style),text=core.renderStatement(p),tokens=core.speechParts(p);
    assert.equal((text.match(/\b[A-Z]\b/g)||[]).length,4);assert.equal(tokens.filter(x=>x.startsWith('letter-')).length,4);
    assert.equal(tokens[0],style==='after'?'letter-a':'letter-d');assert.equal(tokens[1],style);assert.equal(tokens[2],style==='after'?'letter-d':'letter-a');
    assert.equal(core.evaluateStatements(p,P('merge','A','D','C','E')).wholeTrialMatch,core.evaluateStatements({...p,style:style==='before'?'after':'before'},P('merge','A','D','C','E')).wholeTrialMatch);
  }
});
test('object bridge composes; identical overlap with reversed order does not',()=>{
  const p=P('merge'),match=P('distinct','A','D','C','E'),lure=P('distinct','D','A','C','E');
  const a=core.evaluateStatements(p,match,{includeModel:true}),b=core.evaluateStatements(p,lure,{includeModel:true});
  assert.equal(a.type,'object-bridge');assert.equal(a.wholeTrialMatch,true);assert.equal(b.wholeTrialMatch,false);assert.equal(a.derived.status,1);
  assert.ok(holds(p,a.proof.model)&&holds(match,a.proof.model));assert.ok(conclusion(a.derived,a.proof.model));
  assert.ok(holds(p,a.proof.withoutCurrent)&&!conclusion(a.derived,a.proof.withoutCurrent));
  assert.ok(holds(match,a.proof.withoutTarget)&&!conclusion(a.derived,a.proof.withoutTarget));
});
test('order contrast and context-sensitive loss are genuine joint consequences',()=>{
  const order=core.evaluateStatements(P('distinct'),P('merge','D','A'),{includeModel:true});assert.equal(order.type,'order');
  const context=core.evaluateStatements(P('erase','H','G'),P('distinct','A','H'),{includeModel:true});assert.equal(context.wholeTrialMatch,true);assert.equal(context.type,'context-input');
  for(const e of [order,context]){assert.ok(e.proof.withoutCurrent);assert.ok(e.proof.withoutTarget);assert.ok(!conclusion(e.derived,e.proof.withoutCurrent));assert.ok(!conclusion(e.derived,e.proof.withoutTarget));}
});
test('inconsistency, repetition and independent worlds cannot manufacture a match',()=>{
  assert.equal(core.evaluateStatements(P('distinct'),P('merge')).satisfiable,false);
  assert.equal(core.evaluateStatements(P('erase'),P('erase')).wholeTrialMatch,false);
  assert.equal(core.evaluateStatements(P('distinct'),P('merge','E','H','F','G')).wholeTrialMatch,false);
});
test('catalogues contain exactly 4/16/32 unique balanced directed patterns',()=>{
  let previous=[];
  for(const n of [4,16,32]){
    const patterns=core.getCatalogue(n);assert.equal(patterns.length,n);assert.equal(new Set(patterns.map(p=>p.key)).size,n);
    for(const p of previous)assert.ok(patterns.some(q=>p.key===q.key));previous=patterns;
    for(const p of patterns){assert.ok(patterns.some(q=>q.targetKind===p.targetKind&&q.current.kind===p.current.kind&&q.overlap===p.overlap&&q.match!==p.match));const e=core.evaluateStatements(P(p.targetKind),p.current,{includeModel:true});assert.equal(e.wholeTrialMatch,p.match);assert.equal(e.satisfiable,true);assert.ok(holds(P(p.targetKind),e.proof.model)&&holds(p.current,e.proof.model));if(p.match){assert.ok(conclusion(e.derived,e.proof.model));assert.ok(holds(P(p.targetKind),e.proof.withoutCurrent)&&!conclusion(e.derived,e.proof.withoutCurrent));assert.ok(holds(p.current,e.proof.withoutTarget)&&!conclusion(e.derived,e.proof.withoutTarget));}}
    if(n>=16)for(const t of ['object-bridge','order','observer','context','context-input','nested-loss'])assert.ok(patterns.some(p=>p.type===t),t);
  }
});
test('every pattern is reachable, N=1..8 compares exactly its designated target',()=>{
  for(const resolution of [4,16,32]){
    const seen=new Set();
    for(let n=1;n<=8;n++){
      const r=rng(7000+resolution*20+n),history=[];
      for(let i=0;i<240;i++){
        const want=r.next()<.5;const current=i<n?core.generateMaximalWarmupTrial(r,history.at(-1),{premiseCount:1,directionResolution:resolution}):core.generateMaximalScoredTrial(r,history[i-n],history.at(-1),{match:want,premiseCount:1,directionResolution:resolution});
        history.push(current);const e=core.evaluateHistory(history,i,n);assert.equal(e.warmup,i<n);if(i>=n){assert.equal(e.wholeTrialMatch,want);seen.add(current.logicalInterference.pattern);}assert.equal((core.renderTrial(current).match(/\b[A-Z]\b/g)||[]).length,4);
      }
    }
    assert.deepEqual([...seen].sort(),core.getCatalogue(resolution).map(p=>p.key).sort());
  }
});
test('advanced catalogue is not predicted by verb pair, overlap, or operator equality',()=>{
  const patterns=core.getCatalogue(32);
  for(const feature of [p=>`${p.targetKind}|${p.current.kind}`,p=>String(p.overlap),p=>String(p.current.outer==='A'&&p.current.inner==='D'),p=>String(p.current.outer==='D'&&p.current.inner==='A')]){
    const values=new Set(patterns.map(feature));for(const v of values){const labels=new Set(patterns.filter(p=>feature(p)===v).map(p=>p.match));assert.equal(labels.size,2,`Confounded feature ${v}`);}
  }
});

test('extended catalogues keep all operation forms reachable during long sessions',()=>{
  for(const n of [16,32]){
    const patterns=core.getCatalogue(n),kinds=['distinct','merge','erase'];
    for(const source of kinds){const reached=new Set([source]);let changed=true;while(changed){changed=false;for(const p of patterns)if(reached.has(p.targetKind)&&!reached.has(p.current.kind)){reached.add(p.current.kind);changed=true;}}assert.deepEqual([...reached].sort(),[...kinds].sort(),`Absorbing form state at ${n}: ${source}`);}
  }
});
