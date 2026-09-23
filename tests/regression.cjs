const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const c = vm.createContext({console});
vm.runInContext(fs.readFileSync('Code.gs.js','utf8'),c);
vm.runInContext(`getCfg_ = function () { return {AGENTS: [{name:'A'}, {name:'B'}], POINTS: {AUTO:false, PER_OUTBOUND_CALL:1, PER_TALK_MINUTE:4}}; };`,c);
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
assert.equal(c.ghlOppInMonth_({wonAt:'2026-10-01'},'2026-09-01','2026-09-30'),false);
assert.equal(c.ghlOppInMonth_({wonAt:'2026-09-20'},'2026-09-01','2026-09-30'),true);
const o={attachments:[{url:'https://example.test/quote.pdf?token=1',name:'quote.pdf'}]};
c.ghlGet_=()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({contact:{attachments:[{url:'https://example.test/quote.pdf?token=2',name:'quote.pdf'},{url:'https://example.test/second.pdf',name:'second.pdf'}]}})});
assert.equal(c.ghlQuoteDocumentsForOpportunity_({...o,contactId:'c'},[],{API_TOKEN:'test'},'loc',{},{}).documents,2);
c.ghlGet_=()=>({getResponseCode:()=>403});
assert.throws(()=>c.ghlQuoteDocumentsForOpportunity_({contactId:'c'},[],{API_TOKEN:'test'},'loc',{},{}),/403/);
assert.equal(c.ghlQuoteDocumentsForOpportunity_({name:'Progressive'},['Progressive'],{},'',{},{}).carrierQuotes,0);
assert.equal(fs.readFileSync('Code.gs','utf8'),fs.readFileSync('Code.gs.js','utf8'));
console.log('Regression checks passed: totals, dates, file deduplication, failed lookup, carrier fallback, deliverable parity.');
