/* Paker Assistant Speech 0.1.1 — offline only, no automatic downloads or remote fallback. */
(function(root){
  'use strict';
  const tags=Object.freeze({en:'en-US',pl:'pl-PL',de:'de-DE',fr:'fr-FR',es:'es-ES',it:'it-IT',pt:'pt-PT',nl:'nl-NL',cs:'cs-CZ',sk:'sk-SK',uk:'uk-UA',ru:'ru-RU',tr:'tr-TR',zh:'zh-CN'});
  function create({locale,onState,onTranscript,env=root}){
    const lang=Object.hasOwn(tags,locale)?tags[locale]:null;
    const native=env.PakerAndroid;
    const nativeSpeech=!!native&&['assistantListen','assistantSpeak','assistantStop'].every(k=>typeof native[k]==='function');
    const Recognition=env.SpeechRecognition||env.webkitSpeechRecognition;
    const synth=env.speechSynthesis;
    let active=null, timer=null, sequence=0;
    const session=env.crypto?.randomUUID?.()||('local-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const state=s=>onState(s);
    function clearTimer(){if(timer!==null){env.clearTimeout(timer);timer=null;}}
    function finish(token,status,transcript){
      if(active!==token)return;
      active=null;clearTimer();
      if(token.rec)try{token.rec.abort();}catch{};
      if(token.utterance&&status!=='idle')try{synth.cancel();}catch{};
      if(token.native&&status!=='idle')try{native.assistantStop(token.id);}catch{};
      if(transcript!==undefined && (typeof transcript!=='string'||!transcript.trim()||transcript.length>1024)){state('error');return;}
      if(typeof transcript==='string')onTranscript(transcript);
      if(active===null)state(status);
    }
    function stop(){const a=active;active=null;clearTimer();if(a){if(a.rec)try{a.rec.abort();}catch{};if(a.utterance)try{synth.cancel();}catch{};if(a.native)try{native.assistantStop(a.id);}catch{};}state('idle');}
    function begin(kind){stop();const a={id:session+'-'+(++sequence),kind};active=a;timer=env.setTimeout(()=>finish(a,'error'),30000);return a;}
    function nativeEvent(id,event,value){const a=active;if(!a||!a.native||a.id!==id)return;
      if(event==='listening'&&a.kind==='listen')state('listening');
      else if(event==='speaking'&&a.kind==='speak')state('speaking');
      else if(event==='transcript'&&a.kind==='listen')finish(a,'idle',value);
      else if(event==='done')finish(a,'idle');
      else if(['unavailable','permission','error'].includes(event))finish(a,event);
    }
    // Native callbacks are data only. They never execute commands or grant confirmation.
    if(nativeSpeech)env.PakerAssistantSpeechEvent=nativeEvent;
    async function listen(){
      const a=begin('listen');state('checking');
      if(active!==a)return;
      if(!lang){finish(a,'unavailable');return;}
      if(nativeSpeech){a.native=true;try{native.assistantListen(a.id,lang);}catch{finish(a,'error');}return;}
      if(native||!Recognition||typeof Recognition.available!=='function'){finish(a,'unavailable');return;}
      try{
        const rec=new Recognition();a.rec=rec;
        if(!('processLocally' in rec)){finish(a,'unavailable');return;}
        rec.processLocally=true;if(rec.processLocally!==true){finish(a,'unavailable');return;}
        const status=await Recognition.available({langs:[lang],processLocally:true});
        if(active!==a)return;
        if(rec.processLocally!==true||status!=='available'){finish(a,'unavailable');return;}
        rec.lang=lang;rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
        rec.onstart=()=>{if(active===a)state('listening');};
        rec.onresult=e=>{if(active!==a)return;for(let i=e.resultIndex||0;i<e.results.length;i++){const r=e.results[i];if(r.isFinal&&typeof r[0]?.transcript==='string'){finish(a,'idle',r[0].transcript);return;}}};
        rec.onerror=e=>finish(a,['not-allowed','service-not-allowed'].includes(e.error)?'permission':e.error==='language-not-supported'?'unavailable':'error');
        rec.onend=()=>finish(a,'idle');
        rec.start();
      }catch{finish(a,'error');}
    }
    function speak(text){if(typeof text!=='string'||!text.trim()||text.length>1024)return;
      const a=begin('speak');state('checking');
      if(active!==a)return;
      if(!lang){finish(a,'unavailable');return;}
      if(nativeSpeech){a.native=true;try{native.assistantSpeak(a.id,lang,text);}catch{finish(a,'error');}return;}
      if(native||!synth||typeof env.SpeechSynthesisUtterance!=='function'){finish(a,'unavailable');return;}
      try{
        const local=synth.getVoices().filter(v=>v.localService===true&&typeof v.lang==='string');
        const voice=local.find(v=>v.lang.toLowerCase()===lang.toLowerCase())||local.find(v=>v.lang.split('-')[0].toLowerCase()===lang.split('-')[0].toLowerCase());
        if(!voice){finish(a,'unavailable');return;}
        const u=new env.SpeechSynthesisUtterance(text);a.utterance=u;u.voice=voice;u.lang=voice.lang;
        u.onstart=()=>{if(active===a)state('speaking');};u.onend=()=>finish(a,'idle');u.onerror=()=>finish(a,'error');synth.speak(u);
      }catch{finish(a,'error');}
    }
    return Object.freeze({listen,speak,stop});
  }
  root.PakerAssistantSpeech=Object.freeze({create,tags});
})(typeof window==='undefined'?globalThis:window);
