/* Cleaner speech UI controller: local TTS only, no microphone or command dispatch. */
(function(root){
  'use strict';
  function create({speechFactory,locale,translate,visible,onState}) {
    let enabled=false,disposed=false;
    const speech=speechFactory({locale,onState:s=>{if(!disposed)onState(s);},onTranscript:()=>{}});
    const guidance='Przed czyszczeniem sprawdź zaznaczone kategorie i wykonaj kopię ważnych danych.';
    const messages=Object.freeze({
      'low-space':'Paker Connect: wykryto mało wolnego miejsca na dysku Windows. Obserwacja może pomóc System Repair, ale nic nie wysłano.',
      'no-low-space-signal':'Paker Connect: nie wykryto sygnału małej ilości miejsca. To nie jest pełna diagnoza.',
      'unavailable':'Paker Connect: nie można zweryfikować wolnego miejsca na dysku Windows.',
      'failed':'Nie udało się przeprowadzić analizy.'
    });
    function speak(key){if(!disposed&&visible())speech.speak(translate(key));}
    return Object.freeze({
      setEnabled(value){if(disposed)return;enabled=value===true;if(!enabled)speech.stop();},
      readGuidance(){speak(guidance);},
      readResult(status){if(enabled&&Object.hasOwn(messages,status))speak(messages[status]);},
      stop(){if(!disposed)speech.stop();},
      dispose(){if(disposed)return;disposed=true;enabled=false;speech.stop();}
    });
  }
  root.PakerCleanerVoice=Object.freeze({create});
})(typeof window==='undefined'?globalThis:window);
