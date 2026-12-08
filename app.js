/* Nested relational listening. Persistent letter identities; independent optional number streams. */
(function (env) {
  'use strict';
  const doc=env.document, $=id=>doc.getElementById('rel-'+id);
  const core=env.__relationalPremiseCore, numberCore=env.__relationalNumberCore;
  const player=env.__relationalSpeech.createPlayer(env), now=()=>env.performance.now();
  const controls=['n','premise-count','resolution','session','probability','rate','gap','volume','interval','number-task','suffix-task'];
  const savedControls=[...controls,'premise-volume'];
  const storageKey='sentience-nested-relational-v3';
  const defaults={n:'2','premise-count':'1',resolution:'32',session:'15',probability:'65',rate:'1',gap:'0',volume:'0.8',interval:'0','number-task':false,'suffix-task':false,'premise-volume':'80'};
  const rng={next:()=>env.Math.random()};
  let numberGenerator=null, continuous=null, lastPremiseVolume=80, reviewEntries=[];
  const defaultWorld='A = hormone\nB = black hole\nC = coral reef\nD = tectonic plate\nE = bridge\nF = fungal network\nG = chess bishop\nH = theorem\nI = immune system\nJ = neuron\nK = antibody\nL = cathedral\nM = market\nN = algorithm\nO = orchestra\nP = planet\nQ = enzyme\nR = river\nS = supply chain\nT = contract\nU = volcano\nV = violin\nW = pulsar\nX = currency\nY = archive\nZ = mirror';
  $('world').value=defaultWorld;
  try{$('world').value=env.localStorage?.getItem(storageKey+'-world')||defaultWorld;}catch(_){}
  $('world').addEventListener('change',()=>{try{env.localStorage?.setItem(storageKey+'-world',$('world').value.slice(0,12000));}catch(_){}});
  const CONTINUOUS_LOOKAHEAD=4;
  const emptyCount=()=>({shown:0,listened:0});
  const state={running:false,paused:false,testing:false,phase:'idle',token:0,timer:null,clock:null,remaining:0,deadline:0,elapsed:0,activeStarted:0,cadenceStarted:0,settings:null,history:[],current:null,target:null,currentHeard:true,premiseVolume:.8,score:emptyCount()};
  const numeric=(value,min,max,fallback)=>value!==''&&Number.isFinite(Number(value))?Math.min(max,Math.max(min,Number(value))):fallback;
  const premiseLabel=count=>`${count} premise${count===1?'':'s'}`;
  const continuousMode=()=>state.settings?.interval===0;
  const renderTrial=trial=>trial.premises.map((premise,i)=>`${trial.numberPrefixes?trial.numberPrefixes[i]+' ':''}${core.renderStatement(premise)}${trial.numberSuffixes?' '+trial.numberSuffixes[i]:''}.`).join('\n');

  $('n').innerHTML=Array.from({length:8},(_,i)=>`<option value="${i+1}">${i+1}-back</option>`).join('');
  function readSettings(){
    return {
      n:Math.round(numeric($('n').value,1,8,2)),
      premiseCount:1,
      resolution:[4,16,32].includes(Number($('resolution').value))?Number($('resolution').value):32,
      session:$('session').value==='open'?null:numeric($('session').value,1,360,15)*60000,
      probability:numeric($('probability').value,0,100,65)/100,
      rate:[1,1.25,1.5].includes(Number($('rate').value))?Number($('rate').value):1,
      gap:0,
      volume:numeric($('volume').value,0,1,.8),
      premiseVolume:numeric($('premise-volume').value,0,200,80)/100,
      interval:numeric($('interval').value,0,300,0),
      numberTask:$('number-task').checked,suffixTask:$('suffix-task').checked,
      listeningOnly:true
    };
  }
  function writeSettings(values){
    for(const id of savedControls){
      const value=values[id]??defaults[id];
      if(id==='number-task'||id==='suffix-task')$(id).checked=value===true;
      else $(id).value=String(value);
    }
  }
  function saveSettings(){
    const values={};
    for(const id of savedControls)values[id]=id==='number-task'||id==='suffix-task'?$(id).checked:$(id).value;
    values['premise-last-volume']=lastPremiseVolume;
    try{env.localStorage?.setItem(storageKey,JSON.stringify(values));}catch(error){/* Local-file storage may be disabled. */}
  }
  function restoreSettings(){
    writeSettings(defaults);
    try{
      const stored=JSON.parse(env.localStorage?.getItem(storageKey)||'null');
      if(!stored||typeof stored!=='object'||Array.isArray(stored))return;
      // Accept only the controls owned by this edition. Invalid stored select
      // values become their defaults; editable numeric inputs are bounded.
      const allowed={n:['1','2','3','4','5','6','7','8'],'premise-count':['1'],resolution:['4','16','32'],session:['5','10','15','30','60','90','110','120','180','240','300','360','open'],rate:['1','1.25','1.5'],gap:['0'],volume:['0','0.2','0.4','0.6','0.8','1']};
      const values={...defaults};
      for(const [id,options] of Object.entries(allowed))if(options.includes(String(stored[id])))values[id]=String(stored[id]);
      values.probability=String(numeric(stored.probability,0,100,65));
      values.interval=String(numeric(stored.interval,0,300,0));
      values['premise-volume']=String(Math.round(numeric(stored['premise-volume'],0,200,80)));
      lastPremiseVolume=Math.round(numeric(stored['premise-last-volume'],1,200,80));
      values['number-task']=stored['number-task']===true;values['suffix-task']=stored['suffix-task']===true;
      writeSettings(values);
    }catch(error){/* Corrupt or unavailable storage does not block play. */}
  }
  function applyPremiseVolume(save=true){
    const percent=Math.round(numeric($('premise-volume').value,0,200,80));
    $('premise-volume').value=String(percent);
    state.premiseVolume=percent/100;
    if(percent>0)lastPremiseVolume=percent;
    player.setPremiseVolume(state.premiseVolume);
    $('premise-volume-value').textContent=percent===0?'Muted':percent+'%';
    $('premise-volume').setAttribute('aria-valuetext',percent===0?'Muted':percent+' percent');
    $('premise-mute').textContent=percent===0?'Unmute':'Mute';
    $('premise-mute').setAttribute('aria-pressed',String(percent===0));
    $('premise-mute').setAttribute('aria-label',percent===0?'Unmute premise audio':'Mute premise audio');
    if(save)saveSettings();
  }
  function summary(){
    const s=state.running?state.settings:readSettings();
    $('settings-summary').textContent=`${s.n}-back · 1 premise · ${s.resolution} patterns · ${Math.round(s.probability*10000)/100}% matches · ${s.interval===0?'continuous':s.interval+'s per trial'}${s.numberTask?' · numbers before':''}${s.suffixTask?' · numbers after':''}`;
  }
  function stats(){
    $('shown').textContent=state.score.shown;$('completed').textContent=state.score.listened;
  }
  function elapsed(){return state.elapsed+(state.running&&!state.paused?now()-state.activeStarted:0);}
  function clock(){
    const s=state.settings||readSettings(),e=state.running?elapsed():state.elapsed;
    const left=s.session===null?e:Math.max(0,s.session-e),seconds=Math.ceil(left/1000);
    $('clock').textContent=`${s.session===null?'OPEN · ':''}${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
    if(state.running&&s.session!==null&&e>=s.session&&!state.paused&&state.phase==='listening'){complete();return;}
    if(state.running&&state.phase==='listening'){
      const remaining=state.paused?state.remaining:Math.max(0,state.deadline-now());
      $('remaining').textContent=`Next trial in ${(remaining/1000).toFixed(1)}s${state.paused?' · paused':''}`;
      $('timerbar').style.width=s.interval===0?'0%':`${Math.min(100,100*remaining/(s.interval*1000))}%`;
    }
  }
  function buttons(){
    $('start').disabled=state.running;$('pause').disabled=!state.running;
    $('stop').disabled=!state.running&&!state.testing;$('test').disabled=state.running||state.testing;
    $('pause').textContent=state.paused?'Resume':'Pause';
    controls.forEach(id=>$(id).disabled=state.running||state.testing);
    $('world').disabled=state.running||state.testing;
    $('number-volume-field').hidden=!$('number-task').checked&&!$('suffix-task').checked;
  }
  function setPhase(text){$('phase').textContent=text;}
  function clearTimer(){env.clearTimeout(state.timer);state.timer=null;}
  function discardContinuous(){if(continuous)continuous.cancelled=true;continuous=null;}
  function arm(milliseconds){
    clearTimer();state.remaining=milliseconds;state.deadline=now()+milliseconds;const token=state.token;
    state.timer=env.setTimeout(()=>{if(token===state.token&&state.running&&!state.paused&&state.phase==='listening')next();},milliseconds);
  }
  function showReview(){
    const list=$('review-list');list.replaceChildren();
    const completed=reviewEntries.filter(item=>item.heard);
    $('review').hidden=completed.length===0;
    $('review-summary').textContent=`${completed.length} most recent completed trials`;
    for(const item of completed){
      const li=doc.createElement('li');li.value=item.index;
      const title=doc.createElement('p');title.className='review-label';
      title.textContent=item.target?`Trial ${item.index} compared with ${item.index-item.n} · ${item.result.wholeTrialMatch?'MATCH':'NO MATCH'}`:`Trial ${item.index} · memory fill`;
      li.append(title);
      if(item.target){const previous=doc.createElement('p');previous.textContent='Earlier: '+core.renderStatement(item.target.premises[0]);li.append(previous);}
      const current=doc.createElement('p');current.textContent='Current: '+core.renderStatement(item.trial.premises[0]);li.append(current);
      if(item.result){const why=doc.createElement('p');why.className='review-explanation';why.textContent=item.result.explanation||item.result.inference?.explanation||'Compare the bound objects and the order of the nested operations.';li.append(why);}
      list.append(li);
    }
  }
  function markHeard(trial){const item=reviewEntries.find(item=>item.trial===trial);if(item)item.heard=true;}
  function stop(message='Session stopped.'){
    if(state.running&&!state.paused)state.elapsed+=now()-state.activeStarted;
    state.running=false;state.paused=false;state.testing=false;state.phase='idle';state.token++;
    discardContinuous();clearTimer();env.clearInterval(state.clock);player.cancel();player.release();
    $('content').hidden=false;$('paused').hidden=true;$('remaining').textContent='';$('timerbar').style.width='0%';
    setPhase(message);buttons();clock();showReview();
  }
  function audioFailure(){
    if(!state.running)return;
    if(!state.paused)pause();
    $('feedback').textContent='Audio could not play. Check device volume and audio permissions, then press Resume to retry this trial.';
    setPhase('Paused · audio retry needed');
  }
  async function present(){
    state.phase='speaking';state.cadenceStarted=elapsed();
    const trial=state.current,token=state.token;
    setPhase('Listen · answer in your mind');buttons();
    try{
      const ok=await player.playTrial(trial,state.settings);
      if(token!==state.token||!state.running||state.paused||state.current!==trial)return;
      if(!ok){audioFailure();return;}
      state.currentHeard=true;state.score.listened++;markHeard(trial);stats();
      if(state.settings.session!==null&&elapsed()>=state.settings.session){complete();return;}
      const wait=Math.max(0,state.settings.interval*1000-(elapsed()-state.cadenceStarted));
      state.phase='listening';setPhase(wait>0?'Answer in your mind · next trial automatically':'Speech complete · next trial');
      arm(wait);buttons();clock();
    }catch(error){if(token===state.token&&state.running&&!state.paused)audioFailure();}
  }
  function generateEntry(history){
    const s=state.settings,target=history[history.length-s.n]||null,previous=history.at(-1)||null;
    const options={premiseCount:s.premiseCount,directionResolution:s.resolution};
    const trial=target?core.generateMaximalScoredTrial(rng,target,previous,{...options,match:rng.next()<s.probability}):core.generateMaximalWarmupTrial(rng,previous,options);
    trial.nBackWarmup=!target;trial.scored=!!target;
    const expected=target?core.evaluateConflictMatrix(target,trial).responseVector:Array(s.premiseCount).fill(false);
    if(Object.hasOwn(trial,'conclusion')||trial.premises.length!==s.premiseCount||expected.length!==s.premiseCount||!Array.isArray(trial.conflictResponseVector)||trial.conflictResponseVector.length!==expected.length||expected.some((value,i)=>typeof value!=='boolean'||value!==trial.conflictResponseVector[i]))throw new Error('Generated relations did not pass independent re-evaluation.');
    if(s.numberTask){trial.numberPrefixes=numberGenerator.generate(s.premiseCount);trial.numberMatchVector=target?numberCore.evaluate(target.numberPrefixes,trial.numberPrefixes):null;}
    if(s.suffixTask){trial.numberSuffixes=numberGenerator.generate(s.premiseCount);trial.suffixMatchVector=target?numberCore.evaluate(target.numberSuffixes,trial.numberSuffixes):null;}
    return {trial,target,replay:false,started:false,heard:false};
  }
  function retainHistory(history,trial){history.push(trial);if(history.length>state.settings.n)history.shift();}
  function displayEntry(entry){
    const s=state.settings,{trial,target}=entry;
    state.current=trial;state.target=target;state.currentHeard=false;
    if(!entry.replay){
      state.score.shown++;retainHistory(state.history,trial);
      reviewEntries.push({index:state.score.shown,n:s.n,trial,target,heard:false,result:target?core.evaluateConflictMatrix(target,trial):null});
      if(reviewEntries.length>64)reviewEntries.shift();
    }
    const rendered=renderTrial(trial);
    $('triad').textContent=rendered;$('triad').setAttribute('aria-label',rendered);
    $('round').textContent=`Trial ${state.score.shown} · ${s.n}-back · 1 premise · ${s.resolution} patterns`;
    $('warmup').hidden=!!target;
    $('warmup').textContent=`Building memory: ${state.score.shown} of ${s.n}. Your first comparison starts on trial ${s.n+1}.`;
    $('feedback').textContent='';$('remaining').textContent='';$('timerbar').style.width='0%';stats();
  }
  function streamIsCurrent(stream){return continuous===stream&&!stream.cancelled&&state.running&&!state.paused&&state.token===stream.token;}
  function startStreamEntry(stream,entry){
    if(!streamIsCurrent(stream)||entry.started)return;
    entry.started=true;displayEntry(entry);state.phase='speaking';state.cadenceStarted=elapsed();
    setPhase('Continuous listening · answer in your mind');buttons();clock();
  }
  function scheduleStreamEntry(stream,entry){
    if(!streamIsCurrent(stream))return false;
    // Speech is already on the audio clock before the previous trial ends.
    // The last trial may finish after the session limit, but no new one starts.
    if(stream.nextAt>=stream.deadline&&stream.scheduled>0){stream.finalScheduled=true;return false;}
    const when=Math.max(stream.nextAt,player.audioTime()+0.01);
    if(when>=stream.deadline&&stream.scheduled>0){stream.finalScheduled=true;return false;}
    if(stream.scheduled>0&&when>stream.nextAt+0.002)stream.underruns++;
    entry.handle=player.schedulePrepared(entry.prepared,{when,onStart:()=>startStreamEntry(stream,entry)});
    stream.nextAt=entry.handle.endTime;stream.scheduled++;stream.entries.push(entry);
    entry.handle.finished.then(ok=>{
      if(!streamIsCurrent(stream))return;
      if(!ok){audioFailure();return;}
      startStreamEntry(stream,entry);entry.heard=true;state.score.listened++;markHeard(entry.trial);
      if(state.current===entry.trial)state.currentHeard=true;
      stream.entries=stream.entries.filter(item=>item!==entry);stats();
      if(stream.finalScheduled&&!stream.entries.length){finishContinuous(stream);return;}
      refillContinuous(stream);
    }).catch(()=>{if(streamIsCurrent(stream))audioFailure();});
    return true;
  }
  async function prepareStreamEntry(stream,replayEntry=null){
    const entry=replayEntry||generateEntry(stream.plannedHistory);
    if(!entry.replay)retainHistory(stream.plannedHistory,entry.trial);
    entry.prepared=await player.prepareTrial(entry.trial,state.settings);
    return entry;
  }
  async function finishContinuous(stream){
    if(!streamIsCurrent(stream)||stream.finishing)return;
    stream.finishing=true;
    try{
      // Let speaker/Bluetooth output drain only at the final boundary.
      const drained=await player.drainOutput();
      if(streamIsCurrent(stream)){if(drained)complete();else audioFailure();}
    }catch(error){if(streamIsCurrent(stream))audioFailure();}
  }
  async function refillContinuous(stream){
    if(!streamIsCurrent(stream)||stream.refilling||stream.finalScheduled)return;
    stream.refilling=true;
    try{
      while(streamIsCurrent(stream)&&stream.entries.length<CONTINUOUS_LOOKAHEAD&&!stream.finalScheduled){
        if(stream.nextAt>=stream.deadline){stream.finalScheduled=true;break;}
        const entry=await prepareStreamEntry(stream);
        if(!streamIsCurrent(stream))return;
        if(!scheduleStreamEntry(stream,entry))break;
      }
    }catch(error){if(streamIsCurrent(stream))audioFailure();}
    finally{stream.refilling=false;if(streamIsCurrent(stream)&&stream.finalScheduled&&!stream.entries.length)finishContinuous(stream);}
  }
  async function beginContinuous(){
    discardContinuous();clearTimer();state.token++;
    const replay=state.current&&state.currentHeard===false?{trial:state.current,target:state.target,replay:true,started:false,heard:false}:null;
    const stream={token:state.token,cancelled:false,entries:[],plannedHistory:[...state.history],refilling:false,finalScheduled:false,scheduled:0,underruns:0,nextAt:0,deadline:Infinity};
    continuous=stream;state.phase='buffering';setPhase('Preparing continuous speech…');buttons();
    try{
      const ready=await player.prepare();
      if(!streamIsCurrent(stream))return;
      if(!ready)throw new Error('Audio could not resume.');
      if(!replay&&state.score.shown>0&&state.settings.session!==null&&elapsed()>=state.settings.session){stream.finalScheduled=true;finishContinuous(stream);return;}
      const prepared=[];
      for(let index=0;index<CONTINUOUS_LOOKAHEAD;index++){
        prepared.push(await prepareStreamEntry(stream,index===0?replay:null));
        if(!streamIsCurrent(stream))return;
      }
      const audioNow=player.audioTime();stream.nextAt=audioNow+0.12;
      stream.deadline=state.settings.session===null?Infinity:audioNow+Math.max(0,state.settings.session-elapsed())/1000;
      for(const entry of prepared){if(!scheduleStreamEntry(stream,entry))break;}
      if(stream.nextAt>=stream.deadline)stream.finalScheduled=true;
    }catch(error){if(streamIsCurrent(stream))audioFailure();}
  }
  function next(){
    if(!state.running||state.paused||continuousMode())return;
    if(state.settings.session!==null&&elapsed()>=state.settings.session&&state.score.shown>0){complete();return;}
    clearTimer();state.token++;state.phase='generating';setPhase('Preparing next trial');
    try{displayEntry(generateEntry(state.history));present();}
    catch(error){stop('Training stopped: '+error.message);$('feedback').textContent='The trial could not be generated reliably. Restart to try again.';}
  }
  function complete(){stop(`Session complete · ${state.score.listened} trials heard`);}
  function pause(){
    if(!state.running)return;
    if(!state.paused){
      state.elapsed+=now()-state.activeStarted;
      if(state.phase==='listening')state.remaining=Math.max(0,state.deadline-now());
      state.paused=true;state.token++;discardContinuous();clearTimer();player.cancel();
      $('content').hidden=true;$('paused').hidden=false;setPhase('Paused');
    }else{
      state.paused=false;state.activeStarted=now();$('content').hidden=false;$('paused').hidden=true;$('feedback').textContent='';
      Promise.resolve(player.prepare()).catch(()=>{});
      if(continuousMode())beginContinuous();
      else if(state.phase==='speaking')present();
      else if(state.phase==='listening'){setPhase('Answer in your mind · next trial automatically');arm(state.remaining);}
      else next();
    }
    buttons();clock();
  }
  function start(){
    if(state.running||!$('interval').reportValidity()||!$('probability').reportValidity())return;
    player.cancel();clearTimer();env.clearInterval(state.clock);
    try{numberGenerator=($('number-task').checked||$('suffix-task').checked)?numberCore.createGenerator(env.crypto):null;}
    catch(error){setPhase(error.message);return;}
    discardContinuous();
    reviewEntries=[];$('review').hidden=true;$('review').open=false;$('review-list').replaceChildren();
    Object.assign(state,{running:true,paused:false,testing:false,phase:'speaking',token:state.token+1,settings:Object.freeze(readSettings()),elapsed:0,activeStarted:now(),history:[],target:null,current:null,currentHeard:true,score:emptyCount(),remaining:0});
    applyPremiseVolume(false);
    // Initiate AudioContext.resume inside the user's click gesture.
    Promise.resolve(player.prepare()).catch(()=>{});
    $('content').hidden=false;$('paused').hidden=true;$('settings').open=false;$('feedback').textContent='';
    saveSettings();summary();buttons();stats();clock();state.clock=env.setInterval(clock,100);
    if(continuousMode())beginContinuous();else next();
    $('game').scrollIntoView({block:'start',behavior:'smooth'});
  }
  async function test(){
    if(state.running||state.testing)return;
    player.cancel();applyPremiseVolume(false);const token=++state.token;state.testing=true;setPhase('Testing audio');buttons();
    const settings=readSettings();
    const trial=core.generateMaximalWarmupTrial(rng,null,{premiseCount:1,directionResolution:settings.resolution});
    $('triad').textContent=renderTrial(trial);
    if(settings.numberTask)trial.numberPrefixes=Object.freeze([3,8,1].slice(0,settings.premiseCount));
    if(settings.suffixTask)trial.numberSuffixes=Object.freeze([6,2,9].slice(0,settings.premiseCount));
    try{
      const ok=await player.playTrial(trial,settings);
      if(token===state.token&&!state.running){state.testing=false;setPhase(ok?'Audio ready':'Audio unavailable. Check device volume and audio permissions.');player.release();buttons();}
    }catch(error){if(token===state.token&&!state.running){state.testing=false;setPhase('Audio unavailable. Check device volume and audio permissions.');player.release();buttons();}}
  }
  $('start').onclick=start;$('pause').onclick=pause;$('stop').onclick=()=>stop();$('test').onclick=test;
  $('premise-volume').addEventListener('input',()=>applyPremiseVolume());
  $('premise-volume').addEventListener('change',()=>applyPremiseVolume());
  $('premise-mute').onclick=()=>{
    $('premise-volume').value=Number($('premise-volume').value)>0?'0':String(lastPremiseVolume);
    applyPremiseVolume();
  };
  controls.forEach(id=>$(id).addEventListener('change',()=>{
    if(state.running||state.testing)return;
    state.settings=null;state.elapsed=0;state.token++;player.cancel();player.release();
    state.score=emptyCount();state.current=null;state.target=null;state.history=[];state.currentHeard=true;
    $('feedback').textContent='';$('triad').textContent='Ready when you are.';$('triad').removeAttribute('aria-label');$('round').textContent='Ready';$('warmup').hidden=true;
    setPhase('Ready.');saveSettings();summary();buttons();stats();clock();
  }));
  doc.addEventListener('keydown',event=>{if(!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key==='Escape')stop();});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden&&state.running&&!state.paused)pause();else if(doc.hidden&&state.testing)stop('Audio test stopped.');});
  env.addEventListener('pagehide',()=>stop());
  env.__relationalTrainer={state,start,stop,pause,next,test,player,readSettings,continuousInfo:()=>continuous?{queued:continuous.entries.length,scheduled:continuous.scheduled,underruns:continuous.underruns,finalScheduled:continuous.finalScheduled}:null};
  restoreSettings();applyPremiseVolume(false);summary();stats();clock();buttons();
})(window);
