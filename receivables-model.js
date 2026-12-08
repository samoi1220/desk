/* Administrative tracking is independent of production and the billing ledger. */
(function(root){
'use strict';
const AGREEMENTS=['unknown','pending','confirmed','declined'];
const QUOTES=['unknown','draft','sent','signed','waived'];
const INVOICES=['unknown','not-due','ready','sent'];
const DATE_KEYS=['quoteSentOn','quoteSignedOn','followOn'];
const clone=v=>structuredClone(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12&&Math.abs(Math.round(v*100)-v*100)<=Number.EPSILON*Math.max(1,Math.abs(v*100))*2;
function safeLink(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}}
function defaults(){return {agreement:'unknown',quoteStatus:'unknown',quoteSentOn:'',quoteSignedOn:'',quoteUrl:'',followOn:'',nextAction:'',notes:'',invoices:[]};}
function validateAdmin(a){
 const fail=m=>{throw Error('案件追蹤資料不正確：'+m);};
 if(!a||typeof a!=='object'||Array.isArray(a))fail('格式');
 if(!AGREEMENTS.includes(a.agreement)||!QUOTES.includes(a.quoteStatus))fail('報價狀態');
 if(a.billingProjectId!==undefined&&(typeof a.billingProjectId!=='string'||!/^([A-Za-z0-9_-]{1,180})?$/.test(a.billingProjectId)))fail('帳單案件識別碼');
 for(const k of DATE_KEYS)if(a[k]!==''&&!validDate(a[k]))fail('日期');
 for(const [k,max]of [['quoteUrl',2000],['nextAction',240],['notes',2000]])if(typeof a[k]!=='string'||a[k].length>max)fail('文字長度');
 if(a.quoteUrl&&!safeLink(a.quoteUrl))fail('文件連結僅限 http 或 https');
 if(a.quoteSentOn&&a.quoteSignedOn&&a.quoteSignedOn<a.quoteSentOn)fail('回簽日期早於寄出日期');
 if(a.quoteStatus==='signed'&&!a.quoteSignedOn)fail('請填回簽日期');
 if(!Array.isArray(a.invoices)||a.invoices.length>40)fail('請款期數');
 const ids=new Set(),receipts=new Set();for(const i of a.invoices){
  if(!i||typeof i.id!=='string'||!/^[A-Za-z0-9_-]{1,180}$/.test(i.id)||ids.has(i.id))fail('期款識別碼');ids.add(i.id);
  if(typeof i.name!=='string'||!i.name.trim()||i.name.length>80||!INVOICES.includes(i.status))fail('期款名稱或狀態');
  if(i.amount!==null&&!money(i.amount))fail('請款金額');
  if(!['estimate','agreed','unknown'].includes(i.dateKind))fail('付款日期性質');
  for(const k of ['sentOn','payOn'])if(i[k]!==''&&!validDate(i[k]))fail('請款日期');
  for(const k of ['condition','document'])if(typeof i[k]!=='string'||i[k].length>240)fail('期款說明');
  if(i.status==='sent'&&!i.sentOn)fail('已請款需填寄出日期');
  if(i.payOn&&i.dateKind==='unknown')fail('請選預估或約定付款日');
  if(i.receiptIds!==undefined){
   if(!Array.isArray(i.receiptIds)||i.receiptIds.length>100)fail('收款對應');
   for(const id of i.receiptIds){if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,180}$/.test(id)||receipts.has(id))fail('同一筆收款不可重複對應期款');receipts.add(id);}
  }
 }
 return a;
}
function validateState(s){for(const p of s.projects)if(p.admin!==undefined)validateAdmin(p.admin);}
function update(s,id,value){const next=clone(s),p=next.projects.find(p=>p.id===id);if(!p||p.deletedAt)throw Error('案件已不存在，請重新開啟');p.admin=clone(validateAdmin(value));return next;}
function billingId(p){return p.admin?.billingProjectId!==undefined?p.admin.billingProjectId:p.mappingStatus==='pending'?'':p.billingId||p.legacy?.billing?.id||'';}
function link(s,id,billId){
 if(billId&&s.projects.some(p=>p.id!==id&&!p.deletedAt&&billingId(p)===billId))throw Error('此帳單已連結其他案件，請先核對，避免重複計算。');
 const p=s.projects.find(p=>p.id===id);if(!p)throw Error('案件已不存在');
 const a={...defaults(),...p.admin,billingProjectId:billId};
 if(billingId(p)!==billId)a.invoices=a.invoices.map(i=>({...i,receiptIds:[]}));
 return update(s,id,a);
}
function billingUrl(p){const id=billingId(p);return 'https://dashboard.jia-meiyu.com/projects'+(id?'/'+encodeURIComponent(id):'');}
function row(s,p,day,billing){
 const a={...defaults(),...p.admin},tasks=s.tasks.filter(t=>t.projectId===p.id),done=tasks.filter(t=>t.done).length;
 // A verified ledger adapter may supply totals. Never infer them from legacy snapshots.
 const ledger=billing?.verified===true&&billing.projectId===billingId(p)&&money(billing.contractAmount)&&money(billing.settledAmount)&&typeof billing.observedAt==='string'&&Number.isFinite(Date.parse(billing.observedAt))?billing:null;
 const remaining=ledger?Math.max(0,Math.round((ledger.contractAmount-ledger.settledAmount)*100)/100):null;
 const invoiceStates=a.invoices.map(i=>{
  const ids=i.receiptIds||[],receipts=ids.map(id=>ledger?.receipts?.find(p=>p.id===id));
  const linked=!!ledger&&ids.length>0&&receipts.every(p=>p&&money(p.amount));
  const received=linked?Math.round(receipts.reduce((n,p)=>n+p.amount,0)*100)/100:null;
  const outstanding=remaining===0?0:linked&&i.amount!==null?Math.max(0,Math.round((i.amount-received)*100)/100):null;
  return {...i,received,outstanding,settled:outstanding===0};
 });
 const cancelled=['取消','已取消','cancelled'].includes(p.status)||a.agreement==='declined';
 const confirmed=a.agreement==='confirmed',open=!cancelled,unsigned=open&&a.quoteStatus==='sent';
 const ready=open&&invoiceStates.some(i=>i.status==='ready'&&!i.settled);
 const sent=open&&invoiceStates.some(i=>i.status==='sent'&&!i.settled)&&(remaining===null||remaining>0);
 // Project balance alone cannot prove that a particular installment remains unpaid.
 const duePassed=sent&&invoiceStates.some(i=>!i.settled&&i.status==='sent'&&i.dateKind==='agreed'&&i.payOn&&i.payOn<day);
 const overdue=sent&&invoiceStates.some(i=>i.status==='sent'&&i.dateKind==='agreed'&&i.payOn&&i.payOn<day&&i.outstanding!==null&&i.outstanding>0);
 const estimatePassed=sent&&invoiceStates.some(i=>!i.settled&&i.status==='sent'&&i.dateKind==='estimate'&&i.payOn&&i.payOn<day);
 const follow=open&&!!a.followOn&&a.followOn<=day;
 return {project:p,admin:a,ledger,remaining,invoiceStates,confirmed,tasks,done,stage:p.status||'待確認',current:tasks.find(t=>!t.done)?.name||(tasks.length?'任務皆已完成':'尚無待辦任務'),unsigned,ready,sent,overdue,duePassed,estimatePassed,follow,cancelled,search:[p.name,p.client,p.company,p.quote].join(' ').toLocaleLowerCase()};
}
function rows(s,day,ledgerById={}){const items=s.projects.filter(p=>!p.deletedAt&&p.mappingStatus!=='internal'),counts=new Map();for(const p of items){const id=billingId(p);if(id)counts.set(id,(counts.get(id)||0)+1);}return items.map(p=>{const id=billingId(p),duplicate=counts.get(id)>1;return {...row(s,p,day,duplicate?null:ledgerById[id]),duplicate};});}
function matches(r,filter){return filter==='all'||filter==='sign'&&r.unsigned||filter==='bill'&&r.ready||filter==='pay'&&r.sent||filter==='follow'&&(r.follow||r.duePassed||r.estimatePassed)||filter==='check'&&(!r.project.admin||r.admin.agreement==='unknown'||r.admin.quoteStatus==='unknown');}
function summary(items){const confirmed=items.filter(r=>r.confirmed&&!r.cancelled),known=confirmed.filter(r=>r.ledger),missing=confirmed.length-known.length;return {unpaid:missing||!confirmed.length?null:Math.round(known.reduce((sum,r)=>sum+r.remaining,0)*100)/100,missing,confirmed:confirmed.length,unsigned:items.filter(r=>r.unsigned).length,follow:items.filter(r=>r.follow||r.duePassed||r.estimatePassed).length};}
root.DeskReceivables={defaults,validateAdmin,validateState,update,link,billingId,billingUrl,rows,matches,summary,validDate,safeLink};
if(typeof module!=='undefined')module.exports=root.DeskReceivables;
})(globalThis);
