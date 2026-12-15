// APEX standalone GEX research viewer. No network, persistence, HTML injection,
// portfolio state or calculations. Only independently pinned operator exports.
// Backend reference: 30360aab8ea7826e83fefbbe5660079c0de26238 (apex-backend PR #407).
(function(){
  'use strict';
  const MAX=1024*1024,MAX_NODES=20000,MAX_DEPTH=16;
  const envelopeStart='<!doctype html><html lang="en"><head>';
  const mainStart='</style></head><body><main>';
  const envelopeEnd='</main></body></html>';
  const warning='SHADOW / UNATTESTED — OFFLINE. Not live. No operational authorization. Report integrity is not independent source attestation.';
  const tags=Object.freeze({
    '<h1>':['h1'], '<h2>':['h2'], '<h3>':['h3'], '<h4>':['h4'],
    '<p>':['p'], '<p class="warning">':['p','class','warning'], '<p role="status">':['p','role','status'],
    '<section>':['section'], '<dl>':['dl'], '<dt>':['dt'], '<dd>':['dd'],
    '<div class="scroll">':['div','class','scroll'], '<table>':['table'], '<thead>':['thead'],
    '<tbody>':['tbody'], '<tr>':['tr'], '<th scope="col">':['th','scope','col'], '<td>':['td']
  });
  const children=Object.freeze({
    root:['h1','p','section','div'],section:['h2','h3','h4','p','dl','div'],
    div:['table'],table:['thead','tbody'],thead:['tr'],tbody:['tr'],tr:['th','td'],dl:['dt','dd']
  });
  const leaf=new Set(['h1','h2','h3','h4','p','dt','dd','th','td']);
  const entities=Object.freeze({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"});
  function fail(code){throw new Error(code);}
  function decode(text){
    if(/&(?!amp;|lt;|gt;|quot;|#39;)/.test(text))fail('INVALID_TEXT_ENTITY');
    return text.replace(/&(?:amp|lt|gt|quot|#39);/g,x=>entities[x]);
  }
  // Do not invoke an HTML parser, even on an inert document. The head/style
  // are discarded, and the body is rebuilt from exact known tags and text.
  function parseExport(text,doc){
    if(typeof text!=='string'||text.length>MAX||!text.startsWith(envelopeStart)||!text.endsWith(envelopeEnd))fail('INVALID_EXPORT_ENVELOPE');
    const start=text.indexOf(mainStart);
    if(start<0||start!==text.lastIndexOf(mainStart))fail('INVALID_EXPORT_ENVELOPE');
    const body=text.slice(start+mainStart.length,-envelopeEnd.length);
    const fragment=doc.createDocumentFragment(),stack=[{tag:'root',node:fragment,text:''}];
    const top=()=>stack[stack.length-1];
    let offset=0,nodes=0,heading=null,hasWarning=false,rootElements=0;
    while(offset<body.length){
      if(++nodes>MAX_NODES)fail('EXPORT_NODE_LIMIT');
      if(body[offset]!=='<'){
        let end=body.indexOf('<',offset);if(end<0)end=body.length;
        if(!leaf.has(top().tag))fail('INVALID_EXPORT_TEXT_POSITION');
        const text=decode(body.slice(offset,end));top().text+=text;
        top().node.appendChild(doc.createTextNode(text));offset=end;continue;
      }
      const end=body.indexOf('>',offset);if(end<0)fail('INVALID_EXPORT_TAG');
      const token=body.slice(offset,end+1);offset=end+1;
      if(token.startsWith('</')){
        const t=top();if(stack.length===1||token!=='</'+t.tag+'>')fail('INVALID_EXPORT_NESTING');
        if(t.tag==='h1'){
          if(stack.length!==2||heading!==null||!/^APEX GEX — Research dashboard R[123]$/.test(t.text))fail('INVALID_EXPORT_HEADING');
          heading=t.text;
        }
        if(t.tag==='p'&&stack.length===2&&t.warning){
          if(t.text!==warning||hasWarning)fail('INVALID_EXPORT_WARNING');hasWarning=true;
        }
        stack.pop();continue;
      }
      if(!Object.hasOwn(tags,token))fail('UNSUPPORTED_EXPORT_TAG');
      const [tag,attr,value]=tags[token];
      if(!(children[top().tag]||[]).includes(tag)||stack.length>=MAX_DEPTH)fail('INVALID_EXPORT_NESTING');
      if(stack.length===1){
        rootElements++;
        if(rootElements===1&&tag!=='h1'||rootElements===2&&token!=='<p class="warning">'||rootElements>2&&!hasWarning)fail('INVALID_EXPORT_HEADER');
      }
      const node=doc.createElement(tag);if(attr)node.setAttribute(attr,value);
      top().node.appendChild(node);stack.push({tag,node,text:'',warning:token==='<p class="warning">'});
    }
    if(stack.length!==1||!heading||!hasWarning||rootElements<3)fail('INCOMPLETE_EXPORT');
    return fragment;
  }
  async function verifyExport(file,pin,doc,cryptoApi){
    if(typeof pin!=='string'||!/^[a-f0-9]{64}$/i.test(pin))fail('INDEPENDENT_EXPORT_SHA256_REQUIRED');
    if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX)fail('INVALID_EXPORT_SIZE');
    if(!cryptoApi?.subtle)fail('SECURE_CONTEXT_REQUIRED');
    const bytes=await file.arrayBuffer();
    if(bytes.byteLength!==file.size||bytes.byteLength>MAX)fail('INVALID_EXPORT_SIZE');
    const digest=Array.from(new Uint8Array(await cryptoApi.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==pin.toLowerCase())fail('EXPORT_DIGEST_MISMATCH');
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    return {fragment:parseExport(text,doc),digest};
  }
  function mount(doc,cryptoApi){
    const file=doc.getElementById('gex-file'),pin=doc.getElementById('gex-pin'),output=doc.getElementById('gex-output'),status=doc.getElementById('gex-status');
    const open=doc.getElementById('gex-open'),clear=doc.getElementById('gex-clear');
    let generation=0;
    function reset(message){generation++;output.replaceChildren();status.textContent=message;}
    file.addEventListener('change',()=>reset('Report selection changed. Verify again.'));
    pin.addEventListener('input',()=>reset('Digest changed. Verify again.'));
    clear.addEventListener('click',()=>{file.value='';pin.value='';reset('No report loaded.');});
    open.addEventListener('click',async()=>{
      reset('Verifying local export…');const epoch=generation;
      try{
        const result=await verifyExport(file.files[0],pin.value,doc,cryptoApi);
        if(epoch!==generation)return;
        output.replaceChildren(result.fragment);
        status.textContent='Export bytes match supplied SHA-256: '+result.digest+'. This is not independent evidence attestation.';
      }catch(e){
        if(epoch!==generation)return;
        output.replaceChildren();status.textContent='Report not displayed: '+(typeof e?.message==='string'&&/^[A-Z_]{1,80}$/.test(e.message)?e.message:'INVALID_OR_FAILED_EXPORT');
      }
    });
  }
  // Testable CommonJS export; no browser global or automatic action elsewhere.
  if(typeof module==='object'&&module.exports)module.exports={parseExport,verifyExport,mount,MAX};
  else mount(document,globalThis.crypto);
})();
