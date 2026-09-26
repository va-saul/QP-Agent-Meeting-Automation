// Regression harness for Code.gs.js (the Node-runnable copy of Code.gs).
// Run: node tests/regression.cjs
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const c = vm.createContext({ console, Utilities: { sleep: function () {} } });
vm.runInContext(fs.readFileSync('Code.gs.js', 'utf8'), c);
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
assert.equal(c.ghlQuoteDocumentsForOpportunity_({name:'Progressive'},['Progressive'],{},'',{},{}).carrierQuotes,0);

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
assert.equal(docCalls.length,2);
assert.ok(docCalls.every(p=>Number(p.limit)<=21),'documents endpoint accepts limit <= 21 only');
assert.equal(docCalls[0].limit,20);
assert.equal(docCalls[0].skip,0);
assert.equal(docCalls[1].skip,20);
const docCallsBefore=docCalls.length;
assert.equal(c.ghlGetQuoteDocumentIndex_({API_TOKEN:'t'},'locDI',null).total,25);
assert.equal(docCalls.length,docCallsBefore);        // cached for the run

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
assert.equal(intData['Daisy May'].cols['Lead/Ins Quotes'],'249/249');   // 250 file leads - 1 unassigned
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

// --------------------------------------------------------------------- parity
assert.equal(fs.readFileSync('Code.gs','utf8'),fs.readFileSync('Code.gs.js','utf8'));
console.log('Regression checks passed: totals, dates, file dedup, non-fatal quote lookups, ' +
  'deal states, /users/ without limit, deep pagination (1250 records), stage-filter fallback, ' +
  'Documents limit<=21 + cache, full Momentum integration (attribution, budget, cells), deliverable parity.');
