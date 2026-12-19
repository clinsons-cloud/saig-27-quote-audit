'use strict';
const $=id=>document.getElementById(id);
const paths={
 shield:'M12 2 3.8 5.5v6.3c0 4.4 4 8 8.2 10.2 4.2-2.2 8.2-5.8 8.2-10.2V5.5L12 2Zm-4 10 3 3 5-6',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 folder:'M3 7V4h7l2 3h9v12H3V7Zm0 4h18',
 print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zm11-2h1',
 edit:'m4 16-1 5 5-1 13-13-4-4-13 13Zm10-10 4 4',
 plus:'M12 4v16M4 12h16',minus:'M5 12h14',
 help:'M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
 undo:'M4 5v6h6M4 11a9 9 0 0 1 16 1c1 4-1 8-5 9',
 reset:'M3 4v6h6M3.5 10a9 9 0 1 1 1 7M21 20v-6h-6',
 check:'M4 13l5 5L20 6', ok:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.5 12l3 3 6-6',
 more:'M9 5l7 7-7 7',x:'m5 5 14 14M5 19 19 5',
 remove:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
 copy:'M8 8h12v13H8ZM16 8V3H3v13h5',
 audit:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16 16l6 6M6 10l3 3 5-6',
 alert:'M12 3 2 21h20L12 3Zm0 6v5m0 3v.3',
 adjust:'M4 7h7m5 0h4M4 17h4m5 0h7M11 4h5v6h-5zm-3 10h5v6H8z',
 doc:'M5 2h10l4 4v16H5Zm9 0v6h5M9 12h6m-6 4h6',
 try:'M8 3h8m-6 0v7l-6 9q0 2 2 2h12q2 0 2-2l-6-9V3M8 14h8',
 lock:'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3m-4 5v2'
};
const icon=k=>k?`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`:'';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(act,text,ico='',cls='',attr='')=>`<button type="button" class="${cls}" data-act="${act}" ${attr}>${icon(ico)}${text}</button>`;
const opts=(list,v)=>list.map(o=>{const [k,t]=Array.isArray(o)?o:[o,o];return `<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`}).join('');
const set=(id,html)=>$(id).innerHTML=html;
const val=(id,s)=>$(id).textContent=s;
const clsBad=(i,k)=>!silent&&report.issues.some(a=>a.i===i&&a.k===k)?'bad':'';
const money=n=>n===null?'—':'¥'+cash(n);
const namesTab=['报价明细','点位清单','价格表'];
let silent=false,firstUndo=0;
let state=example(),tab=0,report=audit(state),past=[],next=[],lastData=JSON.stringify(state),toastTimer,editing=null;
const changed=()=>JSON.stringify(state)!==lastData;
const pop=$('modal');
function toast(msg){
  clearTimeout(toastTimer);
  val('toast',msg);$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,2700);
}
function stamp(){
  past.push(copy(state));if(past.length>50){past.shift();if(silent)firstUndo=Math.max(0,firstUndo-1)}next=[];
}
function useState(s,msg){
  stamp();state=s;tab=0;draw();window.scrollTo(0,0);if(msg)toast(msg);
}
function undo(back=true){
  const source=back?past:next,dest=back?next:past;if(!source.length)return;
  dest.push(copy(state));state=source.pop();draw();toast(back?'已撤销上一步':'已重做');
}
function initHeader(){
  set('offline',icon('shield')+'离线运行');
  set('tools',button('help','','help','bare','aria-label="使用说明" title="使用说明"')+
   button('open','<span class="wideText">打开本地文件</span>','folder','','aria-label="打开本地文件" title="打开本工具保存的文件"')+
   button('save','<span>保存<span class="wideText">到本机</span></span>','save','','aria-label="保存到本机"')+
   button('print','<span>打印<span class="wideText">报价</span></span>','print','primary','aria-label="打印报价"'));
  set('pen',icon('edit'));
  set('safety',icon('lock')+'仅在本机计算 · 请勿上传或外传历史报价单');
}
function renderButtons(){
  document.body.classList.toggle('silent',silent);
  for(const x of document.querySelectorAll('[data-act="open"],[data-act="print"],[data-act="rename"]'))x.disabled=silent;
  set('projectTools',button('undo','撤销','undo','',past.length>(silent?firstUndo:0)?'':'disabled')+
    (next.length?button('redo','重做'):'')+(silent?button('reveal','显示核对结果','audit','primary'):button('reset','恢复示例','reset')+button('new','新建报价','plus','primary')));
  const isSample=state.name===example().name;
  set('kicker',`<span class="chip">${isSample?'虚构示例':'本地项目'}</span>${new Set(state.basis.points.map(r=>r.spot)).size} 个点位　/　${state.basis.points.length} 项应报物料${changed()?'　·　未导出':''}`);
  val('project',state.name);
}
function headline(keepRules=false){
  const {calc:c,issues}=report,q=state.quote;
  set('headline',`<div class="label">价税合计（元）<span>${c.total===null?'待补全':'按明细重算'}</span></div>
    <div id="grand" class="money ${cash(c.total).length>13?'long':''}"><small>¥</small>${cash(c.total)}</div>
    <div class="cn" id="capital">${c.total===null?'请检查报价明细和税率':c.upper}</div>`);
  const shown=k=>q[k]!==null;
  const manual=['total','tax','upper'].some(shown);
  const top=`<div class="mathTop">
     <div><label>未税合计（元）</label><b id="base" class="${cash(c.base).length>12?'long':''}">${cash(c.base)}</b></div>
     <div><label>税额（元）</label><b id="tax" class="${cash(c.tax).length>12?'long':''}">${cash(c.tax)}</b></div>
     ${button('manual',manual?'查看手填金额':'核对手填金额','doc',!silent&&issues.some(a=>['upper','total','tax'].includes(a.k))?'alert':'')}
   </div>`;
  if(keepRules){
    $('math').querySelector('.mathTop').outerHTML=top;
    $('math').querySelectorAll('[data-field]').forEach(el=>el.classList.toggle('bad',!!clsBad(-1,el.dataset.field)));
    return;
  }
  set('math',top+`<div class="rules">
     <label><span class="less">计价</span><select id="mode" class="${clsBad(-1,'mode')}" aria-label="计价方式" data-field="mode">${opts(modes,q.mode)}</select></label>
     <label>税率<input aria-label="报价税率" id="rate" data-field="rate" class="${clsBad(-1,'rate')}" inputmode="decimal" maxlength="8" value="${esc(q.rate)}">%</label>
     ${button('formula','计算明细','help','link')}</div>`);
}
function nav(){
  const b=state.basis;
  const ns=[state.quote.rows.length,b.points.length,b.prices.length];
  set('subnav',`<div class="tabs">${namesTab.map((n,i)=>button('tab',n+`<b>${ns[i]}</b>`,'',i===tab?'active':'',`data-i="${i}" aria-pressed="${i===tab}"`)).join('')}</div>`+
    (tab?(silent?'<span class="chip">依据已锁定</span>':button('basis','编辑依据','edit','small')):button('add','添加行','plus','small')));
  const banner=$('banner');banner.className='';
  let note='';
  if(tab)note=icon('lock')+'独立核对依据 · '+esc(b.mode)+' · 约定税率 '+esc(b.rate)+'%　修改报价不会改变此表';
  else if(report.calc.total===null){note=icon('alert')+'明细不完整或金额超出范围，暂不显示合计。请先修正异常。';banner.className='warn'}
  else if(['upper','tax','total'].some(k=>state.quote[k]!==null))note=icon('doc')+'已保留手填金额。页面汇总按明细重算，点击“查看手填金额”对照原文。';
  else if(!silent&&state.quote.mode!==b.mode)note=icon('alert')+'当前按不同方式解读已有单价。切换计价方式不会换算单价。';
  banner.innerHTML=note;
}
const mobile=n=>`<span class="mobileLabel">${n}</span>`;
function rowInput(r,i,k,cls=''){
  const lbl=esc((r.code||'第'+(i+1)+'行')+' '+names[k]);
  return `<input aria-label="${lbl}" title="${lbl}" maxlength="24" data-i="${i}" data-field="${k}" class="${cls} ${clsBad(i,k)}" value="${esc(r[k])}" inputmode="${k==='price'?'decimal':'numeric'}" autocomplete="off">`;
}
function makeRows(){
 const q=state.quote,b=state.basis,c=report.calc;
 let list='';
 const head=(tags,styles)=>`<div class="grid head ${styles}">${tags.map(t=>`<div>${t}</div>`).join('')}</div>`;
 if(!tab){
   list=head(['点位 / 编号','物料 / 材质','<div class="center">宽 × 高（mm）</div>','<div class="center">数量</div>','<div class="center">计价量</div>','<div class="right">单价（元）</div>','<div class="right">金额（元）</div>',''],'');
   list+=q.rows.map((r,i)=>{
     const vol=c.lines[i],attr=`data-i="${i}"`;
     const err=!silent&&report.issues.some(a=>a.i===i);
     const infoText=(str,note)=>`${esc(str)||'未填'}<small>${esc(note)}</small>`;
     const dim=r.unit==='米'&&!r.h?rowInput(r,i,'w','single'):!r.w&&!r.h&&r.unit!=='㎡'?'—':rowInput(r,i,'w')+' × '+rowInput(r,i,'h');
     return `<div class="grid data ${err?'error':''}" id="row-${i}">
       <div class="ident"><span class="rowcode">${esc(r.code)||'—'}</span><small class="tiny">${esc(r.spot)||'未填'}</small></div>
       <div class="spec">${button('line',infoText(r.title,r.material),'','twoline',attr+` title="编辑第 ${i+1} 行"`)}</div>
       <div class="measure">${mobile('宽 × 高（mm）')}<div class="dimensions">${dim}</div></div>
       <div class="qty">${mobile('数量')}${rowInput(r,i,'qty')}</div>
       <div class="vol center">${mobile('计价量')}<span class="num">${vol.unitCount}</span> <span class="dim">${esc(r.unit)}</span></div>
       <div class="charge">${mobile('单价（元）')}${rowInput(r,i,'price','price')}</div>
       <div class="sum right">${mobile('金额（元）')}${button('line',`<span class="num">${cash(vol.amount)}</span>`,'',`bare ${clsBad(i,'amount')?'badCell':''}`,attr+' title="查看行金额与手填值"')}</div>
       <div class="more">${button('line','','more','bare',attr+` aria-label="编辑 ${esc(r.code)}" title="详情、复制或删除"`)}</div>
     </div>`;
   }).join('');
   if(!q.rows.length)list+='<div class="empty">待核报价为空。可以从核对结果中补回漏项。</div>';
   set('tablefoot',`<span>点击物料名可修改、复制或删除 · 输入时自动重算</span><strong>${esc(q.mode===modes[0]?'未税':'含税')}小计　${money(c.subtotal)}</strong>`);
 }else{
   const isPts=tab===1,cols=isPts?['清单号','点位','物料','尺寸（mm）','数量','应计量']:['物料号','物料','材质','计价单位','单价（元）'];
   const kind=isPts?'point':'catalog',basisRows=isPts?report.expected.rows:b.prices;
   list=head(cols,kind)+basisRows.map((r,i)=>{
     const elements=isPts?[r.code,r.spot,r.sku+' '+r.title,r.w?(r.h?r.w+' × '+r.h:r.w):'—',r.qty,report.std.lines[i].unitCount+' '+r.unit]:[r.sku,r.title,r.material,r.unit,cash(decimal(r.price))];
     return `<div class="grid data ${kind}">${elements.map((t,j)=>`<div class="${j===0?'rowcode':''}">${mobile(cols[j])}${esc(t)}</div>`).join('')}</div>`;
   }).join('');
   set('tablefoot',`<span>${isPts?'同一点位可对应多条明细，以清单号逐条核对':'单价按物料号引用，面积按平方米、长度按米计算'}</span>${silent?'':button('sync','按依据重建报价','reset','link')}`);
 }
 set('tablearea',list);
}

function renderAudit(){
 const {calc:c,std,issues}=report, n=issues.length;
 if(silent){
   $('audit').className='panel blindPanel';
   set('audit',`<div class="auditHead"><h2 class="rowtitle">${icon('lock')}现场改单</h2><span class="chip">提示已收起</span></div>
      <div class="instructions"><b>请在报价中任意改五处</b>
      <ol><li>直接修改尺寸、数量、单价或税率</li><li>点击物料名，可删行、复制或修改行金额</li><li>点击核对手填金额，可改税额、合计或大写</li></ol>
      <p>本轮锁定独立依据。报价实时重算，结束后显示差异。</p></div>
      <div class="auditActions">${button('reveal','显示核对结果','audit','primary')}</div>`);
   set('quick',button('reveal','显示核对结果','audit'));return;
 }
 const diff=c.total===null?null:c.total-std.total;
 const compare=`<div class="diff ${n?'warn':''}">
     <div class="moneyrow"><span>依据含税总额</span><strong>${money(std.total)}</strong></div>
     <div class="moneyrow"><span>与依据相差</span><strong>${diff===null?'待核算':(diff>0n?'+':'')+money(diff)}</strong></div>
   </div>`;
 const checks=[['点位与用量',state.basis.points.length+' 条明细已逐项核对，未发现漏项'],['物料与价格','编号、材质、计价单位和单价一致'],['合计与税额',state.quote.mode+' · 税率 '+state.quote.rate+'% · 精确到分'],['人民币大写',state.quote.upper===null?'已由含税总额生成，可核对手填原文':'手填大写与重算金额一致']];
 const checked=`<div class="checks">${checks.map(([title,sub])=>`<div class="check">${icon('ok')}<div><b>${title}</b><p>${esc(sub)}</p></div></div>`).join('')}</div>`;
 const list=issues.map((a,i)=>`<div class="problem"><span class="n">${i+1}</span><div>${button('jump',esc(a.label),'','jump',`data-i="${i}" title="定位差异"`)}<p>${esc(a.desc)}</p></div>
    ${a.kind!=='review'?button('fix',({field:'修正',remove:'移除',restore:'补回'})[a.kind],'','small',`data-i="${i}" aria-label="${esc(a.label)} 处理"`):''}</div>`).join('');
 const scroll=$('problems')?.scrollTop||0;
 $('audit').className='panel'+(n?' hasErrors':'');
 set('audit',`<div class="auditHead"><h2 class="rowtitle">${icon('audit')}核对结果</h2><span class="chip ${n?'warn':''}" id="count" role="status">${icon(n?'alert':'check')}${n?n+' 处待核对':'未发现差异'}</span></div>`+
    (n?compare+`<div id="problems" class="problems">${list}</div>`:checked+compare)+
    `<div class="auditActions">${n?button('sync','按依据重建报价','reset')+'<p>点击问题名称定位。可逐项修正，或按依据重新生成。</p>':'<div class="dual">'+button('blind','现场改单','edit','primary')+button('try','演练 5 处错漏','try')+'</div><p>现场改单会先收起提示。演练会载入一份预设错漏的虚构报价。</p>'}</div>`);
 if($('problems'))$('problems').scrollTop=scroll;
 set('quick',n?button('see',n+' 处待核对','audit'):'');
}
function draw(){
 report=audit(state);renderButtons();headline();nav();makeRows();renderAudit();
}
function inlineEdit(el){
 const k=el.dataset.field, i=Number(el.dataset.i??-1),q=state.quote;
 const row=i<0?q:q.rows[i];
 if(row[k]===el.value)return;
 if(editing!==el){stamp();editing=el}
 row[k]=el.value;
 report=audit(state);
 renderButtons();renderAudit();nav();
 if(i<0){
   // 只更新汇总，保留正在编辑的光标与输入法状态。
   headline(true);
 }else{
   headline();
   const pos=$('row-'+i),vol=report.calc.lines[i];
   pos.classList.toggle('error',!silent&&report.issues.some(a=>a.i===i));
   el.classList.toggle('bad',!!clsBad(i,k));
   pos.querySelector('.vol .num').textContent=vol.unitCount;
   pos.querySelector('.sum .num').textContent=cash(vol.amount);
   pos.querySelector('.sum button').classList.toggle('badCell',!!clsBad(i,'amount'));
   $('tablefoot').querySelector('strong').textContent=(q.mode===modes[0]?'未税':'含税')+'小计　'+money(report.calc.subtotal);
 }
}
function openModal(title,html,actions='',wide=false){
 $('toast').hidden=true;
 pop.className=wide?'wide':'';
 pop.innerHTML=`<div class="dhead"><h2 id="dtitle">${esc(title)}</h2>${button('close','','x','bare','aria-label="关闭"')}</div><div class="dbody">${html}</div><div class="dfoot"><div id="err" role="alert"></div>${actions||button('close','知道了','','primary')}</div>`;
 if(!pop.open)pop.showModal();pop.scrollTop=0;
}
function closeModal(){pop.close();pop.innerHTML='';onConfirm=null;draft=null}
let onConfirm=null,draft=null;
function ask(title,content,yes,action){
 onConfirm=action;
 openModal(title,`<p>${esc(content)}</p>`,button('close','取消')+button('yes',yes,'','primary'));
}
function field(key,label,value,options={}){
 const {id=key,select,wide=false,numeric=false,limit=64,placeholder='',attr=''}=options;
 const a=`id="${esc(id)}" aria-label="${esc(label)}" ${attr}`;
 return `<label class="field ${wide?'full':''}"><span class="cap">${esc(label)}</span>${select?
    `<select ${a}>${opts(select,value)}</select>`:
    `<input ${a} maxlength="${limit}" ${numeric?'inputmode="decimal"':''} autocomplete="off" value="${esc(value)}" placeholder="${esc(placeholder)}">`}</label>`;
}
const read=id=>$(id).value.trim();
const modalError=msg=>val('err',msg);
const pair=(k,v)=>`<div class="moneyrow"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
function formula(){
 const q=state.quote,c=report.calc;
 const net=q.mode===modes[0];
 openModal('计算明细',`<p>按平方米的物料用宽 × 高 × 数量 ÷ 1,000,000。按米的物料用宽 × 数量 ÷ 1,000。其余单位按数量计，不再乘面积。尺寸均填毫米。</p>
   <div class="helpBox">${pair(net?'未税行金额小计':'含税行金额小计',money(c.subtotal))}
   ${net?pair('税额 = 未税合计 × '+q.rate+'%',money(c.tax))+pair('价税合计 = 未税合计 + 税额',money(c.total)):pair('未税合计 = 含税合计 ÷ (1 + '+q.rate+'%)',money(c.base))+pair('税额 = 含税合计 − 未税合计',money(c.tax))}
   </div><p class="hint">每行计价量 × 单价后四舍五入至分。整单使用同一税率，按行金额之和计算，税额或反算的未税合计只舍入一次。含税单价不再加税。切换方式时，数字不变，仅改变其含义。</p>
   <h3>逐行重算</h3>${q.rows.map((row,i)=>`<div class="check"><div><b>${esc(row.code+' '+row.title)}</b><p>${esc(lineFormula(row))}</p></div></div>`).join('')}`);
}
function lineFormula(r){
 const m=measure(r);
 if(m.amount===null)return '请检查尺寸、数量和单价，无法计算';
 const source=r.unit==='㎡'?r.w+' × '+r.h+' mm × '+r.qty+' ÷ 1,000,000 = ':r.unit==='米'?r.w+' mm × '+r.qty+' ÷ 1,000 = ':'';
 return source+m.unitCount+' '+r.unit+' × '+r.price+' 元/'+r.unit+' = '+money(m.amount);
}
function manual(){
 const q=state.quote,c=report.calc;
 const keys=['tax','total','upper'];
 const html=`<p class="hint">输入原单上的数值，和系统重算值独立比较。留空或清除后使用自动值。核对结果不会改变系统计算。</p>
   <div class="helpBox">${pair('重算税额',money(c.tax))}${pair('重算价税合计',money(c.total))}<div>${c.upper}</div></div>
   <div class="fields">${keys.map(k=>field(k,'原单'+names[k],q[k]??'',{id:'hand-'+k,wide:k==='upper',numeric:k!=='upper',limit:k==='upper'?128:32,placeholder:k==='upper'?'粘贴或输入人民币大写':fmt(c[k])})).join('')}</div>
   <div class="actions">${button('pasteAuto','填入当前重算值','copy','link',c.total===null?'disabled':'')}${button('clearAuto','清空手填值','','link')}</div>
   <div id="handResult" role="status"></div>`;
 openModal('核对手填金额',html,button('close','取消')+button('applyManual','应用并核对','check','primary'));
 previewManual();
}
function getHand(q){
 for(const k of ['tax','total','upper'])q[k]=read('hand-'+k)||null;
}
function previewManual(){
 if(silent){val('handResult','提示已收起，结束现场改单后查看差异。');return}
 const temp=copy(state);getHand(temp.quote);
 const {calc,issues}=audit(temp);
 let list=issues.filter(x=>['tax','total','upper'].includes(x.k));
 const used=['tax','total','upper'].filter(k=>temp.quote[k]!==null).length;
 const manualTotal=temp.quote.total,manualText=temp.quote.upper;
 const lower=manualTotal===null?null:cents(manualTotal);
 const aligned=lower!==null&&manualText!==null?normUpper(uppercase(lower))===normUpper(manualText):null;
 const comparison=aligned===null?'':`<p class="helpBox ${aligned?'':'caution'}">手填大小写${aligned?'一致':'不一致'} · 手填小写对应 ${uppercase(lower)}</p>`;
 set('handResult',comparison+(calc.total===null?'<div class="helpBox caution">请先补全报价，才能核对手填金额</div>':list.length?`<div class="helpBox caution">${list.map(x=>`<p><b>${esc(names[x.k])}不符</b> · ${esc(x.desc)}</p>`).join('')}</div>`:`<div class="helpBox">${used?used+' 项手填值与重算结果一致':'尚未手填，当前使用自动值'}</div>`));
}

let lineIndex=-1;
function rowValues(){
 return Object.fromEntries(rowFields.map(k=>[k,read('edit-'+k)||(k==='amount'?null:'')]));
}
function line(i,r){
 lineIndex=i;
 const b=state.basis;
 const pt=b.points.find(p=>!state.quote.rows.some(rr=>rr.code===p.code))||b.points[0];
 r=r??(i<0?fillRow(b,pt):state.quote.rows[i]);
 const control=(k,n=names[k],extra={})=>field(k,n,r[k],{id:'edit-'+k,...extra});
 const parts=[control('code'),control('spot'),control('sku'),control('title'),control('material'),control('unit','计价单位',{select:units}),
  control('w','宽度（mm）',{numeric:true}),control('h','高度（mm）',{numeric:true}),control('qty','数量',{numeric:true}),
  control('price','单价（元）',{numeric:true}),control('amount','手填行金额（选填）',{numeric:true,placeholder:'留空自动计算',limit:32})];
 const pick=`<label class="field full">按点位清单填入整行<select id="pickPoint">${opts([['','选择清单明细…'],...b.points.map(p=>[p.code,p.code+' · '+p.spot+' · '+fillRow(b,p).title])],'')}</select></label>`;
 openModal(i<0?'添加报价行':'修改报价行 · '+r.code,`<div class="fields third">${pick}${parts.join('')}</div><div id="lineInfo" class="helpBox"></div>
   <p class="hint">清单号用于与点位清单逐条比对。改动仅应用于报价。新增应报物料请在“编辑依据”中添加。</p>`,
   (i>=0?button('deleteLine','删除此行','remove','alert')+button('duplicate','复制一行','copy'):'')+
   button('close','取消')+button('applyLine',i<0?'添加并核对':'应用并核对','check','primary'),true);
 previewLine();
}
function previewLine(){
 const r=rowValues(),m=measure(r),manual=!silent&&r.amount!==null&&cents(r.amount)!==m.amount;
 $('lineInfo').classList.toggle('caution',m.amount===null||manual);
 val('lineInfo',lineFormula(r)+(manual?'　·　手填行金额与重算值不一致':''));
}
function commitLine(what){
 let q=state.quote,i=lineIndex;
 if(what!=='deleteLine'&&(i<0||what==='duplicate')&&q.rows.length>=300)return modalError('最多 300 条');
 stamp();
 if(what==='deleteLine')q.rows.splice(i,1);
 else if(what==='duplicate')q.rows.splice(i+1,0,rowValues());
 else if(i<0)q.rows.push(rowValues());
 else q.rows[i]=rowValues();
 closeModal();draw();toast(({deleteLine:'已删除一行，可撤销',duplicate:'已插入副本，请核实清单号'})[what]||'报价已核对');
}
function pickPoint(){
 const pt=state.basis.points.find(p=>p.code===read('pickPoint'));
 if(!pt)return;
 const row=fillRow(state.basis,pt);
 for(const k of rowFields)$('edit-'+k).value=row[k]??'';
 previewLine();
}
function editBase(fresh){
 draft=fresh?{fresh:true,name:'',basis:{mode:modes[0],rate:'6',prices:[{sku:'M01',title:'',material:'',unit:'㎡',price:''}],points:[{code:'A01',spot:'',sku:'M01',w:'',h:'',qty:'1'}]}}:{fresh:false,name:state.name,basis:copy(state.basis)};
 // 以对象引用跟随价格表编辑，避免改编号时临时重号把别的点位改走。
 draft.refs=new Map(draft.basis.points.map(p=>[p,draft.basis.prices.find(r=>r.sku===p.sku)]));
 renderEditor();
}
function baseRows(group){
 const b=draft.basis,isP=group==='prices';
 return b[group].map((r,i)=>{
   const input=(k,n=names[k],extra={})=>field(k,n,r[k],{id:'d-'+group+'-'+i+'-'+k,attr:`data-group="${group}" data-i="${i}" data-key="${k}"`,...extra});
   const list=isP?[input('sku'),input('title'),input('material'),input('unit','单位',{select:units}),input('price','单价（元）',{numeric:true})]:
    [input('code'),input('spot'),input('sku','选用物料',{select:[['','请选择'],...b.prices.map(o=>[o.sku,o.sku+' '+o.title])]}),input('w','宽 mm',{numeric:true}),input('h','高 mm',{numeric:true}),input('qty','数量',{numeric:true})];
   return `<div class="editorRow ${group}">${list.join('')}${button('delBase','','remove','bare',`aria-label="删除${isP?'物料':'点位'} ${i+1}" data-group="${group}" data-i="${i}"`)}</div>`;
 }).join('');
}
function renderEditor(){
 const b=draft.basis;
 openModal(draft.fresh?'新建报价 · 先设定核对依据':'编辑核对依据',`<p class="hint">每条清单号唯一。同一物料可用于多个点位。按面积填宽高，按米只填宽度，按件计价可省略尺寸。标价以元为单位。</p>
 <div class="helpBox">${draft.fresh?'依据和报价都只保留在当前页面。新建后可撤销，重要内容请先保存到本机。':'“仅更新依据”会保留报价原文并显示差异。“同步重建”将用新依据替换全部报价及手填值，可撤销。'}</div>
 <div class="fields third">${field('d-name','项目名称',draft.name,{placeholder:'输入项目名称'})}${field('d-mode','依据计价方式',b.mode,{select:modes})}${field('d-rate','约定税率（%）',b.rate,{numeric:true,limit:8})}</div>
 <div class="actions"><h3>1　价格表</h3>${button('addPrice','添加物料','plus','small')}</div>
 <div id="pricesEditor">${baseRows('prices')}</div>
 <div class="actions"><h3>2　点位清单</h3>${button('addPoint','添加点位明细','plus','small')}</div>
 <div id="pointsEditor">${baseRows('points')}</div>`,
 button('close','取消')+(draft.fresh?'':button('baseOnly','仅更新依据'))+button('rebuild',draft.fresh?'生成报价':'保存并同步重建','check','primary'),true);
}
function baseInput(el){
 if(el.id==='d-name')draft.name=el.value;
 if(el.id==='d-rate')draft.basis.rate=el.value;
 if(el.id==='d-mode')draft.basis.mode=el.value;
 const {group,i,key}=el.dataset;
 if(!group||!key)return;
 let row=draft.basis[group][i];
 row[key]=el.value;
 if(group==='points'&&key==='sku')draft.refs.set(row,draft.basis.prices.find(r=>r.sku===el.value));
 if(group==='prices'&&['sku','title'].includes(key)){
  if(key==='sku')draft.basis.points.forEach(p=>{if(draft.refs.get(p)===row)p.sku=row.sku});
  set('pointsEditor',baseRows('points'));
 }
}
function basisAction(action,el){
 const b=draft.basis,group=el.dataset.group||(action==='addPrice'?'prices':'points');
 const arr=b[group],isPrice=group==='prices';
 if(action==='delBase'){
  const idx=Number(el.dataset.i);
  if(isPrice&&b.points.some(p=>draft.refs.get(p)===arr[idx]))return modalError('该物料已被引用，请先修改点位清单');
  draft.refs.delete(arr[idx]);arr.splice(idx,1);
 }else{
  if(arr.length>=300)return modalError('每张表最多 300 条');
  let n=1,id;do{id=(isPrice?'M':'P')+String(n++).padStart(2,'0')}while(arr.some(r=>r[isPrice?'sku':'code']===id));
  arr.push(isPrice?{sku:id,title:'',material:'',unit:'块',price:''}:{code:id,spot:'',sku:b.prices[0]?.sku||'',w:'',h:'',qty:'1'});
  if(!isPrice)draft.refs.set(arr[arr.length-1],b.prices[0]);
 }
 modalError('');
 set(group+'Editor',baseRows(group));
 if(isPrice)set('pointsEditor',baseRows('points'));
 if(action!=='delBase')$('d-'+group+'-'+(arr.length-1)+'-'+(isPrice?'title':'spot')).focus();
}
function commitBase(sync){
 const b=copy(draft.basis),name=draft.name.trim();
 for(const row of [...b.points,...b.prices])for(const k in row)row[k]=row[k].trim();
 b.rate=b.rate.trim();
 if(!name)return modalError('请填写项目名称');
 const err=checkBasis(b);if(err)return modalError(err);
 const s={version:state.version,name,basis:b,quote:sync?fromBase(b):copy(state.quote)};
 closeModal();useState(s,sync?'已按新依据生成报价':'已更新依据，保留原报价');
}
function help(){
 openModal('核算与查错',`<h3>01　先看依据，再改报价</h3><p>点位清单和价格表独立保存。清单号对应一条应报明细，物料号关联规格、单价和计价单位。按面积、长度或件数计价，整单使用一种单价口径和一个税率。</p>
 <h3>02　试改五处</h3><p>点“现场改单”可锁定依据并收起提示，改完点“显示核对结果”。点“演练 5 处错漏”则载入预设的虚构例子。也可以在报价中改宽高、数量、单价、税率，点击物料名删行、复制或改手填行金额。点击“核对手填金额”对照税额、小写和大写。</p>
 <h3>03　核实后再修正</h3><p>点击问题名称跳到原处。只修正已确认的差异。改号会使原清单缺失，并产生一条清单外记录。一次改动可能影响多项，提示数量不等于人为改动次数。</p>
 <h3>04　保存与打印</h3><p>右上角“保存”可把当前依据及报价存为本地 JSON 文件。“打开”只识别本工具的文件。刷新不自动续存。打印可另存 PDF，未完成核对时带有待核对标记。</p>
 <div class="helpBox caution">演示数据均为虚构，6% 仅为样例。不要导入或外传历史报价。保存的文件未加密，需自行妥善保管。依据本身有误或未列明的要求，须由人确认。</div>`);
}

function printQuote(){
 const q=state.quote,c=report.calc,issues=report.issues;
 const rows=q.rows.map((r,i)=>`<tr><td>${esc(r.code)}<br>${esc(r.spot)}</td><td>${esc(r.title)} · ${esc(r.sku)}<br>${esc(r.material)}</td><td>${esc(r.h?(r.w||'—')+' × '+r.h:r.w||'—')}</td><td>${esc(r.qty)}</td><td>${c.lines[i].unitCount} ${esc(r.unit)}</td><td class="right">${esc(r.price)}</td><td class="right">${cash(c.lines[i].amount)}${r.amount!==null?'<br>手填 '+esc(r.amount):''}</td></tr>`).join('');
 set('printable',`<div class="flex printTop"><b>蜂鸟　/　物料报价单</b><span>${state.name===example().name?'虚构示例 · ':''}${new Date().toLocaleDateString('zh-CN')}　${issues.length?'待核对 · '+issues.length+' 处差异':'与当前依据一致'}</span></div>
 <h1>${esc(state.name)}</h1>
 <p class="printMeta">${esc(q.mode)}　·　税率 ${esc(q.rate)}%　·　规格单位 mm　·　金额单位 人民币元</p>
 <table><thead><tr>${['点位','物料 / 材质','宽 × 高','数量','计价量','单价','重算金额'].map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table>
 <section class="block"><p>未税合计　${money(c.base)}　　　　税额　${money(c.tax)}</p>
 <h2>价税合计　${money(c.total)}</h2><p>${c.upper}</p>
 ${['tax','total','upper'].map(k=>q[k]!==null?`<p>原单${names[k]}　${esc(q[k])}</p>`:'').join('')}
 </section>
 ${issues.length?`<h2 class="warn">需要复核 · 不作正式报价</h2><ol>${issues.map(a=>`<li>${esc(a.label)}　${esc(a.desc)}</li>`).join('')}</ol>`:''}
 <section><p>按行四舍五入至分。未税价汇总后加税，含税价先反算未税合计，再取差额为税额。</p>
 <p class="signature">编制人 __________________　　　　复核人 __________________</p></section>`);
}
function save(){
 const content=JSON.stringify(state,null,2);
 try{parseLocal(content)}catch(e){toast('存在不支持的字符或字段长度，请复查后保存');return}
 const file=new Blob([content],{type:'application/json'});
 const link=document.createElement('a');link.href=URL.createObjectURL(file);
 link.download='蜂鸟报价_'+state.name.replace(/[<>:"/\\|?*]/g,'_').slice(0,38)+'_'+Date.now()+'.json';
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 lastData=JSON.stringify(state);renderButtons();toast('已请求下载本地文件，请核实保存位置');
}
function openFile(){
 openModal('打开本地报价',`<p>仅打开本工具导出的 JSON 文件。文件在浏览器内读取，不会上传。打开后可撤销回到当前内容。</p><div class="helpBox caution">请勿选用历史报价单或真实客户资料</div>
 <input type="file" id="readFile" accept=".json,application/json" aria-label="选择报价文件"><div id="fileSummary" class="helpBox" hidden></div>`,button('close','取消')+button('load','打开报价','folder','primary','disabled id="commitFile"'));
}
async function onFile(el){
 const f=el.files[0],btn=$('commitFile');
 btn.disabled=true;draft=null;modalError('');$('fileSummary').hidden=true;
 if(!f)return;
 if(f.size>4*1024*1024)return modalError('文件过大，请选择小于 4 MB 的本地报价文件');
 try{
   const incoming=parseLocal(await f.text());
   if($('readFile')!==el||el.files[0]!==f)return;
   draft={incoming};const a=audit(incoming);
   val('fileSummary',incoming.name+' · '+incoming.quote.rows.length+' 行 · 价税合计 '+money(a.calc.total)+' · '+a.issues.length+' 处差异');
   $('fileSummary').hidden=false;btn.disabled=false;
 }catch{if($('readFile')===el&&el.files[0]===f)modalError('读取失败。请选择本工具保存的完整 JSON 文件，当前报价未改变。')}
}
function goToIssue(a){
 tab=0;draw();
 if(a.i<0&&['upper','tax','total'].includes(a.k)){manual();$('hand-'+a.k).focus();return}
 if(a.kind==='restore'){tab=1;draw();const row=$('tablearea').querySelectorAll('.point.data')[a.pos];row.scrollIntoView({block:'center'});row.classList.add('flash');return}
 const item=a.i>=0?$('row-'+a.i):$('math');
 const el=item.querySelector(`[data-field="${a.k}"]`);
 if(a.i>=0&&!el){line(a.i);if(a.k)$('edit-'+a.k).focus();return}
 item.scrollIntoView({block:'center'});item.classList.add('flash');el?.focus({preventScroll:true});
}
function dispatch(el){
 const act=el.dataset.act,i=Number(el.dataset.i),q=state.quote;
 switch(act){
 case 'close':closeModal();break;
 case 'yes':{const go=onConfirm;closeModal();go?.();break}
 case 'help':help();break;
 case 'rename':
   openModal('修改项目名称',field('projectName','项目名称',state.name),button('close','取消')+button('renameOk','确定','','primary'));$('projectName').select();break;
 case 'renameOk':
   if(!read('projectName'))return modalError('请填写名称');
   stamp();state.name=read('projectName');closeModal();draw();break;
 case 'reset':ask('恢复虚构示例？','当前依据与报价将替换为初始示例。可撤销。','恢复示例',()=>useState(example(),'已恢复虚构示例'));break;
 case 'blind':
   if(report.issues.length)return;
   silent=true;firstUndo=past.length;next=[];tab=0;draw();break;
 case 'reveal':
   silent=false;firstUndo=0;tab=0;draw();$('audit').scrollIntoView({block:'nearest'});break;
 case 'try':ask('演练 5 处错漏','将载入一份有五处变化的虚构报价。可逐项定位、修正，也可在初始报价上自行改动。','开始演练',()=>useState(disturbed(example()),'已载入演练报价'));break;
 case 'sync':ask('按依据重建整份报价？','按已确认的点位清单、价格表和约定税率重新计算。将替换当前报价及全部手填金额。','确认重建',()=>useState({...state,quote:fromBase(state.basis)},'已按依据重建'));break;
 case 'tab':tab=i;nav();makeRows();break;
 case 'see':$('audit').scrollIntoView({block:'start'});break;
 case 'formula':formula();break;
 case 'new':case 'basis':editBase(act==='new');break;
 case 'addPrice':case 'addPoint':case 'delBase':basisAction(act,el);break;
 case 'baseOnly':case 'rebuild':commitBase(act==='rebuild');break;
 case 'line':line(i);break;
 case 'add':line(-1);break;
 case 'deleteLine':case 'duplicate':case 'applyLine':commitLine(act);break;
 case 'manual':manual();break;
 case 'pasteAuto':case 'clearAuto':
   for(const k of ['tax','total','upper'])$('hand-'+k).value=act==='clearAuto'?'':k==='upper'?report.calc.upper:fmt(report.calc[k]);
   previewManual();break;
 case 'applyManual':stamp();getHand(q);closeModal();draw();toast('已更新手填金额');break;
 case 'jump':goToIssue(report.issues[i]);break;
 case 'fix':{
   let a=report.issues[i];
   if(a.kind==='restore'&&q.rows.length>=300)return toast('请先移除多余行，最多 300 行');
   stamp();repair(q,a);tab=0;draw();toast('已处理 '+a.label+'，可撤销');break;
 }
 case 'undo':undo();break;
 case 'redo':undo(false);break;
 case 'print':printQuote();window.print();break;
 case 'save':save();break;
 case 'open':openFile();break;
 case 'load':{const s=draft.incoming;closeModal();lastData=JSON.stringify(s);useState(s,'本地报价已打开');break}
 }
}
window.addEventListener('afterprint',()=>{set('printable','')});
document.addEventListener('click',e=>{
 const el=e.target.closest('button[data-act]');if(!el||el.disabled)return;
 editing=null;dispatch(el);
});
document.addEventListener('focusout',e=>{if(e.target===editing)editing=null});
document.addEventListener('input',e=>{
 const el=e.target;
 if(el.dataset.field){inlineEdit(el);return}
 if(!pop.open)return;
 if(el.id.startsWith('hand-'))previewManual();
 else if(el.id.startsWith('edit-'))previewLine();
 else if(draft?.basis)baseInput(el);
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='pickPoint')pickPoint();
 if(el.id==='readFile')onFile(el);
 if(el.tagName==='SELECT'&&el.dataset.field)inlineEdit(el);
 if(el.tagName==='SELECT'&&draft?.basis)baseInput(el);
});
document.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.key==='Enter'&&e.target.dataset.field){e.preventDefault();e.target.blur()}
 if(e.key==='Enter'&&e.target.id==='projectName'){e.preventDefault();pop.querySelector('[data-act="renameOk"]').click()}
});
pop.addEventListener('cancel',e=>{e.preventDefault();closeModal()});
window.addEventListener('beforeprint',printQuote);
window.addEventListener('beforeunload',e=>{if(changed()){e.preventDefault();e.returnValue=''}});
initHeader();draw();

