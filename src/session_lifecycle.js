/* KACA.ID stability state machine. Pure, dependency-free; usable in browser and Node tests. */
(function(root, factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.KacaSessionLifecycle=api;
})(typeof window!=='undefined'?window:undefined,function(){
  'use strict';
  const allowed={
    IDLE:['PREPARING'], PREPARING:['CAPTURING','ERROR','IDLE'],
    CAPTURING:['PROCESSING','ERROR'], PROCESSING:['RESULT','ERROR'],
    RESULT:['IDLE'], ERROR:['IDLE','PREPARING']
  };
  function createLifecycle(onTransition){
    let state='IDLE',version=0,sessionId=null,reason='';
    function snapshot(){return Object.freeze({state,version,sessionId,reason});}
    function transition(next,meta={}){
      if(!Object.prototype.hasOwnProperty.call(allowed,next))throw Error('Unknown state: '+next);
      if(state===next)return snapshot();
      if(!allowed[state].includes(next))throw Error('Invalid session transition '+state+' -> '+next);
      const previous=state;state=next;version++;reason=String(meta.reason||'').slice(0,250);
      if(next==='IDLE')sessionId=null;
      if(meta.sessionId!=null)sessionId=String(meta.sessionId);
      const result=snapshot();
      if(onTransition)onTransition(result,previous);
      return result;
    }
    function fail(message){if(state!=='ERROR')transition('ERROR',{reason:message});return snapshot();}
    function isCurrent(token){return token===version;}
    function token(){return version;}
    return Object.freeze({snapshot,transition,fail,token,isCurrent});
  }
  return Object.freeze({createLifecycle,allowed});
});
