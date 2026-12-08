'use strict';
// This route edits project.admin only. Receipts remain owned by the billing dashboard.
const arLabels={
 agreement:{unknown:'待確認',pending:'洽談中',confirmed:'已確定合作',declined:'未合作'},
 quoteStatus:{unknown:'待確認',draft:'準備中',sent:'已寄出・待回簽',signed:'已回簽',waived:'免回簽'},
 invoice:{unknown:'待確認','not-due':'未到請款階段',ready:'可請款',sent:'已請款'},
 dateKind:{unknown:'未定',estimate:'預估入帳日',agreed:'約定付款日'}
};
let arFilter='all',arSearch='',arShowClosed=false;
// Financial snapshots stay in memory and are cleared when access is locked.
const arLedgerById=Object.create(null);
let arBillingLoading=false,arBillingError='',arBillingUpdated='',arLastAttempt=0,arSession=0;
function arAuth(){return window.DeskBillingAuth?.status()||{signedIn:false,checking:true,busy:false,error:''};}
function arClearLedger(){for(const id of Object.keys(arLedgerById))delete arLedgerById[id];arBillingUpdated='';}
async function arRefreshBilling(){
 if(!deskUnlocked||arBillingLoading||SYNC_TEST||!arAuth().signedIn)return;
 const session=arSession;arBillingLoading=true;arBillingError='';arLastAttempt=Date.now();
 if(page==='receivables')render();
 try{const data=await DeskBillingReader.read();if(session!==arSession||!deskUnlocked)return;arClearLedger();Object.assign(arLedgerById,data);arBillingUpdated=new Date().toISOString();}
 catch(e){if(session!==arSession)return;arClearLedger();arBillingError=e.name==='TypeError'?'無法連接帳單，請確認網路後重試。':e.message||'帳單讀取失敗，請確認網路後重試。';}
 finally{if(session===arSession){arBillingLoading=false;if(page==='receivables')render();}}
}
function arBillingNote(){return SYNC_TEST?'測試模式：不連接正式帳單。':arAuth().error?arAuth().error:!arAuth().signedIn?(arAuth().checking?'確認帳單登入狀態中…':'請使用工作室的 Google 帳號登入帳單，顯示案件金額與收款明細。'):arBillingLoading?'正在讀取帳單收款紀錄…':arBillingError|| (arBillingUpdated?'帳單更新：'+new Date(arBillingUpdated).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+'。實際收款請在設計接案帳單登記。':'尚未讀取帳單。連線後可顯示案件金額與收款明細。');}
window.addEventListener('desk-state',()=>{if(!deskUnlocked){arSession++;arClearLedger();arBillingLoading=false;arBillingError='';arLastAttempt=0;window.DeskBillingAuth?.logout();}});
window.addEventListener('billing-auth-state',()=>{if(!arAuth().signedIn){arSession++;arClearLedger();arBillingLoading=false;arLastAttempt=0;}if(page==='receivables'&&deskUnlocked){render();if(arAuth().signedIn&&!arBillingLoading)arRefreshBilling();}});
window.addEventListener('focus',()=>{if(page==='receivables'&&Date.now()-arLastAttempt>15000)arRefreshBilling();});
window.addEventListener('offline',()=>{arSession++;arClearLedger();arBillingLoading=false;arBillingError='離線中，金額暫不顯示。追蹤內容仍可儲存於此裝置。';if(page==='receivables')render();});
window.addEventListener('online',()=>{if(page==='receivables')arRefreshBilling();});
setInterval(()=>{if(page==='receivables'&&deskUnlocked&&!document.hidden&&!document.querySelector('#modal[open] form')&&Date.now()-arLastAttempt>=60000)arRefreshBilling();},60000);
const arMoney=v=>typeof v!=='number'||!Number.isFinite(v)?'待核對':'NT$ '+new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(v);
function arRows(){return DeskReceivables.rows(state,today(),arLedgerById);}
function arVisible(){return arRows().filter(r=>arShowClosed||!r.cancelled&&!(r.stage==='已結案'&&r.remaining===0)).filter(r=>DeskReceivables.matches(r,arFilter)&&r.search.includes(arSearch.trim().toLocaleLowerCase()));}
function arReminder(r){
 if(r.cancelled)return '已停止追蹤';
 if(r.overdue)return '約定付款日已過・待收款';
 if(r.duePassed)return '約定付款日已過・請核對入帳';
 if(r.estimatePassed)return '已到預估日期・請確認入帳時間';
 if(r.follow)return '已到追蹤日';
 if(r.admin.nextAction)return r.admin.nextAction;
 if(r.unsigned)return '等待報價回簽';
 if(r.ready)return '準備請款文件';
 if(r.sent)return '核對帳單收款紀錄';
 return '尚未設定下一步';
}
function receivablesView(){
 const all=arRows(),sum=DeskReceivables.summary(all);
 return `<section class="ar-page" aria-labelledby="ar-heading"><div class="page-heading"><div><div class="eyebrow">案件管理</div><h1 id="ar-heading">案件與收款</h1><p>掌握每個案件做到哪裡，以及下一筆款項。</p></div><button class="btn primary" data-action="new-project">${icon('plus')}新增案件</button></div>
 <div class="ar-summary"><div><span>已確定案件・未收餘額</span><strong>${sum.unpaid===null?'待核對':arMoney(sum.unpaid)}</strong><small>${sum.missing?`${sum.missing} 案尚未取得帳單金額`:sum.confirmed?`${sum.confirmed} 案已確定合作`:'先確認案件合作狀態'}</small></div><div><span>報價待回簽</span><strong>${sum.unsigned} <em>件</em></strong><small>製作中也持續追蹤</small></div><div><span>需要追蹤</span><strong>${sum.follow} <em>件</em></strong><small>已到追蹤日或付款核對日</small></div></div>
 <p class="ar-note">${esc(arBillingNote())}</p>
 <div class="ar-toolbar"><div class="heading-actions"><button class="btn small" id="ar-billing-auth" ${arAuth().busy||arAuth().checking||SYNC_TEST?'disabled':''}>${arAuth().busy?'登入中…':arAuth().signedIn?'登出帳單':'登入帳單收款'}</button><button class="btn small" id="ar-refresh" ${arBillingLoading||SYNC_TEST||!arAuth().signedIn?'disabled':''}>重新整理收款</button><button class="btn small" id="ar-link" ${!arBillingUpdated?'disabled':''}>連結帳單案件</button></div><span class="small-label">${arBillingUpdated?Object.keys(arLedgerById).filter(id=>!all.some(r=>DeskReceivables.billingId(r.project)===id)).length+' 個帳單案件尚未連結':'尚未取得帳單清單'}</span></div>
 <div class="ar-toolbar"><div class="ar-filters" aria-label="案件篩選">${[['all','全部'],['sign','待回簽'],['bill','可請款'],['pay','已請款'],['follow','需追蹤'],['check','待確認']].map(([v,label])=>`<button type="button" data-ar-filter="${v}" aria-pressed="${arFilter===v}">${label}</button>`).join('')}</div><label class="field">搜尋案件或客戶<input type="search" id="ar-search" value="${esc(arSearch)}" maxlength="120" placeholder="案件、客戶、報價單號"></label></div>
 <div class="ar-toolbar"><span id="ar-count" class="small-label" role="status"></span><label class="ar-check"><input type="checkbox" id="ar-closed" ${arShowClosed?'checked':''}>顯示已結清與未合作案件</label></div>
 <div class="ar-tablehead" aria-hidden="true"><span>案件</span><span>製作進度</span><span>報價回簽</span><span>收款與請款</span><span>下一步</span></div><div id="ar-list" class="ar-list">${arList()}</div><p class="ar-note">已結案但尚未確認收款的案件，會繼續保留在清單中。上方統計為全部案件，不隨篩選改變。</p></section>`;
}
function arList(){return arVisible().map(r=>{
 const p=r.project,a=r.admin;
 return `<article class="ar-row" aria-label="${esc(p.name)}"><div><button class="ar-name" data-ar-detail="${esc(p.id)}">${esc(p.name)}</button><small>${esc(p.client||p.company||'客戶待補充')}</small>${r.cancelled?'<small>未合作／已取消</small>':''}</div><div><span class="ar-mobile-label">製作進度</span><span class="ar-tag">${esc(r.stage)}</span><small>${esc(r.current)}</small><small>${r.done} / ${r.tasks.length} 項任務完成${p.deadline?'・交期 '+esc(shortDate(p.deadline)):''}</small></div><div><span class="ar-mobile-label">報價回簽</span><span class="ar-tag ${r.unsigned?'wait':''}">${arLabels.quoteStatus[a.quoteStatus]}</span><small>${arLabels.agreement[a.agreement]}</small></div><div><span class="ar-mobile-label">收款與請款</span><span class="ar-money">${arMoney(r.remaining)}</span><small>${r.duplicate?'重複連結・請核對':r.ledger?'未收餘額':arLedgerById[DeskReceivables.billingId(p)]?.issue?'金額有差異・請核對':!DeskReceivables.billingId(p)?'尚未連結帳單':'帳單待讀取或核對'}</small><small>${r.remaining===0?'已結清':r.ready?'有款項可請款':r.sent?'已請款・待核對收款':'請款進度待確認'}</small></div><div class="ar-next"><span class="ar-mobile-label">下一步</span>${esc(arReminder(r))}${a.followOn?`<small>追蹤日 ${esc(a.followOn)}</small>`:''}<small><button class="text-btn" data-ar-edit="${esc(p.id)}">編輯追蹤</button></small></div></article>`;
 }).join('')||'<div class="empty">沒有符合條件的案件。可調整篩選，或新增案件。</div>';}
function bindReceivables(){
 $('#ar-billing-auth').onclick=()=>{if(!deskUnlocked)return;arAuth().signedIn?window.DeskBillingAuth.logout():window.DeskBillingAuth.login();};
 $('#ar-refresh').onclick=arRefreshBilling;$('#ar-link').onclick=arLink;
 if(!SYNC_TEST&&deskUnlocked&&arAuth().signedIn&&!arBillingLoading&&Date.now()-arLastAttempt>60000)queueMicrotask(arRefreshBilling);
 const refresh=()=>{$('#ar-list').innerHTML=arList();$('#ar-count').textContent=`${arVisible().length} 件案件`;bindArRows();};
 $$('[data-ar-filter]').forEach(b=>b.onclick=()=>{arFilter=b.dataset.arFilter;$$('[data-ar-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));refresh();});
 $('#ar-search').oninput=e=>{arSearch=e.target.value;refresh();};
 $('#ar-closed').onchange=e=>{arShowClosed=e.target.checked;refresh();};
 refresh();
}
function bindArRows(){
 $$('[data-ar-detail]').forEach(b=>b.onclick=()=>arDetail(b.dataset.arDetail));
 $$('[data-ar-edit]').forEach(b=>b.onclick=()=>arEdit(b.dataset.arEdit));
}
function arDetail(id){
 const r=arRows().find(r=>r.project.id===id);if(!r)return;
 const p=r.project,a=r.admin,link=DeskReceivables.safeLink(a.quoteUrl);
 modal(esc(p.name),`<div class="ar-dialog"><p class="modal-description">${esc(p.client||p.company||'客戶待補充')}</p><div class="ar-detail-grid"><section class="ar-detail-box"><h3>製作進度</h3><dl><dt>案件狀態</dt><dd>${esc(r.stage)}</dd><dt>任務</dt><dd>${r.done} / ${r.tasks.length} 項完成</dd><dt>交期</dt><dd>${esc(p.deadline||'未定')}</dd></dl></section><section class="ar-detail-box"><h3>報價回簽</h3><dl><dt>合作狀態</dt><dd>${arLabels.agreement[a.agreement]}</dd><dt>報價單</dt><dd>${arLabels.quoteStatus[a.quoteStatus]}</dd><dt>寄出日期</dt><dd>${esc(a.quoteSentOn||'未記錄')}</dd><dt>回簽日期</dt><dd>${esc(a.quoteSignedOn||'未記錄')}</dd></dl>${link?`<p><a class="text-btn" target="_blank" rel="noopener noreferrer" href="${esc(link)}">開啟報價文件 ${icon('external')}</a></p>`:''}</section></div>
 <section class="ar-detail-box"><h3>收款</h3><dl><dt>案件總額</dt><dd>${arMoney(r.ledger?.contractAmount??null)}</dd><dt>已收款</dt><dd>${arMoney(r.ledger?.settledAmount??null)}</dd><dt>未收餘額</dt><dd>${arMoney(r.remaining)}</dd></dl><p class="small-label">${esc(arLedgerById[DeskReceivables.billingId(p)]?.issue||arBillingNote())}</p><a class="btn small" href="${esc(DeskReceivables.billingUrl(p))}" target="_blank" rel="noopener noreferrer">前往帳單確認收款 ${icon('external')}</a></section>
 ${arLedgerById[DeskReceivables.billingId(p)]?.receipts.length?`<h3 class="modal-section-title">帳單收款紀錄</h3>${arLedgerById[DeskReceivables.billingId(p)].receipts.map(pay=>`<div class="history-row"><span>${esc(arPaymentLabel(pay))}</span><strong>${arMoney(pay.amount??null)}</strong></div>`).join('')}`:''}
 <h3 class="modal-section-title">分期請款追蹤</h3>${r.invoiceStates.map(i=>`<section class="ar-installment"><h3>${esc(i.name)}</h3><dl><dt>本期預計請款</dt><dd>${i.amount===null?'未定':arMoney(i.amount)}</dd><dt>進度</dt><dd>${i.settled?(i.received===null?'案件已結清':'本期已收足'):arLabels.invoice[i.status]}</dd><dt>對應已收</dt><dd>${i.received===null?'尚未對應':arMoney(i.received)}</dd><dt>請款寄出</dt><dd>${esc(i.sentOn||'未記錄')}</dd><dt>${arLabels.dateKind[i.dateKind]}</dt><dd>${esc(i.payOn||'未定')}</dd></dl>${i.condition?`<p class="small-label">請款條件：${esc(i.condition)}</p>`:''}${i.document?`<p class="small-label">請款文件：${esc(i.document)}</p>`:''}</section>`).join('')||'<p class="small-label">尚未建立請款期數。</p>'}
 <section class="ar-detail-box"><h3>下一步</h3><p>${esc(a.nextAction||arReminder(r))}</p><p class="small-label">追蹤日：${esc(a.followOn||'未定')}</p>${a.notes?`<p class="ar-prewrap">${esc(a.notes)}</p>`:''}</section><div class="modal-actions"><button class="btn" id="ar-production">查看製作任務</button><button class="btn primary" id="ar-edit-detail">編輯追蹤</button></div></div>`);
 $('#ar-production').onclick=()=>projectDetail(id);$('#ar-edit-detail').onclick=()=>arEdit(id);
}
function arOptions(labels,value){return Object.entries(labels).map(([v,label])=>`<option value="${v}" ${v===value?'selected':''}>${label}</option>`).join('');}
function arDate(name,label,value){return `<label class="field">${label}<input type="date" name="${name}" value="${esc(value)}"></label>`;}
function arInstallment(i,receipts=[]){return `<fieldset class="ar-installment" data-ar-installment="${esc(i.id)}"><legend>請款期款</legend><div class="form-grid"><label class="field">期款名稱<input name="name" required maxlength="80" value="${esc(i.name)}" placeholder="訂金／第二期／尾款"></label><label class="field">本期預計請款金額<input name="amount" type="number" min="0" max="1000000000000" step="0.01" value="${i.amount===null?'':i.amount}" placeholder="可留白"></label><label class="field full">請款進度<select name="status">${arOptions(arLabels.invoice,i.status)}</select></label>${arDate('sentOn','請款寄出日期',i.sentOn)}<label class="field">付款日期性質<select name="dateKind">${arOptions(arLabels.dateKind,i.dateKind)}</select></label>${arDate('payOn','付款日期',i.payOn)}<label class="field">請款條件<input name="condition" maxlength="240" value="${esc(i.condition)}" placeholder="例如：完稿確認後"></label><label class="field full">請款文件／單號<input name="document" maxlength="240" value="${esc(i.document)}" placeholder="例如：勞報單已寄出"></label></div><div class="ar-receipts"><p class="small-label">對應帳單的既有收款（不新增收款）</p>${arReceiptOptions(i,receipts)}</div><button type="button" class="text-btn ar-delete" data-ar-remove>移除此期</button></fieldset>`;}
function arReadInvoice(el){const get=k=>el.querySelector(`[name="${k}"]`).value;return {id:el.dataset.arInstallment,name:get('name').trim(),amount:get('amount')===''?null:Number(get('amount')),status:get('status'),sentOn:get('sentOn'),payOn:get('payOn'),dateKind:get('dateKind'),condition:get('condition').trim(),document:get('document').trim(),receiptIds:[...el.querySelectorAll('[data-ar-receipt]:checked')].map(x=>x.value)};}
function arEdit(id){
 const p=project(id);if(!p||p.deletedAt)return;
 const a={...DeskReceivables.defaults(),...structuredClone(p.admin||{})},receipts=arLedgerById[DeskReceivables.billingId(p)]?.receipts||[];let removed=[];
 modal('編輯案件追蹤',`<div class="ar-dialog"><p class="modal-description">${esc(p.name)}</p><form id="ar-form"><h3>報價回簽</h3><div class="form-grid"><label class="field">合作狀態<select name="agreement">${arOptions(arLabels.agreement,a.agreement)}</select></label><label class="field">報價單狀態<select name="quoteStatus">${arOptions(arLabels.quoteStatus,a.quoteStatus)}</select></label>${arDate('quoteSentOn','報價寄出日期',a.quoteSentOn)}${arDate('quoteSignedOn','報價回簽日期',a.quoteSignedOn)}<label class="field full">報價文件連結<input name="quoteUrl" type="url" maxlength="2000" value="${esc(a.quoteUrl)}" placeholder="https://…"></label></div>
 <h3 class="modal-section-title">分期請款</h3><p class="small-label">可記錄訂金、分期與尾款。金額為預計請款，不代表已收款；實際入帳請到設計接案帳單登記。</p><div id="ar-installments">${a.invoices.map(i=>arInstallment(i,receipts)).join('')}</div><button class="btn small" type="button" id="ar-add-invoice">＋ 新增一期</button><div id="ar-undo" class="ar-undo" role="status"></div>
 <h3 class="modal-section-title">下一步</h3><div class="form-grid"><label class="field full">追蹤事項<input name="nextAction" maxlength="240" value="${esc(a.nextAction)}" placeholder="例如：詢問回簽時間"></label>${arDate('followOn','下次追蹤日期',a.followOn)}<label class="field full">備註<textarea name="notes" maxlength="2000">${esc(a.notes)}</textarea></label></div><p class="ar-error" id="ar-error" role="alert"></p><div class="modal-actions"><button class="btn" type="button" id="ar-cancel">取消</button><button class="btn primary" type="submit">儲存追蹤</button></div></form></div>`);
 const form=$('#ar-form'),list=$('#ar-installments');
 function bindRemoval(){ $$('[data-ar-remove]',list).forEach(b=>b.onclick=()=>{const el=b.closest('[data-ar-installment]');removed.push({data:arReadInvoice(el),index:[...list.children].indexOf(el)});el.remove();updateUndo();}); }
 function updateUndo(){const box=$('#ar-undo');box.innerHTML=removed.length?`<button class="text-btn" type="button" id="ar-undo-button">復原上一次移除（${removed.length}）</button>`:'';if(removed.length)$('#ar-undo-button').onclick=()=>{if(list.children.length>=40)return;const entry=removed.pop(),holder=document.createElement('div');holder.innerHTML=arInstallment(entry.data,receipts);list.insertBefore(holder.firstElementChild,list.children[entry.index]||null);bindRemoval();updateUndo();};}
 $('#ar-add-invoice').onclick=()=>{if(list.children.length>=40){$('#ar-error').textContent='最多可建立 40 期請款。';return;}list.insertAdjacentHTML('beforeend',arInstallment({id:uid(),name:'',amount:null,status:'unknown',sentOn:'',payOn:'',dateKind:'unknown',condition:'',document:'',receiptIds:[]},receipts));bindRemoval();list.lastElementChild.querySelector('input').focus();};
 bindRemoval();$('#ar-cancel').onclick=closeModal;
 form.onsubmit=e=>{e.preventDefault();if(!deskUnlocked)return;try{
  const value=DeskReceivables.defaults();for(const k of Object.keys(value).filter(k=>k!=='invoices'))value[k]=form.elements.namedItem(k).value.trim();if(a.billingProjectId!==undefined)value.billingProjectId=a.billingProjectId;
  value.invoices=$$('[data-ar-installment]',form).map(arReadInvoice);
  applyProjectChange(DeskReceivables.update(state,id,value));toast('已儲存追蹤；更換裝置前請確認已同步');
 }catch(err){$('#ar-error').textContent=err.message;$('#ar-error').scrollIntoView({block:'nearest'});}};
}
function arPaymentLabel(pay){const types={monthly:'月結',deposit:'訂金',midterm:'中期',final:'尾款',cash:'現金'};let date='日期未記錄';if(pay.paymentDate&&Number.isFinite(Date.parse(pay.paymentDate)))date=new Date(pay.paymentDate).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'});return `${date}・${types[pay.paymentType]||'收款'}`;}
function arReceiptOptions(i,receipts){
 const selected=i.receiptIds||[];
 return receipts.map(pay=>`<label class="list-check"><input type="checkbox" data-ar-receipt value="${esc(pay.id)}" ${selected.includes(pay.id)?'checked':''}><span>${esc(arPaymentLabel(pay))}<small>${arMoney(pay.amount??null)}</small></span></label>`).join('')+selected.filter(id=>!receipts.some(p=>p.id===id)).map(id=>`<label class="list-check"><input type="checkbox" data-ar-receipt value="${esc(id)}" checked><span>原收款紀錄尚未讀取或已移除<small>${esc(id)}</small></span></label>`).join('')+(!receipts.length&&!selected.length?'<p class="small-label">尚無可對應的收款。請先連結帳單並重新整理。</p>':'');
}
function arLink(){
 const choices=Object.values(arLedgerById).sort((a,b)=>a.name.localeCompare(b.name,'zh-TW')),projects=state.projects.filter(p=>!p.deletedAt&&p.mappingStatus!=='internal');
 modal('連結帳單案件',`<div class="ar-dialog"><p class="modal-description">將工作台案件對應到帳單。請核對名稱與客戶；每個帳單只連結一個工作台案件。</p><form id="ar-link-form"><div class="form-grid"><label class="field full">工作台案件<select name="deskId" required><option value="">請選擇</option>${projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label class="field full">帳單案件<select name="billingId"><option value="">不連結帳單</option>${choices.map(p=>`<option value="${esc(p.projectId)}">${esc(p.name)}${p.client?' ／ '+esc(p.client):''}</option>`).join('')}</select></label></div><p class="small-label">更換連結時，會清除原本各期的收款對應；報價與請款日期仍保留。</p><p class="ar-error" id="ar-link-error" role="alert"></p><div class="modal-actions"><button type="button" class="btn" id="ar-link-cancel">取消</button><button class="btn primary">儲存連結</button></div></form></div>`);
 const form=$('#ar-link-form');form.elements.deskId.onchange=()=>{form.elements.billingId.value=DeskReceivables.billingId(project(form.elements.deskId.value)||{});};$('#ar-link-cancel').onclick=closeModal;
 form.onsubmit=e=>{e.preventDefault();if(!deskUnlocked)return;try{applyProjectChange(DeskReceivables.link(state,form.elements.deskId.value,form.elements.billingId.value));toast('已更新帳單連結');}catch(err){$('#ar-link-error').textContent=err.message;}};
}
