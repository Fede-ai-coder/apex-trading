// Runs only against the exact backend source checkout; no provider/network.
'use strict';
const assert=require('node:assert/strict'),{createHash,webcrypto}=require('node:crypto'),{pathToFileURL}=require('node:url'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {verifyExport}=require('../../js/ui/gex-research-panel.js');
const pin='30360aab8ea7826e83fefbbe5660079c0de26238';
class N{constructor(tag,text=''){this.tag=tag;this.text=text;this.children=[];}appendChild(x){this.children.push(x);}setAttribute(){}get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}}
const doc={createElement:t=>new N(t),createTextNode:t=>new N('#text',t),createDocumentFragment:()=>new N('#fragment')};
(async()=>{
  const root=process.env.APEX_BACKEND_PATH;assert.ok(root,'exact backend checkout required');
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),pin);
  const load=x=>import(pathToFileURL(path.join(root,'lib',x)).href);
  const {renderGexShadowDashboard:render,renderGexShadowHistoryDashboard:history}=await load('gex-shadow-dashboard-research.js');
  const p=await load('gex-shadow-runtime-protocol.js'),request='a'.repeat(64);
  const rows=['0DTE','W1','M1','M2','STRATEGY','ALL'].map(h=>({horizon:h,selectedScope:h==='ALL'?{version:'GEX_SCOPED_PORTFOLIO_RESEARCH_R1',aggregationMode:'ALL',targetExpiry:null}:null,status:h==='ALL'?'AUDITED_RESEARCH_ROW':'UNAVAILABLE',reason:h==='ALL'?null:'HORIZON_NOT_SELECTED',structuralMetricsBindingDigestSha256:request,geometryBindingDigestSha256:request,selectedContractCount:h==='ALL'?4:null,rootRequested:false,expectedMove:null,vendor:null,repriced:h==='ALL'?{greekBasis:'APEX_REPRICED_GREEK_DIAGNOSTIC',callGex:10,putGex:-3,netGex:7,absGex:13,gammaBalance:7/13,referenceLevel:null,referenceKind:'SAMPLED_CANONICAL_MODEL_ROOT',sourceStatus:'AUDITED_REPRICED_RESEARCH_ONLY'}:null}));
  const base={requestSha256:request,gateStatus:'BLOCKED',gateReason:'OPERATIONAL_ATTESTATIONS_REQUIRED',gateBindingDigestSha256:request,researchEvidenceBindingDigestSha256:request,sourceDigestSha256:request,horizonConfigDigestSha256:request,rootConfigsDigestSha256:request,snapshotBindingDigestSha256:request};
  const output={symbol:'<img>',snapshotInstantNs:'1794924000000000000',spot:100,sourceVersion:'SYNTHETIC',rows,availableAuditedHorizonCount:1};
  const versions=[
    [p.shadowRuntimeReport,p.shadowOutputDigest,p.isGexShadowRuntimeReportValid,structuredClone(output),'R1'],
    [p.shadowPresentationReport,p.shadowPresentationOutputDigest,p.isGexShadowPresentationReportValid,structuredClone(output),'R2'],
    [p.shadowStrategyReport,p.shadowStrategyOutputDigest,p.isGexShadowStrategyReportValid,structuredClone(output),'R3']
  ];
  for(const [make,digest,valid,o,v] of versions){
    if(v!=='R1')for(const r of o.rows)r.diagnostics={repricedNumericalSign:r.horizon==='ALL'?'POSITIVE':null,repricedOIReferenceDate:null,vendorSelectedContractCount:null,vendorNodes:null,vendorClusters:null};
    if(v==='R3')o.strategy={horizon:'M1',shortPut:95,shortCall:null,status:'UNAVAILABLE',reason:'AUDITED_SHADOW_ROW_REQUIRED',dss:null,ugb:null};
    const report=make('PARTIAL_RESEARCH_SHADOW_MATRIX_UNATTESTED',null,{...base,shadowOutput:o,shadowOutputBindingDigestSha256:digest(base,o)});
    assert.equal(valid(report,request),true);
    for(const html of [render(report,request),history(report,request,null,null,null)]){
      const b=Buffer.from(html),file={size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
      const r=await verifyExport(file,createHash('sha256').update(b).digest('hex'),doc,webcrypto);
      assert.ok(r.fragment.textContent.includes('Research dashboard '+v));assert.ok(r.fragment.textContent.includes('GEX Summary — <img>'));
      assert.ok(r.fragment.textContent.includes('DSS/UGB operational use: DENY'));
    }
  }
  console.log('Exact backend R1/R2/R3 renderer handoff verified.');
})().catch(e=>{console.error(e);process.exitCode=1;});
