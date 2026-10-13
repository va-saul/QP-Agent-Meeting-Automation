// Regression harness for Code.gs.js (the Node-runnable copy of Code.gs).
// Run: node tests/regression.cjs
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const c = vm.createContext({ console, Utilities: { sleep: function () {} } });
vm.runInContext(fs.readFileSync('Code.gs.js', 'utf8'), c);
const realGetCfg_ = c.getCfg_;                 // v2.16: migration tests need the real one
const realGhlGet_ = c.ghlGet_;                 // v2.22: retry tests need the real one (later tests replace c.ghlGet_)
const R200 = (obj) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(obj) });
const R404 = () => ({ getResponseCode: () => 404, getContentText: () => '{}' });
const R500 = () => ({ getResponseCode: () => 500, getContentText: () => '{}' });

// ---------------------------------------------------------------- fillTable_
vm.runInContext(`getCfg_ = function () { return {AGENTS: [{name:'A'}, {name:'B'}], POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4}}; };`, c);
const values = [
 ['Agent','Total Outbound + Inbound','Points Earned','Points Possible','% Achieved','Lead/Ins Quotes','Policies Bound','Premium Written'],
 ['A','0','50','100','50%','0','1','21,897'],
 ['B','0','25','100','25%','0','2','33,504'],
 ['Total','0','999','100','999%','8/17','2','40,173']
];
const cells = values.map(row=>row.map(v=>({getText:()=>v,setText:n=>{v=n;}})));
const table={getNumRows:()=>cells.length,getCell:(r,i)=>cells[r][i],getRow:r=>({getNumCells:()=>cells[r].length,getCell:i=>cells[r][i]})};
const data={}; for(const n of ['A','B']) data[n]={outbound:null,firstLoad:null,socialMedia:null,cols:{}};
c.fillTable_({getBody:()=>({getTables:()=>[table]})},data,new Date(),{lines:[],problems:[]});
assert.equal(cells[3][5].getText(),'0/0');
assert.equal(cells[3][6].getText(),'3');
assert.equal(cells[3][7].getText(),'55,401');
assert.equal(cells[3][3].getText(),'200');
assert.equal(cells[3][4].getText(),'37.50%');

// ------------------------------------------------------- window + quote files
assert.equal(c.ghlOppInMonth_({wonAt:'2026-10-01'},'2026-09-01','2026-09-30'),false);
assert.equal(c.ghlOppInMonth_({wonAt:'2026-09-20'},'2026-09-01','2026-09-30'),true);
const o={attachments:[{url:'https://example.test/quote.pdf?token=1',name:'quote.pdf'}]};
c.ghlGet_=()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({contact:{attachments:[{url:'https://example.test/quote.pdf?token=2',name:'quote.pdf'},{url:'https://example.test/second.pdf',name:'second.pdf'}]}})});
assert.equal(c.ghlQuoteDocumentsForOpportunity_({...o,contactId:'c'},[],{API_TOKEN:'test'},'loc',{},{}).documents,2);
// v2.15: a failed contact lookup is NON-fatal — counted, never thrown.
c.ghlGet_=()=>({getResponseCode:()=>403,getContentText:()=>JSON.stringify({})});
const cache403={};
const qr403=c.ghlQuoteDocumentsForOpportunity_({contactId:'c'},[],{API_TOKEN:'test'},'loc',cache403,{});
assert.equal(qr403.documents,0);
assert.equal(cache403.__stats.fails,1);
assert.equal(cache403.__stats.left,299);
assert.equal(cache403.__stats.failCodes.x403,1);    // HTTP status recorded
assert.equal(cache403.__stats.convFails,1);         // v2.15.2: conversation 403 recorded too
assert.equal(cache403.__stats.convFailCodes.x403,1);
assert.equal(cache403.__stats.convLeft,199);        // separate conversation budget
assert.equal(cache403.__stats.mediaFails,1);        // v2.20: Docs & Files 403 recorded too
assert.equal(cache403.__stats.mediaFailCodes.x403,1);
assert.equal(cache403.__stats.mediaLeft,99);        // separate media-storage budget
assert.equal(c.ghlQuoteDocumentsForOpportunity_({name:'Progressive'},['Progressive'],{},'',{},{}).carrierQuotes,0);

// ------------------------------------- contact fetch: v3 fallback + no retry on 404
let ccalls=[];
c.ghlGet_=function(m,path,version,params){
  ccalls.push({path:path,v:version});
  if(path==='/contacts/c1'){
    if(version==='2021-07-28')return {getResponseCode:()=>403,getContentText:()=>JSON.stringify({message:'no scope'})};
    return R200({contact:{id:'c1',name:'Ann',state:'TX'}});
  }
  if(path==='/contacts/c2')return R404();
  return R200({});
};
const fc1=c.ghlFetchContact_({API_TOKEN:'t'},'c1');
assert.equal(fc1.code,200);
assert.equal(fc1.contact.name,'Ann');              // recovered via the v3 retry
const fc2=c.ghlFetchContact_({API_TOKEN:'t'},'c2');
assert.equal(fc2.code,404);
assert.equal(fc2.contact,null);
assert.equal(ccalls.filter(x=>x.path==='/contacts/c2').length,1);  // 404 = final, no retry

// ------------------- v2.15.2: comma-separated multi-file custom fields
assert.equal(c.ghlQuoteFileKeys_({customFields:[
  {key:'quote_upload',field_value:'https://a.test/q1.pdf, https://a.test/q2.pdf'}]}).count,2);
assert.equal(c.ghlQuoteFileKeys_({customFields:[
  {key:'notes',field_value:'Progressive quote pending'}]}).count,0);

// ------------------- v2.15.2: conversation attachments count as quotes
let convCalls=[];
c.GHL_RUN_CACHE=null;
c.ghlGet_=function(m,path,version,params){
  convCalls.push({path:path,v:version,params:params||{}});
  if(path==='/conversations/search'){
    return R200({conversations:[{id:'cv1'},{id:'cv2'}],total:2});   // documented shape
  }
  if(path==='/conversations/cv1/messages'){
    // v3 nested shape; the CALL recording must NOT count as a file
    return R200({messages:{nextPage:false,lastMessageId:'m9',messages:[
      {id:'m10',messageType:'EMAIL',attachments:['https://x.test/quote-a.pdf','https://x.test/quote-b.pdf?tok=1']},
      {id:'m9',messageType:'CALL',attachments:['https://x.test/recording.mp3']}
    ]}});
  }
  if(path==='/conversations/cv2/messages'){
    return R200({messages:[{id:'m1',messageType:'SMS',attachments:['https://x.test/quote-c.pdf']}]}); // flat shape
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/medias/files')return R200({files:[]});   // empty Docs & Files panel
  return R200({});
};
const convCache={};
const qc1=c.ghlQuoteDocumentsForOpportunity_({contactId:'k1'},[],{API_TOKEN:'t'},'loc',convCache,{});
assert.equal(qc1.documents,3);            // 2 emailed + 1 texted; recording excluded
assert.equal(convCache.__stats.convThreads,2);
const convCallsAfter=convCalls.length;
const qc2=c.ghlQuoteDocumentsForOpportunity_({contactId:'k1'},[],{API_TOKEN:'t'},'loc',convCache,{});
assert.equal(qc2.documents,3);
assert.equal(convCalls.length,convCallsAfter);          // cached per contact per run
assert.ok(convCalls.filter(x=>x.path==='/conversations/search')
  .every(x=>x.v==='2021-04-15'&&x.params.contactId==='k1'&&x.params.locationId==='loc'));
// a matched Documents & Contracts record still wins BEFORE conversations
const convCallsBefore=convCalls.filter(x=>x.path.indexOf('/conversations/')===0).length;
const qc3=c.ghlQuoteDocumentsForOpportunity_({contactId:'k9'},[],{API_TOKEN:'t'},'loc',convCache,
  {byId:{k9:[{_id:'doc1'}]},byEmail:{},byName:{}});
assert.equal(qc3.documents,1);
assert.equal(convCalls.filter(x=>x.path.indexOf('/conversations/')===0).length,convCallsBefore); // conversations never called

// ------------------- v2.21: Docs & Files quotes from the location-wide media index
// The per-contact media query is REJECTED for location-scoped tokens
// ("grants access to location X but you're requesting location <contact id>",
//  the 092726 run), so the panel is served from ONE location-wide library
// read; every file carries its own altType/altId and is attributed
// client-side. v3 first, 2023-02-21 as the fallback.
c.GHL_RUN_CACHE=null;
let mediaCalls=[];
c.ghlGet_=function(m,path,version,params){
  mediaCalls.push({path:path,v:version,params:params||{}});
  if(path==='/medias/files'){
    if(version==='v3')return {getResponseCode:()=>400,getContentText:()=>JSON.stringify({message:'unsupported version'})};
    return R200({files:[
      {name:'Progressive Quote.pdf',url:'https://f.test/p1.pdf',altType:'contact',altId:'kA'},
      {name:'geico.pdf',url:'https://f.test/g1.pdf',altType:'contact',altId:'kA'},
      {name:'COI.pdf',url:'https://f.test/c1.pdf',altType:'contact',altId:'kA'},
      {name:'Cover Whale - quote.pdf',url:'https://f.test/w1.pdf',altType:'contact',altId:'kA'},
      {name:'COI.pdf',url:'https://f.test/c2.pdf',altType:'contact',altId:'kB'},
      {name:'drivers license.jpg',url:'https://f.test/d2.jpg',altType:'contact',altId:'kB'},
      {name:'Canal quote.pdf',url:'https://f.test/n1.pdf',altType:'contact',altId:'kC'},
      {name:'location logo.png',url:'https://f.test/logo.png',altType:'location',altId:'L1'}
    ]});
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  return R200({});
};
const mediaCache={};
// kA: v3 answers 400, 2023-02-21 answers — 3 of kA's 4 panel files are
// carrier/quote named (COI is not)
const mA=c.ghlQuoteDocumentsForOpportunity_({contactId:'kA'},[],{API_TOKEN:'t'},'L1',mediaCache,{});
assert.equal(mA.documents,3);
assert.ok(mediaCalls.some(x=>x.path==='/medias/files'&&x.v==='v3'&&
  x.params.altType==='location'&&x.params.altId==='L1'&&x.params.type==='file'),
  'the library read is location-wide, with the documented params');
assert.ok(mediaCalls.some(x=>x.path==='/medias/files'&&x.v==='2023-02-21'),
  'the legacy media version is the fallback');
assert.equal(mediaCache.__stats.mediaIndexed,8);        // whole library, once
assert.equal(mediaCache.__stats.mediaContactFiles,7);   // 7 files attached to contacts
// ONE library read serves every contact: kB, kC and a repeat kA add NO calls
const afterIndex=mediaCalls.filter(x=>x.path==='/medias/files').length;
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'kB'},[],{API_TOKEN:'t'},'L1',mediaCache,{}).documents,0);   // COI + license are not quotes
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'kC'},[],{API_TOKEN:'t'},'L1',mediaCache,{}).documents,1);   // Canal quote.pdf
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'kA'},[],{API_TOKEN:'t'},'L1',mediaCache,{}).documents,3);
assert.equal(mediaCalls.filter(x=>x.path==='/medias/files').length,afterIndex);
assert.equal(mediaCache.__stats.mediaContacts,3);
// precedence: files on the opportunity mean the index is never even built
assert.equal(c.ghlQuoteDocumentsForOpportunity_(
  {contactId:'kD',attachments:[{url:'https://example.test/q.pdf',name:'q.pdf'}]},
  [],{API_TOKEN:'t'},'L1',mediaCache,{}).documents,1);
assert.equal(mediaCalls.filter(x=>x.path==='/medias/files').length,afterIndex);

// pagination: a full page triggers page 2 and both pages' files count
c.GHL_RUN_CACHE=null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/medias/files'){
    const off=Number(params.offset||0);
    const list=[];
    if(off===0){for(let i=0;i<100;i++)list.push({name:'Progressive '+i+'.pdf',url:'https://f.test/f'+i+'.pdf',altType:'contact',altId:'pg1'});}
    else if(off===100){for(let i=100;i<150;i++)list.push({name:'Geico '+i+'.pdf',url:'https://f.test/f'+i+'.pdf',altType:'contact',altId:'pg1'});}
    return R200({files:list});
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  return R200({});
};
const pgCache={};
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'pg1'},[],{API_TOKEN:'t'},'L1',pgCache,{}).documents,150);
assert.equal(pgCache.__stats.mediaPages,2);
assert.equal(pgCache.__stats.mediaIndexed,150);

// offset ignored (fetchAll returns the same page every time): no duplicates
c.GHL_RUN_CACHE=null;
let dupCalls=0;
c.ghlGet_=function(m,path,version,params){
  if(path==='/medias/files'){
    dupCalls++;
    const list=[];
    for(let i=0;i<100;i++)list.push({name:'Quote '+i+'.pdf',url:'https://f.test/d'+i+'.pdf',altType:'contact',altId:'dp1'});
    return R200({files:list});
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  return R200({});
};
const dupCache={};
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'dp1'},[],{API_TOKEN:'t'},'L1',dupCache,{}).documents,100);
assert.equal(dupCache.__stats.mediaIndexed,100);        // page 2 added nothing new -> stop
assert.equal(dupCalls,2);

// 401 on the library read: non-fatal, status kept for the email — and the
// failed index is CACHED, so it is read once however many leads need it
c.GHL_RUN_CACHE=null;
let authCalls=0;
c.ghlGet_=function(m,path,version,params){
  if(path==='/medias/files'){
    authCalls++;
    return {getResponseCode:()=>401,getContentText:()=>JSON.stringify({message:'The token is not authorized for this scope.'})};
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  return R200({});
};
const authCache={};
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'z1'},[],{API_TOKEN:'t'},'L1',authCache,{}).documents,0);
assert.equal(authCache.__stats.mediaFails,1);
assert.equal(authCache.__stats.mediaFailCodes.x401,1);
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'z2'},[],{API_TOKEN:'t'},'L1',authCache,{}).documents,0);
assert.equal(authCache.__stats.mediaFails,2);           // each lead's miss is visible
assert.equal(authCalls,2);                             // but the library itself was read ONCE (v3 + fallback)

// 200 with an unrecognized body: a recorded failure + shape note, never a
// silent zero
c.GHL_RUN_CACHE=null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/medias/files')return R200({unexpected:true});
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  return R200({});
};
const shapeCache={};
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'s1'},[],{API_TOKEN:'t'},'L1',shapeCache,{}).documents,0);
assert.equal(shapeCache.__stats.mediaFails,1);
assert.ok(shapeCache.__stats.mediaShapeNote);

// flag off / budget already spent -> skipped, never an extra API call
const flagOff={};
assert.equal(c.ghlContactDocsFiles_({API_TOKEN:'t',QUOTE_DOCS_FILES:false},'L1','kA',flagOff).skipped,false);
const blocked={};
c.ghlQuoteStats_(blocked,{}).mediaLeft=0;              // budget spent earlier this run
assert.equal(c.ghlContactDocsFiles_({API_TOKEN:'t'},'L1','kA',blocked).skipped,true);
assert.equal(blocked.__stats.mediaSkips,1);
// carrier-name matcher: multi-word carriers, any spacing/case
assert.ok(c.ghlCarrierRegex_({}).test('Cover   Whale - quote.pdf'));
assert.ok(c.ghlCarrierRegex_({}).test('geico.pdf'));
assert.ok(c.ghlCarrierRegex_({QUOTE_CARRIERS:['Canal']}).test('CANAL indemnity.pdf'));
assert.ok(!c.ghlCarrierRegex_({}).test('COI.pdf'));
assert.ok(!c.ghlCarrierRegex_({}).test('drivers license.jpg'));

// ------------------------------------------------------------ deal state (v2.15: read from the contact record)
assert.equal(c.ghlDealState_({}, {state:'TX'}),'TX');
assert.equal(c.ghlDealState_({}, {addresses:[{state:'KY'}]}),'KY');
assert.equal(c.ghlDealState_({}, {customFields:[{name:'Mailing State', value:'Tennessee'}]}),'TN');
assert.equal(c.ghlDealState_({}, {}),'');

// ---------------------------------------------- team list: NO limit on /users/ (v2.15 fix)
c.GHL_RUN_CACHE = null;
const usersCalls=[];
c.ghlGet_=function(m,path,version,params){
  usersCalls.push({path:path,params:params||{}});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'},{id:'u_carol',name:'Carol Fields'}]});
  if(path==='/users/u404')return R404();
  if(path==='/users/u500')return R500();
  return R200({});
};
const usersRes=c.ghlGetUsers_({API_TOKEN:'t'},['u1','u404','u500',''],'locUsers');
assert.equal(usersRes.users.u1,'Daisy May');
assert.equal(usersRes.knownMissing.u404,true);       // 404 => user really gone => deals skippable
assert.equal(usersRes.unresolved.u500,true);        // 5xx => attribution genuinely incomplete
assert.equal(usersRes.err,'');
assert.ok(usersCalls.filter(x=>x.path==='/users/').every(x=>x.params.limit===undefined),
  'the /users/ endpoint must never receive "limit" (it 422s)');

// ------------------------------------- opportunities: deep pagination (v2.15 fix)
let pageCalls=0;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/search'){
    pageCalls++;
    const page=Number(params.page||1), start=(page-1)*100;
    if(start>=1250)return R200({opportunities:[]});
    const list=[];
    for(let i=start;i<Math.min(start+100,1250);i++)list.push({id:'X'+i,status:'open'});
    return R200({opportunities:list,meta:{total:1250}});
  }
  return R200({});
};
const deep=c.ghlFetchOpportunitiesAll_({API_TOKEN:'t'},'locDeep',{id:'P1'},{stageId:'S1',maxPages:50});
assert.equal(deep.complete,true);
assert.equal(deep.opps.length,1250);                 // > the old 10-page / 1000-record cap
assert.equal(pageCalls,13);
const deepCalls=usersCalls; // (unused; keeps lint quiet)
assert.ok(deep.opps.filter((v,i,a)=>a.indexOf(v)===i).length===1250);

// ----------------------- opportunities: stage filter ignored -> whole-pipeline fallback
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/search'){
    if(params.pipelineStageId)return R200({opportunities:[{id:'A1',pipelineStageId:'OTHER',status:'open'}]});
    return R200({opportunities:[{id:'A1',pipelineStageId:'OTHER',status:'open'},{id:'A2',pipelineStageId:'S1',status:'open'}]});
  }
  return R200({});
};
const fb=c.ghlFetchOpportunitiesAll_({API_TOKEN:'t'},'locFB',{id:'P1'},{stageId:'S1',maxPages:5});
assert.equal(fb.complete,true);
assert.equal(fb.opps.length,2);
assert.ok(/whole pipeline/.test(fb.notice));

// ---------------------- quote-Documents index: limit <= 21 (v2.15 fix) + run cache
c.GHL_RUN_CACHE = null;
const docCalls=[];
c.ghlGet_=function(m,path,version,params){
  if(path==='/proposals/document'){
    docCalls.push(params);
    if(params.locationId==='locDI2'){
      return R200({documents:[
        {_id:'N1',type:'document',name:'Acord 125'},
        {_id:'N2',type:'document',name:'COI - Smith Trucking'},
        {_id:'N3',type:'document',name:'W9'}
      ],total:3});
    }
    if(params.locationId==='locDI3')return R200({documents:[],total:0});
    const skip=Number(params.skip||0);
    if(skip===0){
      const docs=[];
      for(let i=0;i<20;i++)docs.push({_id:'D'+i,type:'proposal',name:'Quote '+i,recipients:[{id:'cA',email:'a@x.test',contactName:'Ann'}]});
      return R200({documents:docs,total:25});
    }
    if(skip===20){
      const docs=[];
      for(let i=20;i<25;i++)docs.push({_id:'D'+i,type:'proposal',name:'Quote '+i,recipients:[{id:'cB'}]});
      return R200({documents:docs,total:25});
    }
    return R200({documents:[],total:25});
  }
  return R200({});
};
const idx=c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDI',null);
assert.equal(idx.total,25);
assert.equal(idx.scanned,25);                      // v2.15.1: pre-filter count kept
assert.equal(docCalls.length,2);
assert.ok(docCalls.every(p=>Number(p.limit)<=21),'documents endpoint accepts limit <= 21 only');
assert.equal(docCalls[0].limit,20);
assert.equal(docCalls[0].skip,0);
assert.equal(docCalls[1].skip,20);
const docCallsBefore=docCalls.length;
assert.equal(c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDI',null).total,25);
assert.equal(docCalls.length,docCallsBefore);        // cached for the run
// v2.15.1: documents that are NOT quote-named are reported with samples
const diSum={lines:[],problems:[]};
const idx2=c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDI2',diSum);
assert.equal(idx2.total,0);
assert.equal(idx2.scanned,3);
assert.ok(diSum.lines.some(l=>/none looked like quotes/.test(l)&&/Acord 125/.test(l)),
  'non-quote document names are surfaced for recognition');
// ...and an empty Documents tab says so
const diSum2={lines:[],problems:[]};
c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDI3',diSum2);
assert.ok(diSum2.lines.some(l=>/no Documents & Contracts records at all/.test(l)));

// ------------------------------------------------- fetchMomentumApi_ integration
// 1250 Follow-Up records (deep pagination), owners: agent / non-agent /
// deleted-user (404) / unassigned, quote files on every 5th record, a
// 50-contact lookup budget, and won deals for Policies/Premium.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Mark Brown'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'intloc',
    PIPELINE_MAP: {
      'Term Sheets':     {pipeline:'Factoring Prospect',     stage:'Follow up',   status:'',   window:'all'},
      'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up',   status:'',   window:'all'},
      'Policies Bound':  {pipeline:'Insurance Quote Needed', stage:'Closed sale', status:'won', window:'month'},
      'Premium Written': {pipeline:'Insurance Quote Needed', stage:'Closed sale', status:'won', window:'month'}
    },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 30
  } }; };`, c);
c.GHL_RUN_CACHE = null;
const apiCalls=[];
c.ghlGet_=function(m,path,version,params){
  apiCalls.push({path:path,params:params||{}});
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P_INS',name:'Insurance Quote Needed',stages:[{id:'S_FU',name:'Follow up'},{id:'S_CS',name:'Closed sale'}]},
    {id:'P_FAC',name:'Factoring Prospect',stages:[{id:'S_TFU',name:'Follow up'},{id:'S_TCS',name:'Closed sale'}]}
  ]});
  if(path==='/users/')return R200({users:[
    {id:'u_daisy',name:'Daisy May'},{id:'u_mark',name:'Mark Brown'},{id:'u_carol',name:'Carol Fields'}]});
  if(path.indexOf('/users/')===0)return R404();       // per-owner fallback: u_gone is gone
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/medias/files')return R200({files:[]});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  if(path==='/opportunities/search'){
    const st=params.pipelineStageId, pi=params.pipelineId, page=Number(params.page||1);
    if(pi==='P_INS'&&st==='S_FU'){
      const start=(page-1)*100;
      if(start>=1250)return R200({opportunities:[]});
      const list=[];
      for(let i=start;i<Math.min(start+100,1250);i++){
        const opp={id:'FU'+i,pipelineStageId:'S_FU',status:'open',contactId:'c'+i,name:'Lead '+i};
        if(i===0)opp.assignedTo='';
        else if(i===1)opp.assignedTo='u_carol';
        else if(i===2)opp.assignedTo='u_gone';
        else opp.assignedTo='u_daisy';
        if(i%5===0)opp.attachments=[{url:'https://example.test/quote-'+i+'.pdf'}];
        list.push(opp);
      }
      return R200({opportunities:list,meta:{total:1250}});
    }
    if(pi==='P_INS'&&st==='S_CS')return R200({opportunities:[
      {id:'CS1',pipelineStageId:'S_CS',status:'won',assignedTo:'u_mark', wonAt:'2026-09-20T00:00:00Z',monetaryValue:1000,contactId:'cc1'},
      {id:'CS2',pipelineStageId:'S_CS',status:'won',assignedTo:'u_daisy',wonAt:'2026-09-22T00:00:00Z',monetaryValue:2500,contactId:'cc2'},
      {id:'CS3',pipelineStageId:'S_CS',status:'won',assignedTo:'u_mark', wonAt:'2026-08-15T00:00:00Z',monetaryValue:999, contactId:'cc3'}
    ],meta:{total:3}});
    if(pi==='P_FAC'&&st==='S_TFU'){
      const list=[];
      for(let i=0;i<7;i++)list.push({id:'TS'+i,pipelineStageId:'S_TFU',status:'open',assignedTo:'u_daisy',name:'TS '+i});
      return R200({opportunities:list,meta:{total:7}});
    }
    if(pi==='P_FAC'&&!st)return R200({opportunities:[
      {id:'FW1',pipelineStageId:'S_TCS',status:'won',assignedTo:'u_daisy',wonAt:'2026-09-10T00:00:00Z'}
    ],meta:{total:1}});
    return R200({opportunities:[]});
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client'}});
  return R200({});
};
const intData={'Daisy May':{cols:{}},'Mark Brown':{cols:{}}};
const intSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,intData,intSum);
assert.equal(intData['Daisy May'].cols['Lead/Ins Quotes'],'1247/249');  // v2.18: every attributed lead counts; 249 have quote files
assert.equal(intData['Daisy May'].cols['Term Sheets'],'7');
assert.equal(intData['Daisy May'].cols['Policies Bound'],'1');
assert.equal(intData['Daisy May'].cols['Premium Written'],'2,500');
assert.equal(intData['Mark Brown'].cols['Lead/Ins Quotes'],'0/0');     // valid column => 0 published
assert.equal(intData['Mark Brown'].cols['Policies Bound'],'1');
assert.equal(intData['Mark Brown'].cols['Premium Written'],'1,000');
assert.ok(!intSum.problems.some(p=>/incomplete; existing cells preserved/.test(p)),
  'no column may be frozen when ownership is resolved');
assert.ok(intSum.lines.some(l=>/Carol Fields 1/.test(l)&&/unassigned deal/.test(l)),
  'non-agent owners are excluded and reported, not blocking');
assert.ok(intSum.problems.some(p=>/lookup budget/.test(p)),'budget exhaustion is reported');
assert.ok(apiCalls.filter(x=>x.path==='/users/').every(x=>x.params.limit===undefined));
assert.equal(apiCalls.filter(x=>x.path==='/opportunities/search'&&x.params.pipelineStageId==='S_FU').length,13);
assert.equal(apiCalls.filter(x=>x.path.indexOf('/contacts/')===0).length,50); // budget respected
assert.ok(intSum.lines.some(l=>/quote documents/.test(l)));

// ------------------------------- per-pass contact-failure deltas (v2.15.1)
// Main pass fails its contact reads; the bonus pass (same run cache) must
// report ITS OWN failures only — not re-report the main pass' totals.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'deltaloc',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'all'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
let deltaOpps=[
  {id:'L1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k1',name:'Lead 1'},
  {id:'L2',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k2',name:'Lead 2'}
];
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/medias/files')return R200({files:[]});
  if(path==='/opportunities/search')return R200({opportunities:deltaOpps,meta:{total:deltaOpps.length}});
  if(path.indexOf('/contacts/')===0)return {getResponseCode:()=>403,getContentText:()=>JSON.stringify({message:'insufficient scopes'})};
  if(path==='/conversations/search'&&params.contactId==='k3')
    return {getResponseCode:()=>401,getContentText:()=>JSON.stringify({message:'The token is not authorized for this scope.'})};
  return R200({});
};
const d1={'Daisy May':{cols:{}}};
const s1={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,d1,s1);
assert.equal(d1['Daisy May'].cols['Lead/Ins Quotes'],'2/0');   // v2.18: leads count even without findable quotes
assert.ok(s1.problems.some(p=>/2 contact lookup\(s\) failed \(HTTP 403 x2\)/.test(p)&&/Contacts \/ View/.test(p)),
  'main pass reports its failures WITH the status code and the fix');
const d2={'Daisy May':{cols:{}}};
const s2={lines:[],problems:[]};
deltaOpps.push({id:'L3',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k3',name:'Lead 3'});
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,d2,s2);       // "bonus" pass, same cache + 1 new lead
// v2.15.3: the bonus pass reports ONLY its own new failure, with per-pass
// code counts — never the cumulative tally (the 092626 run showed "x5").
assert.ok(s2.problems.some(p=>/1 contact lookup\(s\) failed \(HTTP 403 x1\)/.test(p)),
  'the second pass reports its ONE new failure as x1');
assert.ok(s2.problems.some(p=>/1 conversation lookup\(s\) failed \(HTTP 401 x1\)/.test(p)&&
  /Conversations \/ View AND Conversation Messages \/ View/.test(p)),
  'the second pass reports the new conversation failure with the scope fix');
assert.ok(!s2.problems.some(p=>/HTTP 403 x2/.test(p))&&!s2.problems.some(p=>/HTTP 401 x3|HTTP 403 x3/.test(p)),
  'no cumulative code counts leak into the second pass');

// ----------------------------------- won-deal states + contact-failure reason (v2.15.1)
c.GHL_RUN_CACHE = null;
let cdwContacts=[];
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'},{id:'S2',name:'Closed sale'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/opportunities/search'){
    if(params.pipelineStageId==='S2')return R200({opportunities:[
      {id:'W1',pipelineStageId:'S2',status:'won',assignedTo:'u1',contactId:'wc1',wonAt:'2026-09-20T00:00:00Z',monetaryValue:1500,name:'Won TX'},
      {id:'W2',pipelineStageId:'S2',status:'won',assignedTo:'u1',contactId:'wc2',wonAt:'2026-09-21T00:00:00Z',monetaryValue:500,name:'Won no-state'}
    ],meta:{total:2}});
    return R200({opportunities:[],meta:{total:0}});
  }
  if(path.indexOf('/contacts/')===0){
    cdwContacts.push(path);
    if(path.indexOf('wc1')>-1)return R200({contact:{id:'wc1',state:'TX',name:'Tex'}});
    return {getResponseCode:()=>403,getContentText:()=>JSON.stringify({})};
  }
  return R200({});
};
const cdw=c.ghlClosedDealsInWindow_('Insurance Quote Needed','Closed sale','2026-08-25T04:00:00Z');
assert.equal(cdw.deals.length,2);
assert.equal(cdw.deals[0].state,'TX');            // state read from the contact record
assert.equal(cdw.deals[0].agent,'Daisy May');
assert.equal(cdw.deals[1].state,'');
assert.equal(cdw.contactFail,'HTTP 403 x1');      // the reason states are unreadable

// --------------------- v2.15.2 end-to-end: quotes only in conversation threads
// The exact live scenario: 4 Follow-Up leads, contacts readable, NO files in
// any file-upload field, Documents & Contracts empty — but quote PDFs were
// emailed/texted to the leads through the CRM.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'convloc',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'all'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/medias/files')return R200({files:[]});
  if(path==='/opportunities/search')return R200({opportunities:[
    {id:'L1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k1',name:'Lead 1'},
    {id:'L2',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k2',name:'Lead 2'}
  ],meta:{total:2}});
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')
    return R200({conversations:[{id:'cv-'+params.contactId}],total:1});
  if(path.indexOf('/conversations/')===0&&path.indexOf('/messages')>-1)
    return R200({messages:{nextPage:false,messages:[
      {id:'m2',messageType:'EMAIL',attachments:['https://x.test/quote-1.pdf','https://x.test/quote-2.pdf']},
      {id:'m1',messageType:'SMS',attachments:[]}
    ]}});
  return R200({});
};
const eData={'Daisy May':{cols:{}}};
const eSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,eData,eSum);
assert.equal(eData['Daisy May'].cols['Lead/Ins Quotes'],'2/4');   // 2 leads, 2 emailed quotes each
assert.ok(eSum.lines.some(l=>/2 lead\(s\) \/ 4 attached quote document\(s\)/.test(l)&&
  /2 conversation thread\(s\) scanned/.test(l)),
  'the quote-documents line reports the conversation scan');
assert.ok(!eSum.problems.some(p=>/conversation lookup\(s\) failed/.test(p)));

// ------------------- v2.20 e2e: quotes ONLY in the Docs & Files panel
// The exact live scenario the user reported: quote PDFs uploaded to the
// contact's Docs & Files panel, no custom-field files, Documents & Contracts
// empty, nothing emailed/texted through the CRM.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'medloc',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'active'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/conversations/search')return R200({conversations:[],total:0});
  if(path==='/opportunities/search')return R200({opportunities:[
    {id:'M1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'mk1',name:'Media Lead 1',createdAt:'2026-09-05'},
    {id:'M2',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'mk2',name:'Media Lead 2',createdAt:'2026-09-06'}
  ],meta:{total:2}});
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/medias/files'){
    // v2.21: ONE location-wide library; files carry their contact association
    return R200({files:[
      {name:'Progressive Quote.pdf',url:'https://f.test/p1.pdf',altType:'contact',altId:'mk1'},
      {name:'Cover Whale quote.pdf',url:'https://f.test/w1.pdf',altType:'contact',altId:'mk1'},
      {name:'COI.pdf',url:'https://f.test/c.pdf',altType:'contact',altId:'mk2'}
    ]});
  }
  return R200({});
};
const mData={'Daisy May':{cols:{}}};
const mSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,mData,mSum);
assert.equal(mData['Daisy May'].cols['Lead/Ins Quotes'],'2/2');   // mk1: 2 panel quotes; mk2: lead, no quote
assert.ok(mSum.lines.some(l=>/1 lead\(s\) \/ 2 attached quote document\(s\)/.test(l)&&
  /2 Docs & Files folder\(s\) scanned/.test(l)),
  'the quote-documents line reports the Docs & Files scan');
assert.ok(mSum.lines.some(l=>/3 file\(s\) read from/.test(l)&&
  /3 attached to contacts/.test(l)),
  'the media index line reports the library read');
assert.ok(mSum.lines.some(l=>/1 Follow-Up lead\(s\) counted as LEADS with no findable quote document/.test(l)),
  'a panel with only non-quote files is a lead without a quote, visibly');
assert.ok(!mSum.problems.some(p=>/Docs & Files lookup\(s\) failed/.test(p)));

// ------------------- v2.16: stage columns count the WHOLE stage (mapping fix)
// The user's CRM Follow-up reports include leads created in earlier months;
// a stored 'month' window dropped 5 of 9 factoring and 4 of 8 insurance
// leads. getCfg_ must migrate Term Sheets and Lead/Ins Quotes to 'all'
// while Policies/Premium stay 'month'.
c.PropertiesService = {
  getScriptProperties: function () {
    return {
      getProperty: function () {
        return JSON.stringify({ MOMENTUM: { PIPELINE_MAP: {
          'Term Sheets':     { pipeline: 'Factoring Prospect',     stage: 'Follow up',   status: '',   window: 'month' },
          'Lead/Ins Quotes': { pipeline: 'Insurance Quote Needed', stage: 'Follow up',   status: '',   window: 'month' },
          'Policies Bound':  { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: 'won', window: 'month' },
          'Premium Written': { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: 'won', window: 'month' }
        } } });
      }
    };
  }
};
const mig = realGetCfg_();
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Term Sheets'].window,'active');   // v2.19: worked-this-month
assert.equal(JSON.stringify(mig.MOMENTUM.PIPELINE_MAP['Term Sheets'].stages),JSON.stringify(['Follow up'])); // v2.24: Follow up only (Dead dropped)
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Term Sheets'].graceDays,1);         // v2.24: CRM report opens the day before the 1st
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Lead/Ins Quotes'].window,'active'); // v2.18: worked-this-month
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Policies Bound'].window,'month');   // won-this-month stays
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Premium Written'].window,'month');
// v2.17: closed sale is a STAGE — status 'won' migrates to '!lost'
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Policies Bound'].status,'!lost');
assert.equal(mig.MOMENTUM.PIPELINE_MAP['Premium Written'].status,'!lost');
// v2.22: the OLD Dashboard editor wrote status '' (any) over '!lost' on every Settings
// save, letting lost deals count — '' migrates back; other columns are never touched.
c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => JSON.stringify({ MOMENTUM: { PIPELINE_MAP: {
  'Policies Bound':  { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: '', window: 'month' },
  'Premium Written': { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: '', window: 'month' },
  'Lead/Ins Quotes': { pipeline: 'Insurance Quote Needed', stage: 'Follow up',   status: '', window: 'active' }
} } }) }) };
const mig2 = realGetCfg_();
assert.equal(mig2.MOMENTUM.PIPELINE_MAP['Policies Bound'].status,'!lost');
assert.equal(mig2.MOMENTUM.PIPELINE_MAP['Premium Written'].status,'!lost');
assert.equal(mig2.MOMENTUM.PIPELINE_MAP['Lead/Ins Quotes'].status,'');     // an 'any' column stays 'any'
delete c.PropertiesService;

// ------------------- v2.16: Documents endpoint version fallback + honest failures
c.GHL_RUN_CACHE = null;
const docVerCalls=[];
c.ghlGet_=function(m,path,version,params){
  if(path==='/proposals/document'){
    docVerCalls.push({v:version,skip:Number(params.skip||0)});
    if(version==='v3')return R200({ foo: 'unexpected shape' });   // 200, wrong shape
    return R200({ documents: [{_id:'Q1',type:'proposal',name:'Progressive Quote',
      recipients:[{id:'cx'}]}], total: 1 });
  }
  return R200({});
};
const sumDv={lines:[],problems:[]};
const idxDv=c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDV',sumDv);
assert.equal(idxDv.total,1);                    // recovered via the 2021-07-28 fallback
assert.equal(idxDv.scanned,1);
assert.ok(docVerCalls.some(x=>x.v==='2021-07-28'));
assert.ok(sumDv.lines.some(l=>/indexed 1 quote\/proposal document/.test(l)));
assert.ok(!sumDv.problems.length,'no problem is reported when a fallback version works');
// ...and when BOTH versions fail, it is a problem — never "no records at all"
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path){
  if(path==='/proposals/document')
    return {getResponseCode:()=>401,getContentText:()=>JSON.stringify({message:'The token is not authorized for this scope.'})};
  return R200({});
};
const sumDf={lines:[],problems:[]};
c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDF',sumDf);
assert.ok(sumDf.problems.some(p=>/could not be read/.test(p)&&/HTTP 401/.test(p)),
  'a failed Documents read is reported with its HTTP code');
assert.ok(!sumDf.lines.some(l=>/no Documents & Contracts records at all/.test(l)),
  'a failed read must NOT be reported as "no records at all"');

// ------------------- v2.17: Closed sale = STAGE (open deals count, lost excluded)
// The user's CRM has 4 closed insurance deals this month; 2 were still
// status 'open' at the Closed sale stage and were being dropped.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Mark Brown'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'csloc',
    PIPELINE_MAP: {
      'Policies Bound':  {pipeline:'Insurance Quote Needed', stage:'Closed sale', status:'!lost', window:'month'},
      'Premium Written': {pipeline:'Insurance Quote Needed', stage:'Closed sale', status:'!lost', window:'month'}
    },
    STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S2',name:'Closed sale'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'},{id:'u2',name:'Mark Brown'}]});
  if(path==='/opportunities/search'){
    if(params.pipelineStageId==='S2')return R200({opportunities:[
      {id:'W1',pipelineStageId:'S2',status:'won', assignedTo:'u1',contactId:'wc1',wonAt:'2026-09-20T00:00:00Z',monetaryValue:21897,name:'Won deal'},
      {id:'W2',pipelineStageId:'S2',status:'open',assignedTo:'u1',contactId:'wc2',createdAt:'2026-09-12T00:00:00Z',monetaryValue:21042,name:'Open-at-closed deal'},
      {id:'W3',pipelineStageId:'S2',status:'open',assignedTo:'u2',contactId:'wc3',createdAt:'2026-09-25T00:00:00Z',monetaryValue:0,   name:'Open zero-value deal'},
      {id:'W4',pipelineStageId:'S2',status:'lost',assignedTo:'u2',contactId:'wc4',createdAt:'2026-09-10T00:00:00Z',monetaryValue:9999,name:'Lost at closed deal'},
      {id:'W5',pipelineStageId:'S2',status:'won', assignedTo:'u1',contactId:'wc5',wonAt:'2026-08-15T00:00:00Z',monetaryValue:7777,name:'August deal'}
    ],meta:{total:5}});
    return R200({opportunities:[],meta:{total:0}});
  }
  return R200({});
};
const csData={'Daisy May':{cols:{}},'Mark Brown':{cols:{}}};
const csSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,csData,csSum);
assert.equal(csData['Daisy May'].cols['Policies Bound'],'2');        // won + open-at-closed
assert.equal(csData['Daisy May'].cols['Premium Written'],'42,939');  // 21,897 + 21,042
assert.equal(csData['Mark Brown'].cols['Policies Bound'],'1');       // open zero-value counts
assert.equal(csData['Mark Brown'].cols['Premium Written'],'Pending');// no premium on a bound deal
assert.ok(csSum.lines.some(l=>/Policies Bound: 3/.test(l)),'lost + August deals are excluded');

// ------------------- v2.17: bonus counts the stage too (factoring stays won-only)
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S2',name:'Closed sale'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/opportunities/search'){
    if(params.pipelineStageId==='S2')return R200({opportunities:[
      {id:'W1',pipelineStageId:'S2',status:'won', assignedTo:'u1',contactId:'bwc1',wonAt:'2026-09-20T00:00:00Z',monetaryValue:1,name:'Won'},
      {id:'W2',pipelineStageId:'S2',status:'open',assignedTo:'u1',contactId:'bwc2',createdAt:'2026-09-12T00:00:00Z',monetaryValue:2,name:'Open at closed'},
      {id:'W3',pipelineStageId:'S2',status:'lost',assignedTo:'u1',contactId:'bwc3',createdAt:'2026-09-10T00:00:00Z',monetaryValue:3,name:'Lost'}
    ],meta:{total:3}});
    return R200({opportunities:[],meta:{total:0}});
  }
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],state:'TX',name:'C'}});
  return R200({});
};
const wonOnly=c.ghlClosedDealsInWindow_('Insurance Quote Needed','Closed sale','2026-08-25T04:00:00Z');
assert.equal(wonOnly.deals.length,1);                     // default mode: won only
const stageBased=c.ghlClosedDealsInWindow_('Insurance Quote Needed','Closed sale','2026-08-25T04:00:00Z','!lost');
assert.equal(stageBased.deals.length,2);                  // v2.17 mode: open counts, lost excluded

// --------------- v2.18: Lead/Ins = leads worked this month / their quote docs
// The user's September report: Daisy 3 leads, Ella 1, Mark 1, Matthew 3 —
// including leads CREATED in earlier months but still worked (RAMADEET Aug 18,
// Myron Jul 30, Robert Aug 27) — while a stale lead (no activity since May)
// must NOT count. Leads count even when no quote document is findable.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Ella Shaw'}, {name:'Mark Brown'}, {name:'Matthew Rademaker'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'liloc',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'active'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'},{id:'u2',name:'Ella Shaw'},
    {id:'u3',name:'Mark Brown'},{id:'u4',name:'Matthew Rademaker'}]});
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/medias/files')return R200({files:[]});
  if(path==='/opportunities/search')return R200({opportunities:[
    {id:'L1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k_roy',name:'Royceeo',createdAt:'2026-09-02'},
    {id:'L2',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k_ram',name:'Ramadeep',createdAt:'2026-08-18',updatedAt:'2026-09-10'},
    {id:'L3',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'k_fra',name:'Frances',createdAt:'2026-09-11'},
    {id:'L4',pipelineStageId:'S1',status:'open',assignedTo:'u4',contactId:'k_hector',name:'Hector',createdAt:'2026-09-16'},
    {id:'L5',pipelineStageId:'S1',status:'open',assignedTo:'u4',contactId:'k_myron',name:'Myron',createdAt:'2026-07-30',updatedAt:'2026-09-03'},
    {id:'L6',pipelineStageId:'S1',status:'open',assignedTo:'u2',contactId:'k_rob',name:'Robert',createdAt:'2026-08-27',updatedAt:'2026-09-05'},
    {id:'L7',pipelineStageId:'S1',status:'open',assignedTo:'u3',contactId:'k_stacy',name:'Stacy',createdAt:'2026-09-09'},
    {id:'L8',pipelineStageId:'S1',status:'open',assignedTo:'u4',contactId:'k_supreme',name:'Supreme',createdAt:'2026-09-08'},
    {id:'L9',pipelineStageId:'S1',status:'open',assignedTo:'u3',contactId:'k_stale',name:'Stale old lead',createdAt:'2026-05-01',updatedAt:'2026-05-20'}
  ],meta:{total:9}});
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/conversations/search')
    return R200({conversations:[{id:'cv-'+params.contactId}],total:1});
  if(path.indexOf('/conversations/')===0&&path.indexOf('/messages')>-1){
    const key=path.split('/')[2].substring(3);   // 'cv-k_roy' -> 'k_roy'
    const atts={k_roy:['https://x.test/q1.pdf','https://x.test/q2.pdf','https://x.test/q3.pdf'],
                k_rob:['https://x.test/q1.pdf'],
                k_stacy:['https://x.test/s1.pdf','https://x.test/s2.pdf','https://x.test/s3.pdf','https://x.test/s4.pdf']}[key]||[];
    return R200({messages:{nextPage:false,messages:[{id:'m1',messageType:'EMAIL',attachments:atts}]}});
  }
  return R200({});
};
const liData={'Daisy May':{cols:{}},'Ella Shaw':{cols:{}},'Mark Brown':{cols:{}},'Matthew Rademaker':{cols:{}}};
const liSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,liData,liSum);
assert.equal(liData['Daisy May'].cols['Lead/Ins Quotes'],'3/3');            // Royceeo 3 quotes; Ramadeep/Frances 0
assert.equal(liData['Ella Shaw'].cols['Lead/Ins Quotes'],'1/1');            // created Aug 27, worked Sep 5
assert.equal(liData['Mark Brown'].cols['Lead/Ins Quotes'],'1/4');           // stale May lead EXCLUDED
assert.equal(liData['Matthew Rademaker'].cols['Lead/Ins Quotes'],'3/0');    // leads count with no findable quotes
assert.ok(liSum.lines.some(l=>/Lead\/Ins Quotes: 8 lead\(s\)\/8 quote\(s\)/.test(l)),
  'totals line reports 8 leads / 8 quotes');
assert.ok(liSum.lines.some(l=>/1 Follow-Up lead\(s\) not touched since 2026-09-01 were EXCLUDED/.test(l)),
  'stale leads are reported as excluded');
assert.ok(liSum.lines.some(l=>/5 Follow-Up lead\(s\) counted as LEADS with no findable quote document/.test(l)),
  'leads without findable quotes are still counted, visibly');

// ------------------- v2.19: Term Sheets = Follow up + Dead worked this month
// The user's September mapping: 1 Daisy, 4 Ella, 1 Mark, 3 Matthew, 1 Todd
// (= the CRM report's 10 rows, INCLUDING Twisted Express — created Sep 2025,
// worked and moved to Dead in Sep 2026). Stale and New-stage leads excluded.
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Ella Shaw'}, {name:'Mark Brown'}, {name:'Matthew Rademaker'}, {name:'Todd Parker'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'tsloc',
    PIPELINE_MAP: { 'Term Sheets': {pipeline:'Factoring Prospect', stages:['Follow up','Dead'], status:'', window:'active'} },
    STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'PF',name:'Factoring Prospect',stages:[
      {id:'S_NEW',name:'New'},{id:'S_FU',name:'Follow up '},{id:'S_DEAD',name:'Dead or Lost'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'},{id:'u2',name:'Ella Shaw'},
    {id:'u3',name:'Mark Brown'},{id:'u4',name:'Matthew Rademaker'},{id:'u5',name:'Todd Parker'}]});
  if(path==='/opportunities/search'){
    const byStage={
      S_FU:[
        {id:'F1',pipelineStageId:'S_FU',status:'open',assignedTo:'u4',contactId:'c1',name:'Michael Key',createdAt:'2026-09-23'},
        {id:'F2',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c2',name:'Archie Bradfield',createdAt:'2026-06-26',updatedAt:'2026-09-08'},
        {id:'F3',pipelineStageId:'S_FU',status:'open',assignedTo:'u4',contactId:'c3',name:'Castro Mora',createdAt:'2026-09-11'},
        {id:'F4',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c4',name:'sam',createdAt:'2026-09-14'},
        {id:'F5',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c5',name:'Mark Runyon',createdAt:'2026-09-14'},
        {id:'F6',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c6',name:'Robenson Dargenson',createdAt:'2026-09-09'},
        {id:'F7',pipelineStageId:'S_FU',status:'open',assignedTo:'u1',contactId:'c7',name:'Basil Abdullah',createdAt:'2026-09-11'},
        {id:'F8',pipelineStageId:'S_FU',status:'open',assignedTo:'u3',contactId:'c8',name:'Stacy Cox',createdAt:'2026-07-20',updatedAt:'2026-09-10'},
        {id:'F9',pipelineStageId:'S_FU',status:'open',assignedTo:'u5',contactId:'c9',name:'Darrell Gray',createdAt:'2026-09-12'},
        {id:'F10',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c10',name:'Stale Ella lead',createdAt:'2026-04-01',updatedAt:'2026-04-15'},
        {id:'F11',pipelineStageId:'S_FU',status:'open',assignedTo:'u3',contactId:'c11',name:'Stale Mark lead',createdAt:'2026-03-01',updatedAt:'2026-03-15'},
        {id:'F12',pipelineStageId:'S_FU',status:'open',assignedTo:'u4',contactId:'c12',name:'Stale Matthew lead',createdAt:'2026-05-01',updatedAt:'2026-05-15'}
      ],
      S_DEAD:[
        {id:'D1',pipelineStageId:'S_DEAD',status:'lost',assignedTo:'u4',contactId:'c13',name:'Twisted Express',createdAt:'2025-09-19',lastStageChangeAt:'2026-09-15'}
      ],
      S_NEW:[
        {id:'N1',pipelineStageId:'S_NEW',status:'open',assignedTo:'u1',contactId:'c14',name:'Brand new lead',createdAt:'2026-09-20'}
      ]
    };
    const list=byStage[params.pipelineStageId]||[];
    return R200({opportunities:list,meta:{total:list.length}});
  }
  return R200({});
};
const tsData={}; ['Daisy May','Ella Shaw','Mark Brown','Matthew Rademaker','Todd Parker']
  .forEach(function(n){ tsData[n]={cols:{}}; });
const tsSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,tsData,tsSum);
assert.equal(tsData['Daisy May'].cols['Term Sheets'],'1');
assert.equal(tsData['Ella Shaw'].cols['Term Sheets'],'4');            // incl. Archie (created Jun, worked Sep)
assert.equal(tsData['Mark Brown'].cols['Term Sheets'],'1');           // stale lead excluded
assert.equal(tsData['Matthew Rademaker'].cols['Term Sheets'],'3');    // incl. Twisted Express (Dead, worked Sep)
assert.equal(tsData['Todd Parker'].cols['Term Sheets'],'1');
assert.ok(tsSum.lines.some(l=>/Term Sheets: 10/.test(l)),'total is the report\u2019s 10 rows');
// v2.21: the CRM renamed the stage "Dead" -> "Dead or Lost" (and "Follow up "
// carries a trailing space); the stored mapping still says "Dead" and must
// resolve anyway — visibly.
assert.ok(tsSum.lines.some(l=>/stage "Dead" matched the CRM stage "Dead or Lost"/.test(l)),
  'the prefix match is reported');
assert.ok(tsSum.lines.some(l=>/3 lead\(s\) not touched since 2026-09-01 were EXCLUDED from Term Sheets/.test(l)),
  'stale leads are reported as excluded');
assert.ok(!tsSum.problems.some(p=>/was not found in pipeline/.test(p)),'both mapped stages resolved');

// ------------------- v2.21: forgiving stage-name resolution
const rStages=[{id:'S1',name:'Follow up '},{id:'S2',name:'Dead or Lost'},{id:'S3',name:'Closed sale'}];
assert.equal(c.ghlResolveStageName_(rStages,'Follow up').id,'S1');       // exact despite the trailing space
assert.equal(c.ghlResolveStageName_(rStages,'dead').id,'S2');            // unique prefix: Dead -> Dead or Lost
assert.ok(c.ghlResolveStageName_(rStages,'dead').fuzzy);
assert.equal(c.ghlResolveStageName_(rStages,'DEAD OR LOST').id,'S2');    // exact, case/punctuation-insensitive
assert.equal(c.ghlResolveStageName_(rStages,'New').id,'');               // nothing close
const rAmb=c.ghlResolveStageName_([{id:'A',name:'Follow up'},{id:'B',name:'Follow up 2'}],'Follow');
assert.equal(rAmb.id,'');                                                // several matches -> none
assert.ok(/Follow up, Follow up 2/.test(rAmb.ambiguous));                // ...and the candidates are named

// arrays built inside the vm context have another prototype: compare structurally via JSON
const same=(a,b,msg)=>assert.equal(JSON.stringify(a),JSON.stringify(b),msg);
// ===================================================== v2.22: FORMER AGENTS
// Mark Brown and Todd Parker left. Saved Settings REPLACE the default agent
// list wholesale, so a saved copy that still lists them must not bring them back.
const defNames=JSON.parse(vm.runInContext('JSON.stringify(DEFAULT_CONFIG.AGENTS.map(a=>a.name))',c));
same(defNames,['Daisy May','Ella Shaw','Matthew Rademaker','Mitch Kean','Mason Morris']);   // v2.23: Macy left
same(JSON.parse(vm.runInContext('JSON.stringify(DEFAULT_CONFIG.FORMER_AGENTS)',c)),['Mark Brown','Todd Parker','Macy Norman']);

c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => JSON.stringify({
  AGENTS: [{name:'Daisy May',ghlUserId:'d1'},{name:'Mark Brown',ghlUserId:'m1'},{name:'  todd   PARKER '},{name:'Mason Morris'}],
  BONUS: { REVIEWS: { google:{'Mark Brown':2,'Daisy May':1}, trustpilot:{'Todd Parker':1}, bbbfb:{} } }
}) }) };
const fa=realGetCfg_();   // REAL getCfg_ over a saved copy that still lists both
same(fa.AGENTS.map(a=>a.name),['Daisy May','Mason Morris']);        // stripped at load
same(fa.FORMER_AGENTS,['Mark Brown','Todd Parker','Macy Norman']);  // default list applies to old saved copies
same(Object.keys(fa.BONUS.REVIEWS.google),['Daisy May']);           // review counts cleaned too
same(Object.keys(fa.BONUS.REVIEWS.trustpilot),[]);
// v2.23: a saved copy made BEFORE Macy left (Former agents = Mark, Todd only)
// must not bring her back — the built-in list is unioned in; extra saved names stay.
c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => JSON.stringify({
  AGENTS: [{name:'Daisy May'},{name:'Macy Norman'},{name:'Mark Brown'}], FORMER_AGENTS: ['Mark Brown','Todd Parker','Jane Doe']
}) }) };
const faOld=realGetCfg_();
same(faOld.AGENTS.map(a=>a.name),['Daisy May']);
same(faOld.FORMER_AGENTS,['Mark Brown','Todd Parker','Jane Doe','Macy Norman']);
// with NO saved settings at all the seed is already clean
c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
same(realGetCfg_().AGENTS.map(a=>a.name),defNames);
delete c.PropertiesService;

// name matching: exact, spacing/case, "(TL)" suffix — never a longer, different name
const fset=c.formerAgentSet_({FORMER_AGENTS:['Mark Brown','Todd Parker']});
assert.equal(c.isFormerAgentName_(fset,'Mark Brown'),true);
assert.equal(c.isFormerAgentName_(fset,'  mark   BROWN '),true);
assert.equal(c.isFormerAgentName_(fset,'Todd Parker (TL)'),true);
assert.equal(c.isFormerAgentName_(fset,'Mark Brownlee'),false);
assert.equal(c.isFormerAgentName_(fset,'Mark Runyon'),false);
assert.equal(c.isFormerAgentName_(fset,'Total'),false);
assert.equal(c.isFormerAgentName_(fset,''),false);
same(c.normalizeNameList_('Mark Brown, todd  parker;MARK BROWN\n ,'),['Mark Brown','todd parker']);

// ---- the doc table: their rows are REMOVED and the Total row no longer counts them
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Mason Morris'}],
  FORMER_AGENTS: ['Mark Brown','Todd Parker'],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4} }; };`, c);
const fv=[
 ['Agent','Total Outbound + Inbound','Points Earned','Points Possible','% Achieved','Term Sheets','Lead/Ins Quotes','Policies Bound','Premium Written'],
 ['Daisy May','0','50','100','50%','1','2/4','1','10,000'],
 ['Mark Brown','0','25','100','25%','3','5/9','2','5,000'],
 ['Mason Morris','0','75','100','75%','0','1/1','0','0'],
 ['Todd Parker (TL)','0','10','100','10%','2','1/2','1','2,500'],
 ['Total','0','999','400','999%','99','99/99','99','99']
];
const fcells=fv.map(row=>row.map(v=>({getText:()=>v,setText:n=>{v=n;}})));
let removedCalls=[];
const ftable={getNumRows:()=>fcells.length,getCell:(r,i)=>fcells[r][i],
  getRow:r=>({getNumCells:()=>fcells[r].length,getCell:i=>fcells[r][i]}),
  removeRow:r=>{removedCalls.push(fcells[r][0].getText()); fcells.splice(r,1);}};
const fdata={}; for(const n of ['Daisy May','Mason Morris']) fdata[n]={outbound:null,firstLoad:null,socialMedia:null,cols:{}};
const fsum={lines:[],problems:[]};
c.fillTable_({getBody:()=>({getTables:()=>[ftable]})},fdata,new Date(),fsum);
same(fcells.map(r=>r[0].getText()),['Agent','Daisy May','Mason Morris','Total']);
same(removedCalls.sort(),['Mark Brown','Todd Parker (TL)']);          // bottom-up, never header/Total
assert.equal(fcells[3][5].getText(),'1');            // Term Sheets   1 + 0        (was 6 with the two rows)
assert.equal(fcells[3][6].getText(),'3/5');          // Lead/Ins      2/4 + 1/1    (was 8/16)
assert.equal(fcells[3][7].getText(),'1');            // Policies      1 + 0
assert.equal(fcells[3][8].getText(),'10,000');       // Premium       10,000 + 0
assert.equal(fcells[3][2].getText(),'125');          // points earned 50 + 75
assert.equal(fcells[3][3].getText(),'200');          // points possible 100 + 100
assert.ok(fsum.lines.some(l=>/removed the row\(s\) of former agent\(s\): Mark Brown, Todd Parker \(TL\)/.test(l)));
assert.ok(!fsum.problems.some(p=>/NOT in Settings|NO ROW/.test(p)),'no leftover warnings about the removed agents');
// a second run on the already-clean doc removes nothing and says nothing
removedCalls=[];
const fsum2={lines:[],problems:[]};
c.fillTable_({getBody:()=>({getTables:()=>[ftable]})},fdata,new Date(),fsum2);
assert.equal(removedCalls.length,0);
assert.ok(!fsum2.lines.some(l=>/former agent/.test(l)));
// an agent who is BOTH current and listed as former keeps their row (current always wins)
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}], FORMER_AGENTS: ['Daisy May'],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4} }; };`, c);
const gv=[['Agent','Total Outbound + Inbound','Lead/Ins Quotes'],['Daisy May','0','1/1'],['Total','0','1/1']];
const gcells=gv.map(row=>row.map(v=>({getText:()=>v,setText:n=>{v=n;}})));
const gtable={getNumRows:()=>gcells.length,getCell:(r,i)=>gcells[r][i],
  getRow:r=>({getNumCells:()=>gcells[r].length,getCell:i=>gcells[r][i]}),
  removeRow:r=>{throw new Error('must not remove a current agent');}};
c.fillTable_({getBody:()=>({getTables:()=>[gtable]})},{'Daisy May':{outbound:null,firstLoad:null,socialMedia:null,cols:{}}},new Date(),{lines:[],problems:[]});
assert.equal(gcells.length,3);

// ---- saving Settings: a name in both lists means "they left"
const savedProps={};
c.PropertiesService = { getScriptProperties: () => ({
  getProperty: k=>savedProps[k]||null, setProperty:(k,v)=>{savedProps[k]=v;} }) };
c.CacheService = { getScriptCache: () => ({ get:()=>null, put:()=>{}, remove:()=>{} }) };
const svRes=c.apiSaveSettings({ AGENTS:[{name:'Daisy May'},{name:'Mark Brown'}], FORMER_AGENTS:'Mark Brown, Todd Parker' });
const svCfg=JSON.parse(savedProps[vm.runInContext('CONFIG_KEY',c)]);
same(svCfg.AGENTS.map(a=>a.name),['Daisy May']);
same(svCfg.FORMER_AGENTS,['Mark Brown','Todd Parker','Macy Norman']);
assert.ok(JSON.stringify(svRes).indexOf('Mark Brown is listed under Former agents')>-1);
delete c.PropertiesService; delete c.CacheService;

// ---- CRM: deals owned by a former agent are skipped + labelled (not anyone's number)
//      and an UNREADABLE owner (deleted login of someone who left) no longer
//      freezes the column when every report agent is otherwise accounted for.
function crmFixture(teamUsers, ownerOf, extra){
  vm.runInContext(`getCfg_ = function () { return {
    AGENTS: [{name:'Daisy May'}, {name:'Mason Morris'}${extra&&extra.ghl?", {name:'Ella Shaw', ghlUserId:'u_ella'}":''}],
    FORMER_AGENTS: ['Mark Brown','Todd Parker'],
    POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
    MOMENTUM: { MODE:'api', API_TOKEN:'t', LOCATION_ID:'formerloc',
      PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'active'} },
      MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10 } }; };`, c);
  c.GHL_RUN_CACHE = null;
  c.ghlGet_=function(m,path,version,params){
    if(path==='/opportunities/pipelines')return R200({pipelines:[
      {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
    if(path==='/users/')return R200({users:teamUsers});
    if(path.indexOf('/users/')===0)return (extra&&extra.userCode===403)
      ?{getResponseCode:()=>403,getContentText:()=>'{}'}:R404();
    if(path==='/proposals/document')return R200({documents:[],total:0});
    if(path==='/medias/files')return R200({files:[]});
    if(path==='/conversations/search')return R200({conversations:[],total:0});
    if(path==='/opportunities/search')return R200({opportunities:Object.keys(ownerOf).map((id,i)=>
      ({id:id,pipelineStageId:'S1',status:'open',assignedTo:ownerOf[id],contactId:'k'+i,name:'Lead '+id,updatedAt:'2026-09-20T00:00:00Z'})),
      meta:{total:Object.keys(ownerOf).length}});
    if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
    return R200({});
  };
}
// 1) Mark's login still exists in the CRM: his deals are skipped and labelled.
crmFixture([{id:'u_d',name:'Daisy May'},{id:'u_m',name:'Mark Brown'},{id:'u_mason',name:'Mason Morris'}],
  {A:'u_d',B:'u_d',C:'u_m',D:'u_m',E:'u_mason'});
const fdat1={'Daisy May':{cols:{}},'Mason Morris':{cols:{}}};
const fsum1={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,fdat1,fsum1);
assert.equal(fdat1['Daisy May'].cols['Lead/Ins Quotes'],'2/0');
assert.equal(fdat1['Mason Morris'].cols['Lead/Ins Quotes'],'1/0');
assert.ok(fsum1.lines.some(l=>/Momentum attribution: Mark Brown \(former agent\) 2;/.test(l)),'former agent deals are listed, labelled');
assert.ok(!fsum1.problems.some(p=>/incomplete; existing cells preserved/.test(p)));
// 2) Mark's login was DELETED and the CRM will not even say so (HTTP 403 on /users/{id}):
//    every doc agent is found by name in the team list, so the unreadable owner cannot be one of them.
crmFixture([{id:'u_d',name:'Daisy May'},{id:'u_mason',name:'Mason Morris'}],
  {A:'u_d',B:'u_d',C:'u_gone',D:'u_gone',E:'u_mason'},{userCode:403});
const fdat2={'Daisy May':{cols:{}},'Mason Morris':{cols:{}}};
const fsum2b={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,fdat2,fsum2b);
assert.equal(fdat2['Daisy May'].cols['Lead/Ins Quotes'],'2/0');           // published, NOT frozen at the old doc's numbers
assert.equal(fdat2['Mason Morris'].cols['Lead/Ins Quotes'],'1/0');
assert.ok(!fsum2b.problems.some(p=>/incomplete; existing cells preserved/.test(p)));
assert.ok(fsum2b.lines.some(l=>/\(unreadable owner u_gone\) 2/.test(l)),'the unreadable owner is listed with its deal count');
// 3) ...but when a report agent is NOT accounted for (not in the team list, no user id in
//    Settings) an unreadable owner might be that agent, so the column stays preserved.
crmFixture([{id:'u_d',name:'Daisy May'}],
  {A:'u_d',B:'u_d',C:'u_gone'},{userCode:403});
const fdat3={'Daisy May':{cols:{}},'Mason Morris':{cols:{}}};
const fsum3={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,fdat3,fsum3);
assert.equal(fdat3['Daisy May'].cols['Lead/Ins Quotes'],undefined);       // nothing published -> old cells stay
assert.ok(fsum3.problems.some(p=>/Lead\/Ins Quotes incomplete; existing cells preserved/.test(p)));

// ---- the per-lead audit trail shows where each lead's quotes were found
crmFixture([{id:'u_d',name:'Daisy May'},{id:'u_mason',name:'Mason Morris'}],{A:'u_d',B:'u_mason'});
const realGhl=c.ghlGet_;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/search'){
    const r=JSON.parse(realGhl(m,path,version,params).getContentText());
    r.opportunities[0].attachments=[{url:'https://x.test/a.pdf',name:'a.pdf'},{url:'https://x.test/b.pdf',name:'b.pdf'}];
    return R200(r);
  }
  return realGhl(m,path,version,params);
};
const fdat4={'Daisy May':{cols:{}},'Mason Morris':{cols:{}}};
const fsum4={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,fdat4,fsum4);
assert.equal(fdat4['Daisy May'].cols['Lead/Ins Quotes'],'1/2');
assert.ok(fsum4.lines.some(l=>/Lead\/Ins Quotes detail/.test(l)&&/Daisy May: Lead A 2 \[custom-field files\]/.test(l)&&/Mason Morris: Lead B 0/.test(l)),
  'audit line: lead, quotes, source');
const fsum5={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,{'Daisy May':{cols:{}},'Mason Morris':{cols:{}}},fsum5,true);  // bonus pass
assert.ok(!fsum5.lines.some(l=>/Lead\/Ins Quotes detail/.test(l)),'the bonus pass does not repeat the audit line');

// ---- v2.22: transient CRM failures (429 / 5xx / dropped connection) are retried
// (one 429 used to silently become "no quote found" for that lead)
c.ghlGet_=realGhlGet_;
c.GHL_RUN_CACHE=null;
const sleeps=[];
c.Utilities.sleep=function(ms){sleeps.push(ms);};
let fetchLog=[], fetchScript=[];
c.UrlFetchApp={fetch:function(url){
  fetchLog.push(url);
  const nx=fetchScript.shift();
  if(nx==='throw')throw new Error('dropped connection');
  return nx;
}};
const RC=(code,hdrs)=>({getResponseCode:()=>code,getContentText:()=>'{}',getHeaders:()=>hdrs||{}});
const mm={API_BASE:'https://services.test',API_TOKEN:'t'};
// 429, 429, then 200 -> the 200 comes back after 3 fetches, backing off 1s then 2s
fetchScript=[RC(429),RC(429),RC(200)];
assert.equal(c.ghlGet_(mm,'/x','v3',{a:1}).getResponseCode(),200);
assert.equal(fetchLog.length,3);
same(sleeps,[1000,2000]);
assert.equal(c.ghlRunCache_().retry.retried,2);
// 5xx and a dropped connection are retried too
fetchLog=[]; fetchScript=[RC(503),'throw',RC(200)];
assert.equal(c.ghlGet_(mm,'/x').getResponseCode(),200);
assert.equal(fetchLog.length,3);
// final 4xx answers are NEVER retried (401/403 scope problems, 404 deleted, 422 bad param)
for(const code of [401,403,404,422]){
  fetchLog=[]; fetchScript=[RC(code),RC(200)];
  assert.equal(c.ghlGet_(mm,'/x').getResponseCode(),code);
  assert.equal(fetchLog.length,1,'HTTP '+code+' is final');
}
// Retry-After is honoured (capped at 10s)
sleeps.length=0; fetchLog=[]; fetchScript=[RC(429,{'Retry-After':'3'}),RC(429,{'retry-after':'99'}),RC(200)];
c.ghlGet_(mm,'/x');
same(sleeps,[3000,10000]);
// persistent failure: gives up after 4 attempts, returns the last response, counts it
fetchLog=[]; fetchScript=[RC(429),RC(429),RC(429),RC(429),RC(200)];
const gaveBefore=c.ghlRunCache_().retry.gaveUp;
assert.equal(c.ghlGet_(mm,'/x').getResponseCode(),429);
assert.equal(fetchLog.length,4);
assert.equal(c.ghlRunCache_().retry.gaveUp,gaveBefore+1);
// a connection that never comes back still throws (callers already catch it)
fetchLog=[]; fetchScript=['throw','throw','throw','throw'];
assert.throws(()=>c.ghlGet_(mm,'/x'),/dropped connection/);
assert.equal(fetchLog.length,4);
// the per-run wait budget (60s) stops retrying so a bad API day cannot eat the 6-minute limit
c.ghlRunCache_().retry.waitedMs=60000;
fetchLog=[]; fetchScript=[RC(429),RC(200)];
assert.equal(c.ghlGet_(mm,'/x').getResponseCode(),429);
assert.equal(fetchLog.length,1);
c.GHL_RUN_CACHE=null;
delete c.UrlFetchApp;
c.Utilities.sleep=function(){};

// ------------------- v2.22: only files the AGENT sent count as quotes
// A customer's loss runs / licenses / applications (inbound — the Docs & Files
// "Received" folder) are not quotes the agent provided. Unknown direction still
// counts (older builds omit the field). Customer-sent files are reported, not counted.
c.GHL_RUN_CACHE=null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/conversations/search')return R200({conversations:[{id:'cv-'+params.contactId}],total:1});
  if(path==='/conversations/cv-kd/messages')return R200({messages:{nextPage:false,messages:[
    {id:'d5',messageType:'TYPE_EMAIL',direction:'outbound',attachments:['https://x.test/Progressive%20Quote.pdf?t=1','https://x.test/Geico.pdf']},
    {id:'d4',messageType:'TYPE_EMAIL',direction:'inbound',attachments:['https://x.test/loss-runs.pdf','https://x.test/Drivers%20License.jpg']},
    {id:'d3',messageType:'SMS',direction:'inbound',attachments:['https://x.test/loss-runs.pdf']},   // same file again -> once
    {id:'d2',messageType:'SMS',attachments:['https://x.test/quote-c.pdf']}                          // direction unknown -> counts
  ]}});
  if(path==='/conversations/cv-ki/messages')return R200({messages:{nextPage:false,messages:[
    {id:'i2',messageType:'TYPE_EMAIL',direction:'inbound',attachments:['https://x.test/app.pdf','https://x.test/coi.pdf']}
  ]}});
  if(path.indexOf('/contacts/')===0)return R200({contact:{id:path.split('/')[2],name:'Client',customFields:[]}});
  if(path==='/medias/files')return R200({files:[]});
  return R200({});
};
const dq=c.ghlQuoteDocumentsForOpportunity_({contactId:'kd'},[],{API_TOKEN:'t'},'loc',{},{});
assert.equal(dq.documents,3);                                   // 2 sent + 1 unknown direction; the customer's 2 files ignored
assert.equal(dq.source,'conversation attachments');
assert.ok(/Progressive Quote\.pdf, Geico\.pdf, quote-c\.pdf/.test(dq.detail)&&/\+2 customer-sent ignored/.test(dq.detail),dq.detail);
// the escape hatch: QUOTE_COUNT_RECEIVED:true counts everything again
c.GHL_RUN_CACHE=null;
assert.equal(c.ghlQuoteDocumentsForOpportunity_({contactId:'kd'},[],{API_TOKEN:'t',QUOTE_COUNT_RECEIVED:true},'loc',{},{}).documents,5);
// a lead whose only files came from the customer: no quote, and it says so
c.GHL_RUN_CACHE=null;
const dqi=c.ghlQuoteDocumentsForOpportunity_({contactId:'ki'},[],{API_TOKEN:'t'},'loc',{},{});
assert.equal(dqi.documents,0);
assert.equal(dqi.carrierQuotes,0);
assert.ok(/2 customer-sent file\(s\) ignored/.test(dqi.detail),dqi.detail);
assert.equal(vm.runInContext('DEFAULT_CONFIG.MOMENTUM.QUOTE_COUNT_RECEIVED',c),false);

// ... and end to end, through the audit line in the morning email
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}],
  FORMER_AGENTS: [],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'dirloc',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'all'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50, STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE=null;
const dirBase=c.ghlGet_;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  if(path==='/proposals/document')return R200({documents:[],total:0});
  if(path==='/opportunities/search')return R200({opportunities:[
    {id:'L1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'kd',name:'Direction Lead',createdAt:'2026-09-05',updatedAt:'2026-09-29T15:00:00Z'},
    {id:'L2',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'ki',name:'Customer Only Lead',createdAt:'2026-09-06'}
  ],meta:{total:2}});
  return dirBase(m,path,version,params);
};
const dData={'Daisy May':{cols:{}}};
const dSum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-09-01T04:00:00Z',null,dData,dSum);
assert.equal(dData['Daisy May'].cols['Lead/Ins Quotes'],'2/3');   // 2 leads; 3 quotes the agent sent, 0 of the customer's files
const dAudit=dSum.lines.filter(l=>/^Lead\/Ins Quotes detail/.test(l))[0]||'';
assert.ok(/Direction Lead 3 \[conversation attachments\] \{Progressive Quote\.pdf, Geico\.pdf, quote-c\.pdf \(\+2 customer-sent ignored\)\} \(new 09-05, upd 09-29\)/.test(dAudit),dAudit);
assert.ok(/Customer Only Lead 0 \{2 customer-sent file\(s\) ignored\} \(new 09-06\)/.test(dAudit),dAudit);
// an empty media library (or one with no contact files) says what that means
assert.ok(dSum.lines.some(l=>/NOTE — no media-storage file belongs to a contact/.test(l)&&/Internal\) are not exposed/.test(l)),
  'the media note explains that hand-uploaded Docs & Files cannot be read');

// ------------------- v2.22: the listMomentumStages toolbox dump (what gets pasted back
// to the assistant) shows the sent/received split and never throws on it
const tbLogs=[];
c.Logger={log:function(x){tbLogs.push(String(x));}};
vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}], FORMER_AGENTS: [],
  MOMENTUM: { MODE:'api', API_TOKEN:'t', LOCATION_ID:'dirloc', API_BASE:'https://x.test',
    PIPELINE_MAP: { 'Lead/Ins Quotes': {pipeline:'Insurance Quote Needed', stage:'Follow up', status:'', window:'all'} },
    MAX_QUOTE_CONTACT_LOOKUPS: 50 } }; };`, c);
c.GHL_RUN_CACHE=null;
const tbBase=c.ghlGet_;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'P1',name:'Insurance Quote Needed',stages:[{id:'S1',name:'Follow up'}]}]});
  if(path==='/opportunities/search')return R200({opportunities:[
    {id:'L1',pipelineStageId:'S1',status:'open',assignedTo:'u1',contactId:'kd',name:'Direction Lead'}],meta:{total:1}});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'}]});
  return tbBase(m,path,version,params);
};
c.listMomentumStages();
const tbConv=tbLogs.filter(l=>/^ {3}conversations: /.test(l))[0]||'';
assert.ok(/3 attachment\(s\) the agent sent \+ 2 customer-sent \(not counted\) — Progressive Quote\.pdf \| Geico\.pdf \| quote-c\.pdf/.test(tbConv),tbConv);

// --------------------------------------------------------------------- parity
assert.equal(fs.readFileSync('Code.gs','utf8'),fs.readFileSync('Code.gs.js','utf8'));
console.log('Regression checks passed: totals, dates, file dedup, comma-separated multi-file ' +
  'fields, non-fatal quote lookups with HTTP status capture, contact v3 fallback + 404 no-retry, ' +
  'conversation attachments (nested + flat shapes, call recordings excluded, cache, doc-index ' +
  'precedence), Docs & Files panel quotes (location-wide media index with client-side ' +
  'contact attribution, version fallback, pagination + duplicate-page guard, carrier-name ' +
  'matching, COI excluded, one read per run, 401 + shape failures cached, e2e panel-only ' +
  'quotes), forgiving stage resolution ("Dead" -> "Dead or Lost"), deal states, /users/ ' +
  'without limit, deep pagination (1250 records), stage-filter ' +
  'fallback, Documents limit<=21 + cache + samples, full Momentum integration (attribution, ' +
  'budget, cells), per-pass failure deltas with per-pass code counts, won-deal state ' +
  'diagnostics, whole-stage window migration, stage-based Closed sale (open counts, ' +
  'lost excluded, bonus mode), worked-this-month Lead/Ins window with ' +
  'leads-count-always semantics, multi-stage Term Sheets (Follow up + Dead, ' +
  'worked-this-month), Documents version fallback + honest failures, former agents ' +
  '(getCfg_ strip, doc row removal + Total row, save-time cleanup, CRM deals skipped + labelled, ' +
  'unreadable-owner rule), per-lead quote audit line (names + dates), CRM 429/5xx retry, ' +
  'quotes = files the agent SENT (customer-sent ignored + reported, switchable), media-storage ' +
  'note, toolbox dump, deliverable parity.');


// ===================================================== v2.23: FIRST LOAD nicknames + reporting
// "Matt" in the sheet is Matthew Rademaker; "Mark" rows belong to a former agent;
// unknown names and unreadable dates are reported instead of silently dropped.
c.Utilities.formatDate = function (d, tz, fmt) {
  const p = (n) => String(n).padStart(2, '0');
  if (fmt === 'yyyy-MM-dd') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  if (fmt === 'yyyy-MM') return d.getFullYear() + '-' + p(d.getMonth() + 1);
  if (fmt === 'yyyy') return String(d.getFullYear());
  if (fmt === 'M') return String(d.getMonth() + 1);
  if (fmt === 'M/d/yyyy') return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
  return String(d);
};
const flAgents={'Daisy May':{},'Matthew Rademaker':{},'Mitch Kean':{}};
const flAl=c.flAliasMap_({'Matt':'Matthew Rademaker','Nobody':'Zed Zed'},flAgents);
same(flAl,{matt:'Matthew Rademaker'});
same(c.flAliasMap_('Matt = Matthew, MK -> Mitch Kean',flAgents),{matt:'Matthew Rademaker',mk:'Mitch Kean'});
assert.equal(c.flMatchesAgent_('Matt','Matthew Rademaker',flAl),true);
assert.equal(c.flMatchesAgent_('Matt R','Matthew Rademaker',flAl),true);
assert.equal(c.flMatchesAgent_('Matt','Mitch Kean',flAl),false);
assert.equal(c.flMatchesAgent_('Matt','Matthew Rademaker'),false);          // no aliases -> old behaviour
assert.equal(c.flMatchesAgent_('Mattie','Matthew Rademaker',flAl),false);
const flFormer=c.formerAgentSet_({FORMER_AGENTS:['Mark Brown','Macy Norman']});
same(c.flResolveAgent_('Matt',flAgents,flAl,flFormer),{name:'Matthew Rademaker',alias:'matt'});
same(c.flResolveAgent_('Matthew',flAgents,flAl,flFormer),{name:'Matthew Rademaker'});
same(c.flResolveAgent_('Mark',flAgents,flAl,flFormer),{name:'Mark Brown',former:true});
assert.equal(c.flResolveAgent_('Bob',flAgents,flAl,flFormer),null);
assert.equal(c.flDateKey_('9/30 $795 ETF'),new Date().getFullYear()+'-09-30');  // date inside text
assert.equal(c.flDateKey_('$795 ETF'),'');
assert.equal(c.flDateUnreadable_('$795 ETF'),true);
assert.equal(c.flDateUnreadable_(''),false);
assert.equal(c.flDateUnreadable_('N/A'),false);

vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'},{name:'Matthew Rademaker'},{name:'Mitch Kean'}],
  FORMER_AGENTS: ['Mark Brown','Todd Parker','Macy Norman'],
  FIRST_LOAD_SHEET: {ENABLED:true, SPREADSHEET_ID:'x', TAB_NAME:'CLIENTS', NAME_ALIASES:{'Matt':'Matthew Rademaker'}} }; };`, c);
const flRows=[
  ['CLIENT','I&E SPECIALIST','FIRST LOAD FACTORED'],
  ['Acme','Matt',new Date(2026,9,3)],
  ['Beta','Matt R',new Date(2026,9,7)],
  ['Gamma','Matthew Rademaker','$795 ETF'],
  ['Delta','Mark',new Date(2026,9,5)],
  ['Eps','Daisy',new Date(2026,8,30)],
  ['Zeta','Bobby',new Date(2026,9,9)],
  ['Eta','Mitch','10/8 paid'],
  ['Theta','Daisy','']
];
c.SpreadsheetApp={openById:()=>({getSheetByName:()=>({getDataRange:()=>({getValues:()=>flRows}),getSheetName:()=>'CLIENTS'}),getSheets:()=>[]})};
const flData={'Daisy May':{},'Matthew Rademaker':{},'Mitch Kean':{}};
const flSum={lines:[],problems:[]};
c.fetchFirstLoadSheet_(flData,flSum,'2026-10-01','2026-10-13');
assert.equal(flData['Matthew Rademaker'].firstLoad,2);      // Matt + Matt R
assert.equal(flData['Mitch Kean'].firstLoad,1);             // date read out of "10/8 paid"
assert.equal(flData['Daisy May'].firstLoad,0);
assert.ok(/Matthew 2, Mitch 1/.test(flSum.lines[0]),flSum.lines[0]);
assert.ok(/nicknames read: "matt" = Matthew Rademaker/.test(flSum.lines[0]));
assert.ok(flSum.lines.some(l=>/Mark Brown x1 \(former agent\)/.test(l)),flSum.lines.join('\n'));
assert.ok(flSum.problems.some(p=>/"Bobby" x1/.test(p)),flSum.problems.join('\n'));
assert.ok(flSum.lines.some(l=>/not a date — Matthew "\$795 ETF"/.test(l)),flSum.lines.join('\n'));   // v2.24: info, not NEEDS ATTENTION
assert.ok(!flSum.problems.some(p=>/\$795/.test(p)));
assert.ok(!flSum.problems.some(p=>/Mark/.test(p)));         // former agent is NOT a needs-attention item
delete c.SpreadsheetApp;
console.log('v2.23 checks passed: Macy former + union with saved copies, First Load nicknames (Matt = Matthew Rademaker), former-agent rows, unknown names + unreadable dates reported, dates inside text.');


// ===================================================== v2.24: Term Sheets = CRM "Followup Stage" report
// October 13: the CRM report (Sep 30 - Oct 31) lists bilal leggett (Ella) and
// CLARENCE MARTIN (Matthew). Dead leads worked this month no longer count; a
// lead touched late on Sep 30 Eastern (the report's first day) does.
// Also: a saved mapping that still says Follow up + Dead migrates to Follow up only.
c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => JSON.stringify({
  BONUS: { START:'2026-08-25', END:'2026-09-30' },
  MOMENTUM: { PIPELINE_MAP: { 'Term Sheets': {pipeline:'Factoring Prospect', stages:['Follow up','Dead or Lost'], status:'', window:'active'} } }
}) }) };
const m24=realGetCfg_();
same(m24.MOMENTUM.PIPELINE_MAP['Term Sheets'].stages,['Follow up']);
assert.equal(m24.MOMENTUM.PIPELINE_MAP['Term Sheets'].graceDays,1);
// the contest window rolled forward to the current calendar month
const nowY=new Date().getFullYear(), nowM=new Date().getMonth();
const p2=(n)=>String(n).padStart(2,'0');
assert.equal(m24.BONUS.START,nowY+'-'+p2(nowM+1)+'-01');
assert.equal(m24.BONUS.END,nowY+'-'+p2(nowM+1)+'-'+p2(new Date(nowY,nowM+1,0).getDate()));
// a window that is still running is left alone
c.PropertiesService = { getScriptProperties: () => ({ getProperty: () => JSON.stringify({
  BONUS: { START:'2026-10-01', END:'2099-12-31' } }) }) };
assert.equal(realGetCfg_().BONUS.END,'2099-12-31');
delete c.PropertiesService;

assert.equal(c.ghlShiftIsoDays_('2026-10-01T04:00:00Z',-1),'2026-09-30T04:00:00Z');
assert.equal(c.ghlShiftIsoDays_('2026-10-01T04:00:00Z',0),'2026-10-01T04:00:00Z');

vm.runInContext(`getCfg_ = function () { return {
  AGENTS: [{name:'Daisy May'}, {name:'Ella Shaw'}, {name:'Matthew Rademaker'}],
  POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4},
  MOMENTUM: {
    MODE:'api', API_TOKEN:'t', LOCATION_ID:'tsloc24',
    PIPELINE_MAP: { 'Term Sheets': {pipeline:'Factoring Prospect', stages:['Follow up'], status:'', window:'active', graceDays:1} },
    STAGE_FETCH_MAX_PAGES: 10
  } }; };`, c);
c.GHL_RUN_CACHE = null;
c.ghlGet_=function(m,path,version,params){
  if(path==='/opportunities/pipelines')return R200({pipelines:[
    {id:'PF',name:'Factoring Prospect',stages:[
      {id:'S_NEW',name:'New'},{id:'S_FU',name:'Follow up '},{id:'S_DEAD',name:'Dead or Lost'}]}]});
  if(path==='/users/')return R200({users:[{id:'u1',name:'Daisy May'},{id:'u2',name:'Ella Shaw'},{id:'u4',name:'Matthew Rademaker'}]});
  if(path==='/opportunities/search'){
    const byStage={
      S_FU:[
        {id:'F1',pipelineStageId:'S_FU',status:'open',assignedTo:'u4',contactId:'c1',name:'CLARENCE MARTIN',createdAt:'2026-10-12T15:00:00Z'},
        {id:'F2',pipelineStageId:'S_FU',status:'open',assignedTo:'u2',contactId:'c2',name:'bilal leggett',createdAt:'2026-09-30T21:30:00Z'},  // Sep 30 evening ET
        {id:'F3',pipelineStageId:'S_FU',status:'open',assignedTo:'u1',contactId:'c3',name:'old Daisy lead',createdAt:'2026-09-11T12:00:00Z',updatedAt:'2026-09-21T12:00:00Z'},
        {id:'F4',pipelineStageId:'S_FU',status:'open',assignedTo:'u4',contactId:'c4',name:'old Matthew lead',createdAt:'2026-09-23T12:00:00Z'}
      ],
      S_DEAD:[
        {id:'D1',pipelineStageId:'S_DEAD',status:'lost',assignedTo:'u4',contactId:'c5',name:'Mohammed Aziz',createdAt:'2026-10-02T12:00:00Z',lastStageChangeAt:'2026-10-09T12:00:00Z'},
        {id:'D2',pipelineStageId:'S_DEAD',status:'open',assignedTo:'u2',contactId:'c6',name:'Alla _',createdAt:'2026-10-05T12:00:00Z',lastStageChangeAt:'2026-10-12T12:00:00Z'}
      ]
    };
    const list=byStage[params.pipelineStageId]||[];
    return R200({opportunities:list,meta:{total:list.length}});
  }
  return R200({});
};
const ts24={'Daisy May':{cols:{}},'Ella Shaw':{cols:{}},'Matthew Rademaker':{cols:{}}};
const ts24Sum={lines:[],problems:[]};
c.fetchMomentumApi_('2026-10-01T04:00:00Z',null,ts24,ts24Sum);
assert.equal(ts24['Ella Shaw'].cols['Term Sheets'],'1',ts24Sum.lines.join('\n'));          // bilal (Sep 30 evening ET)
assert.equal(ts24['Matthew Rademaker'].cols['Term Sheets'],'1');                            // CLARENCE only — Dead leads no longer count
assert.equal(ts24['Daisy May'].cols['Term Sheets'],'0');
assert.ok(ts24Sum.lines.some(l=>/Term Sheets: 2/.test(l)));
console.log('v2.24 checks passed: Term Sheets = Follow up only + 1-day grace (Ella 1, Matthew 1), Dead migration, contest window auto-rolls to the calendar month.');
