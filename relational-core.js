/* Sentience: exact equality logic for nested deterministic transformations. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.__relationalPremiseCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const LETTERS = Object.freeze('ABCDEFGHJKLMNPQRSTUVWXYZ'.split(''));
  const FORM_LABELS = Object.freeze({ distinct: 'distinguishes', merge: 'merges', erase: 'erases distinctions' });
  const CATALOGUES = Object.freeze([4,16,32].map(size => Object.freeze({ value:size, label:`${size} reasoning patterns` })));
  const random = rng => rng && typeof rng.next === 'function' ? rng.next() : Math.random();
  const pick = (rng, xs) => xs[Math.min(xs.length - 1, Math.floor(random(rng) * xs.length))];
  function shuffle(rng, values) { const a=[...values]; for(let i=a.length-1;i>0;i--){const j=Math.floor(random(rng)*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
  function normaliseResolution(value=16) { const n=Number(value); if (![4,16,32].includes(n)) throw Error('Choose 4, 16 or 32 reasoning patterns.'); return n; }
  function normalisePremiseCount(value=1) { if(Number(value)!==1)throw Error('This mode uses exactly one premise per trial.'); return 1; }
  function validateStatement(p) { if(!p || !Object.hasOwn(FORM_LABELS,p.kind))throw Error('Unknown premise operation.'); const a=[p.outer,p.inner,p.left,p.right]; if(a.some(x=>!LETTERS.includes(x))||new Set(a).size!==4)throw Error('Each premise needs four distinct letters.'); if(p.style!=null&&!['before','after'].includes(p.style))throw Error('Unknown operation order.'); return p; }
  function statements(t) { if(!t||!Array.isArray(t.premises)||t.premises.length!==1)throw Error('Exactly one premise is required.'); return t.premises.map(validateStatement); }
  function trialLetters(t) { const p=statements(t)[0];return [p.outer,p.left,p.right,p.inner]; }
  function validateTrial(t) { statements(t); const directionResolution=normaliseResolution(t.directionResolution);return {premiseCount:1,letterCount:4,letters:trialLetters(t),directionResolution,topology:'nested-transform'}; }
  function makeTrial(p,resolution) { validateStatement(p);return {mode:0,publicMode:1,premiseCount:1,directionResolution:normaliseResolution(resolution),premises:[{...p}],letters:[p.outer,p.left,p.right,p.inner],symbols:[p.outer,p.left,p.right,p.inner],topology:'nested-transform'}; }
  function surface(p) {validateStatement(p); const before=p.style==='before';return {first:before?p.inner:p.outer,last:before?p.outer:p.inner,order:before?'before':'after'};}
  function renderStatement(p) { const s=surface(p); if(p.kind==='erase')return `${s.first} ${s.order} ${s.last} erases distinctions between ${p.left} and ${p.right}`;return `${s.first} ${s.order} ${s.last} ${FORM_LABELS[p.kind]} ${p.left} ${p.kind==='distinct'?'from':'with'} ${p.right}`; }
  function renderTrial(t) {return renderStatement(statements(t)[0])+'.';}
  function speechParts(p) {const s=surface(p),letter=x=>'letter-'+x.toLowerCase();return p.kind==='erase'?[letter(s.first),s.order,letter(s.last),'erases-distinctions-between',letter(p.left),'and',letter(p.right)]:[letter(s.first),s.order,letter(s.last),FORM_LABELS[p.kind],letter(p.left),p.kind==='distinct'?'from':'with',letter(p.right)];}
  const termKey=(chain,obj)=>chain.reduce((v,f)=>`${f}(${v})`,obj);
  function buildUniverse(ps) {
    const objects=[...new Set(ps.flatMap(p=>[p.left,p.right]))].sort();
    const chains=[];const seen=new Set();
    function addChain(c){const k=c.join('>');if(!seen.has(k)){seen.add(k);chains.push(c);}}
    ps.forEach(p=>{addChain([p.inner]);addChain([p.outer]);addChain([p.inner,p.outer]);});
    const nodes=[],index=new Map();
    function addTerm(chain,obj) { if(!chain.length){if(!index.has(obj)){index.set(obj,nodes.length);nodes.push({key:obj,func:null,arg:null});}return index.get(obj);}const arg=addTerm(chain.slice(0,-1),obj),func=chain[chain.length-1],key=termKey(chain,obj);if(!index.has(key)){index.set(key,nodes.length);nodes.push({key,func,arg});}return index.get(key); }
    for(const o of objects)addTerm([],o);for(const c of chains)for(const o of objects)addTerm(c,o);
    const queries=[];for(const c of chains)for(let a=0;a<objects.length;a++)for(let b=a+1;b<objects.length;b++)queries.push({chain:c,left:objects[a],right:objects[b],a:addTerm(c,objects[a]),b:addTerm(c,objects[b]),key:`${c.join('>')}|${objects[a]}|${objects[b]}`});
    function facts(p) {const a=index.get(termKey([p.inner,p.outer],p.left)),b=index.get(termKey([p.inner,p.outer],p.right));const f=[{a,b,eq:p.kind!=='distinct'}];if(p.kind==='erase')f.push({a:index.get(termKey([p.inner],p.left)),b:index.get(termKey([p.inner],p.right)),eq:false});return f;}
    return {objects,chains,nodes,index,queries,facts};
  }
  function solve(universe,facts,extra) {
    const n=universe.nodes.length,parent=Array.from({length:n},(_,i)=>i),rank=Array(n).fill(0),neq=[];
    const find=x=>{while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;};
    const join=(a,b)=>{a=find(a);b=find(b);if(a===b)return false;if(rank[a]<rank[b])[a,b]=[b,a];parent[b]=a;if(rank[a]===rank[b])rank[a]++;return true;};
    for(const f of extra?[...facts,extra]:facts)f.eq?join(f.a,f.b):neq.push(f);
    let changed=true;while(changed){changed=false;const signatures=new Map();universe.nodes.forEach((t,i)=>{if(t.func===null)return;const k=t.func+'|'+find(t.arg);if(signatures.has(k))changed=join(i,signatures.get(k))||changed;else signatures.set(k,i);});}
    const sat=neq.every(f=>find(f.a)!==find(f.b));
    return {sat,find,classes:()=>{const m=new Map();universe.nodes.forEach((v,i)=>{const r=find(i);if(!m.has(r))m.set(r,[]);m.get(r).push(v.key);});return [...m.values()];},functionRows:()=>universe.nodes.filter(t=>t.func!==null).map(t=>({function:t.func,input:find(t.arg),output:find(universe.index.get(t.key))})),values:()=>Object.fromEntries(universe.nodes.filter(t=>t.func===null).map(t=>[t.key,find(universe.index.get(t.key))]))};
  }
  function entailed(universe,facts,sol,q) {if(sol.find(q.a)===sol.find(q.b))return 0;return solve(universe,facts,{a:q.a,b:q.b,eq:true}).sat?null:1;}
  function contrastKind(a,b) {const x=a.chain,y=b.chain;if(a.left!==b.left||a.right!==b.right)return null;if(x.length===2&&y.length===2){if(x[0]===y[1]&&x[1]===y[0])return 'order';if(x[0]===y[0]&&x[1]!==y[1])return 'observer';if(x[1]===y[1]&&x[0]!==y[0])return 'context';}if(x.length!==y.length){const single=x.length===1?x:y,compound=x.length===2?x:y;if(compound.includes(single[0]))return compound[1]===single[0]?'context-input':'nested-loss';}return null;}
  function queryWords(q,status) {const verb=status?'distinguishable':'merged',path=q.chain.join(' then ');return `${q.left} and ${q.right} are ${verb} after ${path}`;}
  function evaluateStatements(p,q,options={}) {
    validateStatement(p);validateStatement(q);const u=buildUniverse([p,q]),fp=u.facts(p),fq=u.facts(q),both=[...fp,...fq],sp=solve(u,fp),sq=solve(u,fq),sj=solve(u,both);
    if(!sj.sat)return {wholeTrialMatch:false,isMatch:false,responseVector:[false],statementMatches:[false],satisfiable:false,type:'inconsistent',explanation:'These premises conflict under the transformation rules, so this pair is not a valid trial.',proof:null};
    const statuses=u.queries.map(r=>({query:r,joint:entailed(u,both,sj,r),first:entailed(u,fp,sp,r),second:entailed(u,fq,sq,r)}));
    const novel=statuses.filter(r=>r.joint!==null&&r.first!==r.joint&&r.second!==r.joint).sort((a,b)=>b.query.chain.length-a.query.chain.length||a.query.key.localeCompare(b.query.key));
    let result=null;
    if(novel.length){const v=novel[0];result={type:'object-bridge',explanation:`MATCH: together the premises establish that ${queryWords(v.query,v.joint)}. Neither premise alone establishes this relation.`,derived:{kind:'relation',chain:[...v.query.chain],left:v.query.left,right:v.query.right,status:v.joint}};}
    const contrasts=[];if(!result)for(let i=0;i<statuses.length;i++)for(let j=i+1;j<statuses.length;j++){
      const a=statuses[i],b=statuses[j],kind=contrastKind(a.query,b.query);if(!kind||a.joint===null||b.joint===null||a.joint===b.joint)continue;
      const forcesContrast=facts=>!solve(u,[...facts,{a:a.query.a,b:a.query.b,eq:true},{a:b.query.a,b:b.query.b,eq:true}]).sat&&!solve(u,[...facts,{a:a.query.a,b:a.query.b,eq:false},{a:b.query.a,b:b.query.b,eq:false}]).sat;
      if(forcesContrast(fp)||forcesContrast(fq))continue;
      const lead=kind==='order'?'Operation order changes whether the pair remains distinguishable.':kind==='observer'?'The two observers distinguish different information in the same transformed pair.':kind==='context'||kind==='context-input'?'The same observer distinguishes the pair in one context but merges it in the other.':'Combining the premises reveals a distinction that a further transformation erases.';
      contrasts.push({type:kind,explanation:`MATCH: ${lead} Together: ${queryWords(a.query,a.joint)}; ${queryWords(b.query,b.joint)}. Neither premise alone establishes this contrast.`,derived:{kind:'contrast',type:kind,observations:[{chain:[...a.query.chain],left:a.query.left,right:a.query.right,status:a.joint},{chain:[...b.query.chain],left:b.query.left,right:b.query.right,status:b.joint}]}});
    }
    if(!result&&contrasts.length){const priority={order:0,observer:1,context:2,'context-input':3,'nested-loss':4};result=contrasts.sort((a,b)=>priority[a.type]-priority[b.type])[0];}
    const isMatch=!!result;
    const modelOf=s=>({classes:s.classes(),functions:s.functionRows(),values:s.values()});
    function countermodel(facts) {
      if(!result)return null;
      const d=result.derived;
      if(d.kind==='relation'){const query=u.queries.find(q=>q.key===`${d.chain.join('>')}|${d.left}|${d.right}`);const candidate=solve(u,facts,{a:query.a,b:query.b,eq:d.status===1});return candidate.sat?modelOf(candidate):null;}
      const qs=d.observations.map(o=>u.queries.find(q=>q.key===`${o.chain.join('>')}|${o.left}|${o.right}`));
      for(const eq of [true,false]){const candidate=solve(u,[...facts,...qs.map(q=>({a:q.a,b:q.b,eq}))]);if(candidate.sat)return modelOf(candidate);}return null;
    }
    return {wholeTrialMatch:isMatch,isMatch,responseVector:[isMatch],statementMatches:[isMatch],matchedCount:Number(isMatch),premiseCount:1,satisfiable:true,type:result?.type||'undetermined',explanation:result?.explanation||'NO MATCH: the shared letters do not jointly force a new relation or a new observer, context, order or erasure contrast. Several transformation models remain possible.',derived:result?.derived||null,proof:{logic:'equality with uninterpreted deterministic unary functions',requiresBoth:isMatch,checkedQueries:statuses.length,model:options.includeModel?modelOf(sj):undefined,withoutCurrent:options.includeModel&&isMatch?countermodel(fp):undefined,withoutTarget:options.includeModel&&isMatch?countermodel(fq):undefined}};
  }
  function evaluateConflictMatrix(target,current) {validateTrial(target);validateTrial(current);return {...evaluateStatements(statements(target)[0],statements(current)[0],{includeModel:true}),directionResolution:current.directionResolution};}
  function permutations(a){return a.length?a.flatMap((v,i)=>permutations(a.filter((_,j)=>j!==i)).map(r=>[v,...r])):[[]];}
  const canonicalP=kind=>({outer:'A',inner:'D',left:'B',right:'C',kind,style:'after'});
  const patternKey=p=>{const encode=(swap)=>{const r=x=>swap?(x==='B'?'C':x==='C'?'B':x):x;return `${p.targetKind}|${p.current.kind}|${r(p.current.outer)}>${r(p.current.inner)}|${[r(p.current.left),r(p.current.right)].sort().join('')}|${p.match?'M':'N'}`;};return [encode(false),encode(true)].sort()[0];};
  let allPatterns=null;const catalogueCache=new Map();
  function buildPatterns() {
    if(allPatterns)return allPatterns;
    const bases=[];for(const targetKind of ['distinct','merge','erase'])for(const omitted of ['A','B','C','D',null]){
      const letters=omitted?['A','B','C','D'].filter(x=>x!==omitted).concat('E'):['A','B','C','D'];
      for(const tuple of permutations(letters)){const [outer,inner,left,right]=tuple;if(left>right)continue;for(const kind of ['distinct','merge','erase']){
        const p={outer,inner,left,right,kind,style:'after'},evaluation=evaluateStatements(canonicalP(targetKind),p);if(!evaluation.satisfiable)continue;
        bases.push({targetKind,current:p,match:evaluation.wholeTrialMatch,type:evaluation.type,overlap:omitted?3:4,key:''});
      }}
    }
    const unique=new Map();for(const p of bases){p.key=patternKey(p);if(!unique.has(p.key))unique.set(p.key,p);}allPatterns=[...unique.values()];return allPatterns;
  }
  function corePatterns() {
    const specs=[
      {targetKind:'distinct',match:true,current:{outer:'A',inner:'D',left:'C',right:'E',kind:'merge',style:'after'}},
      {targetKind:'distinct',match:false,current:{outer:'E',inner:'A',left:'B',right:'C',kind:'merge',style:'after'}},
      {targetKind:'merge',match:true,current:{outer:'A',inner:'E',left:'B',right:'C',kind:'distinct',style:'after'}},
      {targetKind:'merge',match:false,current:{outer:'D',inner:'A',left:'C',right:'E',kind:'distinct',style:'after'}}
    ];
    return specs.map(p=>{const e=evaluateStatements(canonicalP(p.targetKind),p.current);if(e.wholeTrialMatch!==p.match)throw Error('Core inference template failed.');p.type=e.type;p.overlap=3;p.key=patternKey(p);return p;});
  }
  const SELECTED_PATTERN_KEYS = Object.freeze({
  "16": [
    "distinct|merge|A>D|BE|M",
    "distinct|merge|A>E|BD|N",
    "distinct|merge|A>E|BC|M",
    "distinct|merge|E>A|BC|N",
    "merge|erase|E>D|BC|M",
    "merge|distinct|D>A|BE|N",
    "merge|erase|E>D|AB|N",
    "merge|distinct|A>E|BC|M",
    "merge|erase|A>E|BC|N",
    "merge|erase|E>A|BC|M",
    "merge|distinct|A>B|CD|N",
    "merge|distinct|D>A|BC|M",
    "erase|distinct|D>E|BC|N",
    "erase|erase|D>E|BC|M",
    "erase|distinct|E>D|BC|M",
    "erase|erase|E>D|BC|N"
  ],
  "32": [
    "distinct|erase|E>D|BC|M",
    "distinct|merge|A>D|BE|M",
    "distinct|merge|A>E|BD|N",
    "distinct|erase|E>D|AB|N",
    "distinct|merge|A>E|BC|M",
    "distinct|merge|E>A|BC|N",
    "merge|erase|D>E|BC|N",
    "merge|merge|E>D|BC|N",
    "merge|erase|E>D|BC|M",
    "merge|distinct|A>D|BE|M",
    "merge|merge|A>D|BE|M",
    "merge|erase|A>D|BE|M",
    "merge|distinct|A>E|BD|N",
    "merge|distinct|D>A|BE|N",
    "merge|erase|E>D|AB|N",
    "merge|distinct|A>E|BC|M",
    "merge|erase|A>E|BC|N",
    "merge|erase|E>A|BC|M",
    "merge|distinct|A>B|CD|N",
    "merge|erase|A>D|BC|N",
    "merge|distinct|D>A|BC|M",
    "merge|erase|D>A|BC|M",
    "erase|distinct|D>E|BC|N",
    "erase|merge|D>E|BC|M",
    "erase|erase|D>E|BC|M",
    "erase|distinct|E>D|BC|M",
    "erase|erase|E>D|BC|N",
    "erase|distinct|A>D|BE|M",
    "erase|distinct|E>D|AB|N",
    "erase|merge|E>A|BC|N",
    "erase|erase|E>A|BC|M",
    "erase|erase|E>B|AC|N"
  ]
});
  function getCatalogue(size=16) {
    size=normaliseResolution(size);if(catalogueCache.has(size))return catalogueCache.get(size);
    let selected;
    if(size===4)selected=corePatterns();
    else {
      const byKey=new Map(buildPatterns().map(p=>[p.key,p]));
      selected=SELECTED_PATTERN_KEYS[size].map(key=>{const pattern=byKey.get(key);if(!pattern)throw Error('A selected inference pattern failed validation: '+key);return pattern;});
    }
    const frozen=Object.freeze(selected.map(p=>Object.freeze({...p,current:Object.freeze({...p.current})})));catalogueCache.set(size,frozen);return frozen;
  }
  function fresh(rng,resolution) {const catalogue=getCatalogue(resolution),kinds=[...new Set(catalogue.map(p=>p.targetKind))],a=shuffle(rng,LETTERS).slice(0,4);return makeTrial({outer:a[0],inner:a[1],left:a[2],right:a[3],kind:pick(rng,kinds),style:random(rng)<.5?'before':'after'},resolution);}
  function generateTrial(rng,options={}){normalisePremiseCount(options.premiseCount??1);return fresh(rng,normaliseResolution(options.directionResolution??16));}
  function generateMaximalWarmupTrial(rng,previous,options={}){const t=generateTrial(rng,{...options,directionResolution:options.directionResolution??previous?.directionResolution??16});Object.assign(t,{nBackWarmup:true,scored:false,submitted:false,nBackRequestedMatch:false,nBackMatch:false,isMatch:false,statementMatchVector:[false],conflictResponseVector:[false],logicalInterference:{source:'independent-warmup',valid:true}});return t;}
  function generateMaximalScoredTrial(rng,target,previous=target,options={}){
    const resolution=normaliseResolution(options.directionResolution??target.directionResolution);normalisePremiseCount(options.premiseCount??1);validateTrial(target);if(resolution!==target.directionResolution)throw Error('The target belongs to another reasoning catalogue.');
    const base=statements(target)[0],wanted=!!options.match,catalogue=getCatalogue(resolution),sourceKinds=new Set(catalogue.map(p=>p.targetKind));
    const source=catalogue.filter(p=>p.targetKind===base.kind&&sourceKinds.has(p.current.kind));
    const groups=[...new Set(source.map(p=>`${p.current.kind}|${p.overlap}`))].filter(key=>[true,false].every(label=>source.some(p=>`${p.current.kind}|${p.overlap}`===key&&p.match===label)));
    if(!groups.length)throw Error('No balanced inference group supports this source.');
    const group=pick(rng,groups),candidates=source.filter(p=>`${p.current.kind}|${p.overlap}`===group&&p.match===wanted);
    const pattern=pick(rng,candidates),map={A:base.outer,D:base.inner,B:base.left,C:base.right,E:pick(rng,LETTERS.filter(x=>!trialLetters(target).includes(x)))};
    // B/C are symmetric objects; their presentation is independently shuffled.
    if(random(rng)<.5)[map.B,map.C]=[map.C,map.B];const p={...pattern.current,outer:map[pattern.current.outer],inner:map[pattern.current.inner],left:map[pattern.current.left],right:map[pattern.current.right],style:random(rng)<.5?'before':'after'};if(random(rng)<.5)[p.left,p.right]=[p.right,p.left];
    const t=makeTrial(p,resolution),evaluation=evaluateConflictMatrix(target,t);if(!evaluation.satisfiable||evaluation.wholeTrialMatch!==wanted)throw Error('Independent inference verification failed.');
    Object.assign(t,{nBackWarmup:false,scored:true,submitted:false,nBackRequestedMatch:wanted,nBackMatch:evaluation.wholeTrialMatch,isMatch:evaluation.wholeTrialMatch,statementMatchVector:[evaluation.wholeTrialMatch],conflictResponseVector:[evaluation.wholeTrialMatch],logicalInterference:{source:'n-back-target',pattern:pattern.key,type:evaluation.type,letterOverlap:pattern.overlap,valid:true},inferenceExplanation:evaluation.explanation});return t;
  }
  function evaluateHistory(history,index,nBackLevel){const n=Math.max(1,Math.min(8,Math.round(Number(nBackLevel)||1))),j=index-n;if(j<0)return {warmup:true,scored:false,isMatch:false,wholeTrialMatch:false,responseVector:[false],statementMatches:[false],currentIndex:index,targetIndex:j,nBackLevel:n};return {...evaluateConflictMatrix(history[j],history[index]),warmup:false,scored:true,currentIndex:index,targetIndex:j,nBackLevel:n};}
  return Object.freeze({version:3,LETTERS,FORM_LABELS,CATALOGUES,normaliseResolution,normalisePremiseCount,validateStatement,validateTrial,statements,trialLetters,makeTrial,renderStatement,renderTrial,speechParts,evaluateStatements,evaluateConflictMatrix,evaluateHistory,generateTrial,generateMaximalWarmupTrial,generateMaximalScoredTrial,getCatalogue,termKey});
});
