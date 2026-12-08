/* Read-only adapter for design-dashboard/src/lib/firebase.ts, commit 55b6ffe.
 * No receipt writes, bank details, or financial cache on disk. Auth uses the billing project.
 */
(function(root){
'use strict';
const BASE='https://firestore.googleapis.com/v1/projects/dashboard-d5fe5/databases/(default)/documents/';
const FIELDS={projects:['name','clientName','clientOrg','type','status','totalAmount','paidAmount','startDate','contractNumber','paymentTerms'],payments:['projectId','amount','paymentDate','paymentType']};
const round=v=>Math.round(v*100)/100;
function amount(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12&&Math.abs(v*100-Math.round(v*100))<=Number.EPSILON*Math.max(1,Math.abs(v*100))*2;}
function scalar(v){if(!v||typeof v!=='object')return undefined;if('stringValue'in v)return v.stringValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('timestampValue'in v)return v.timestampValue;return undefined;}
async function list(collection,fetcher,signal,idToken){
 const result=[],seen=new Set();let token='';
 for(let n=0;n<100;n++){
  const url=new URL(BASE+collection);url.searchParams.set('pageSize','500');
  for(const field of FIELDS[collection])url.searchParams.append('mask.fieldPaths',field);
  if(token)url.searchParams.set('pageToken',token);
  const response=await fetcher(url.href,{method:'GET',credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+idToken},signal});
  if(!response.ok){const e=Error(response.status===403||response.status===401?'帳單讀取權限不足，請在原帳單確認存取設定。':'帳單暫時無法讀取，請稍後重新整理。');e.status=response.status;throw e;}
  const body=await response.json();if(body.error||body.documents&&!Array.isArray(body.documents))throw Error('帳單回傳格式無法辨識。');
  for(const doc of body.documents||[]){
   if(typeof doc.name!=='string'||!doc.name.startsWith(BASE.replace('https://firestore.googleapis.com/v1/','')+collection+'/'))throw Error('帳單紀錄來源不一致。');
   const id=doc.name.split('/').pop();if(!id||seen.has(id))throw Error('帳單紀錄重複，請重新整理。');seen.add(id);
   result.push({id,...Object.fromEntries(FIELDS[collection].map(k=>[k,scalar(doc.fields?.[k])]))});
  }
  if(!body.nextPageToken)return result;
  if(typeof body.nextPageToken!=='string'||body.nextPageToken===token)throw Error('帳單分頁資料不完整。');token=body.nextPageToken;
 }
 throw Error('帳單資料量超過目前讀取上限。');
}
function reconcile(projects,payments,observedAt){
 const grouped=new Map(),byId=Object.create(null);
 for(const pay of payments){if(typeof pay.projectId!=='string')continue;if(!grouped.has(pay.projectId))grouped.set(pay.projectId,[]);grouped.get(pay.projectId).push(pay);}
 for(const p of projects){
  const receipts=grouped.get(p.id)||[],sum=round(receipts.reduce((n,pay)=>n+pay.amount,0));
  const valid=amount(p.totalAmount)&&amount(p.paidAmount)&&receipts.every(pay=>amount(pay.amount))&&Math.abs(p.paidAmount-sum)<0.005;
  byId[p.id]={projectId:p.id,name:String(p.name||'未命名案件'),client:String(p.clientOrg||p.clientName||''),type:p.type||'其他',status:p.status||'unknown',startDate:p.startDate||'',contractNumber:p.contractNumber||'',paymentTerms:p.paymentTerms||'',verified:valid,contractAmount:p.totalAmount,settledAmount:valid?sum:null,recordedPaidAmount:p.paidAmount,observedAt,receipts:receipts.map(x=>({id:x.id,amount:x.amount,paymentDate:x.paymentDate||'',paymentType:x.paymentType||''})),issue:valid?'':'帳單已收總額與收款明細不一致，或金額格式不完整；請至帳單核對。'};
 }
 return byId;
}
async function read(fetcher=root.fetch,getToken=()=>root.DeskBillingAuth?.getToken()){
 const idToken=await getToken();
 if(typeof idToken!=='string'||!idToken.trim())throw Error('請先登入帳單，才能讀取收款。');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{const [projects,payments]=await Promise.all([list('projects',fetcher,controller.signal,idToken),list('payments',fetcher,controller.signal,idToken)]);return reconcile(projects,payments,new Date().toISOString());}
 catch(e){if(e.name==='AbortError')throw Error('帳單讀取逾時，請確認網路後再試。');throw e;}finally{clearTimeout(timer);controller.abort();}
}
root.DeskBillingReader={read,reconcile,amount};
if(typeof module!=='undefined')module.exports=root.DeskBillingReader;
})(globalThis);
