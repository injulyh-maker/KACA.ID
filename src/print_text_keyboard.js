/* KACA.ID customer print-text keyboard. Works with mouse/touch even when
   Windows kiosk focus prevents native keyboard input. Never stores text remotely. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.KacaPrintTextKeyboard=api;
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  function edit(field,key){
    if(!field||field.disabled||field.readOnly)return false;
    const start=Number.isInteger(field.selectionStart)?field.selectionStart:field.value.length;
    const end=Number.isInteger(field.selectionEnd)?field.selectionEnd:start;
    const before=String(field.value||'');
    if(key==='clear'){field.value='';try{field.setSelectionRange(0,0)}catch(_){}}
    else if(key==='backspace'){
      const left=start===end?Math.max(0,start-1):start;
      field.setRangeText('',left,end,'end');
    }else{
      const remain=Math.max(0,(field.maxLength>0?field.maxLength:100)-before.length+(end-start));
      if(remain<=0)return false;
      field.setRangeText(String(key).slice(0,remain),start,end,'end');
    }
    field.dispatchEvent(new Event('input',{bubbles:true}));
    return true;
  }
  function install(field,options={}){
    if(!field||!field.addEventListener)return ()=>{};
    const doc=field.ownerDocument||document;
    const keyboard=doc.createElement('section');
    keyboard.id='kacaPrintTextKeyboard';
    keyboard.className='kaca-print-text-keyboard';
    keyboard.hidden=true;
    keyboard.setAttribute('aria-label','Keyboard tulisan pada frame');
    const title=doc.createElement('div');title.className='kaca-print-keyboard-header';
    title.textContent='KETIK TULISAN PADA FRAME';
    const close=doc.createElement('button');close.type='button';close.textContent='Selesai';close.dataset.key='done';
    title.appendChild(close);keyboard.appendChild(title);
    const rows=['QWERTYUIOP','ASDFGHJKL','ZXCVBNM'];
    let uppercase=true;
    const keys=[];
    function addButton(label,key,wide=false){
      const b=doc.createElement('button');b.type='button';b.textContent=label;
      b.dataset.key=key;b.className=wide?'kaca-print-key-wide':'';
      keys.push(b);return b;
    }
    for(const letters of rows){
      const row=doc.createElement('div');row.className='kaca-print-keyboard-row';
      for(const letter of letters)row.appendChild(addButton(letter,letter));
      keyboard.appendChild(row);
    }
    const controls=doc.createElement('div');controls.className='kaca-print-keyboard-row';
    controls.appendChild(addButton('⇧','shift'));
    controls.appendChild(addButton('Spasi','space',true));
    controls.appendChild(addButton('⌫','backspace'));
    controls.appendChild(addButton('Hapus','clear'));
    keyboard.appendChild(controls);
    doc.body.appendChild(keyboard);
    function visible(){return field.isConnected&&!field.disabled&&!field.readOnly;}
    function show(){if(!visible())return;keyboard.hidden=false;}
    function hide(){keyboard.hidden=true;}
    function onPointer(event){if(event.target.closest('button'))event.preventDefault();}
    function onClick(event){
      const button=event.target.closest('button[data-key]');
      if(!button)return;
      const key=button.dataset.key;
      if(key==='done'){hide();return;}
      if(key==='shift'){uppercase=!uppercase;keys.forEach(b=>{if(/^[a-z]$/i.test(b.dataset.key))b.textContent=uppercase?b.dataset.key:b.dataset.key.toLowerCase();});return;}
      const typed=key==='space'?' ':key==='backspace'?'backspace':key==='clear'?'clear':(uppercase?key:key.toLowerCase());
      edit(field,typed);
    }
    function physical(event){
      if(keyboard.hidden||!visible()||event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey)return;
      if(doc.activeElement===field)return; // Native input handles typing.
      const t=event.target;
      if(t&&t!==doc.body&&t!==doc.documentElement&&t!==keyboard&&!keyboard.contains(t))return;
      if(event.key==='Backspace'){event.preventDefault();edit(field,'backspace');}
      else if(event.key.length===1){event.preventDefault();edit(field,event.key);}
    }
    function onOutside(event){if(!keyboard.hidden&&event.target!==field&&!keyboard.contains(event.target))hide();}
    field.addEventListener('pointerdown',show);
    field.addEventListener('focus',show);
    keyboard.addEventListener('pointerdown',onPointer);
    keyboard.addEventListener('click',onClick);
    doc.addEventListener('keydown',physical,true);
    doc.addEventListener('pointerdown',onOutside);
    return ()=>{doc.removeEventListener('keydown',physical,true);doc.removeEventListener('pointerdown',onOutside);keyboard.remove();};
  }
  return Object.freeze({edit,install});
});
