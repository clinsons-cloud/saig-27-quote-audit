
'use strict'
// 金额用整数分，尺寸用整数毫米，百分数按万分之一保存。空字段与 0 分开处理。
const units=['㎡','块','张','套','个','台','项','组','米','人次','天'];
const modes=['未税单价','含税单价'];
const copy=x=>JSON.parse(JSON.stringify(x));
const clean=t=>String(t).trim().normalize('NFKC').replace(/，/g,',');
function decimal(x,places=2,limit=9,allowZero=true) {
  if(typeof x!=='string')return null;
  let t=clean(x);
  if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t))t=t.replaceAll(',','');
  if(!/^\d+(?:\.\d+)?$/.test(t))return null;
  const [a,b='']=t.split('.');
  if(a.length>limit||b.length>places)return null;
  const n=BigInt(a+b.padEnd(places,'0'));
  return !allowZero&&n===0n?null:n;
}
const sizeMM=x=>decimal(x,0,6,false), count=x=>decimal(x,0,6,false);
const percent=x=>{const n=decimal(x,2,3);return n!==null&&n<=10000n?n:null};
const cents=x=>decimal(x,2,16);
const roundDiv=(n,d)=>(n+d/2n)/d;
function fmt(n,places=2){
  if(n==null)return '—';
  const str=(n<0n?-n:n).toString().padStart(places+1,'0');
  return (n<0n?'-':'')+(places?str.slice(0,-places)+'.'+str.slice(-places):str);
}
const cash=n=>fmt(n).replace(/\B(?=(\d{3})+\.)/g,',');
const short=(n,d)=>fmt(n,d).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
const MAX=10n**18n;
// 金额以四位为一组处理；零只在跨空组或组内断位时补入。
function uppercase(n){
  if(n==null||n<0n||n>=MAX)return '—';
  const num='零壹贰叁肆伍陆柒捌玖', weight=['','拾','佰','仟'], group=['','万','亿','兆'];
  const yuan=String(n/100n), j=Number(n/10n%10n), f=Number(n%10n);
  let out='',zero=false;
  for(let i=0;i<yuan.length;i++){
    const digit=Number(yuan[i]),pos=yuan.length-i-1;
    if(digit===0){zero=!!out;continue}
    if(zero&&(pos%4!==3||/0000$/.test(yuan.slice(0,i))))out+='零';
    zero=false;
    out+=num[digit]+weight[pos%4];
    if(pos%4===0||/^0+$/.test(yuan.slice(i+1,i+1+pos%4)))out+=group[Math.floor(pos/4)];
  }
  out='人民币'+(out||'零')+'元';
  if(!j&&!f)return out+'整';
  if(j)out+=num[j]+'角';
  if(f)out+=(!j&&n>=100n?'零':'')+num[f]+'分';
  return out;
}
function normUpper(str){
  return clean(str).replace(/⻆/g,'角').replace(/⺠/g,'民').replace(/\s+/g,'').replace(/^人民币/,'').replace(/[圆圓]/g,'元').replace(/正$/,'整').replace(/角整$/,'角').replace(/元零([壹贰叁肆伍陆柒捌玖]分)$/,'元$1');
}
function measure(row){
  let q=count(row.qty), p=decimal(row.price), w=sizeMM(row.w),h=sizeMM(row.h);
  const area=row.unit==='㎡', length=row.unit==='米';
  let factor=area? (w&&h?w*h:null):length?w:1n, denom=area?1000000n:length?1000n:1n;
  const valid=units.includes(row.unit)&&!!q&&!!factor;
  const volume=valid?q*factor:null;
  const unitCount=!valid?'—':area?short(volume,6):length?short(volume,3):String(q);
  const sum=valid&&p!==null?roundDiv(volume*p,denom):null;
  return {unitCount,amount:sum!==null&&sum<MAX?sum:null};
}
function totals(doc){
  const lines=doc.rows.map(measure), rate=percent(doc.rate), mode=doc.mode;
  const empty={lines,base:null,tax:null,total:null,subtotal:null,upper:'—'};
  if(!lines.length||lines.some(m=>m.amount===null))return empty;
  const subtotal=lines.reduce((v,m)=>v+m.amount,0n);
  if(subtotal>=MAX)return empty;
  if(rate===null||!modes.includes(mode))return {...empty,subtotal};
  const base=mode===modes[1]?roundDiv(subtotal*10000n,10000n+rate):subtotal;
  const tax=mode===modes[1]?subtotal-base:roundDiv(base*rate,10000n);
  const total=base+tax;
  if(total>=MAX)return empty;
  return {lines,base,tax,total,subtotal,upper:uppercase(total)};
}
const priceFields=['sku','title','material','unit','price'];
const pointFields=['code','spot','sku','w','h','qty'];
const rowFields=[...new Set([...pointFields,...priceFields]),'amount'];
const names={code:'清单号',spot:'点位',sku:'物料号',w:'宽度',h:'高度',qty:'数量',price:'单价',title:'物料',material:'材质',unit:'单位',amount:'行金额',mode:'计价方式',rate:'税率',tax:'税额',total:'价税合计',upper:'大写金额'};
const fillRow=(b,pt)=>({...pt,...b.prices.find(v=>v.sku===pt.sku),amount:null});
function fromBase(b){
  return {mode:b.mode,rate:b.rate,rows:b.points.map(p=>fillRow(b,p)),tax:null,total:null,upper:null};
}
function example(){
  const prices=[
    ['M01','主视觉喷绘','户外刀刮布','㎡','68.00'],
    ['M02','迎宾立牌','覆膜 KT 板','块','85.00'],
    ['M03','签到台贴','哑膜背胶','㎡','42.50'],
    ['M04','导向牌','PVC 板','块','56.80'],
    ['M05','舞台背景','桁架含画面','㎡','126.00'],
    ['M06','舞台地毯','针刺地毯','㎡','18.60'],
    ['M07','摊位楣板','双面写真板','块','36.00'],
    ['M08','灯串','暖白灯带','米','12.50'],
    ['M09','运输搭建','往返含拆除','项','860.00']
  ].map(([sku,title,material,unit,price])=>({sku,title,material,unit,price}));
  const points=[
    ['A01','主入口','M01',6000,1200,1],
    ['A02','主入口','M02',800,1800,2],
    ['B01','签到区','M03',2400,850,2],
    ['B02','签到区','M04',600,900,4],
    ['C01','主舞台','M05',8000,3500,1],
    ['C02','主舞台','M06',8000,4000,1],
    ['D01','市集区','M07',1600,350,12],
    ['D02','市集区','M08',12500,0,4],
    ['E01','全场','M09',0,0,1]
  ].map(([code,spot,sku,w,h,qty])=>({code,spot,sku,w:w?String(w):'',h:h?String(h):'',qty:String(qty)}));
  const basis={prices,points,mode:modes[0],rate:'6'};
  return {version:'FN27/1',name:'汉口老街 · 文创市集开幕活动',basis,quote:fromBase(basis)};
}
function validSize(k,r){
  if(r[k].trim())return sizeMM(r[k])!==null;
  return r.unit!=='㎡'&&(k!=='w'||r.unit!=='米');
}
function checkBasis(b){
  if(b.rate.length>8)return '税率字段过长';
  if(percent(b.rate)===null||!modes.includes(b.mode))return '税率须在 0 到 100 之间，最多两位小数';
  if(!b.prices.length||!b.points.length)return '至少需要一项物料和一条点位明细';
  if(b.prices.length>300||b.points.length>300)return '每张依据表最多 300 行';
  let ids=new Set(),codes=new Set();
  for(const [i,p] of b.prices.entries()){
    const t='价格表第 '+(i+1)+' 行';
    if(!p.sku.trim()||!p.title.trim()||!p.material.trim()||!units.includes(p.unit))return t+'请补齐编号、物料、材质和单位';
    if(ids.has(clean(p.sku).toUpperCase()))return t+'物料号重复';
    ids.add(clean(p.sku).toUpperCase());
    if(decimal(p.price)===null)return t+'单价须为非负数，最多 9 位整数、2 位小数';
  }
  for(const [i,pt] of b.points.entries()){
    const t='点位表第 '+(i+1)+' 行';
    if(!pt.code.trim()||!pt.spot.trim())return t+'须填写清单号和点位';
    if(codes.has(clean(pt.code).toUpperCase()))return t+'清单号重复';
    codes.add(clean(pt.code).toUpperCase());
    const row=fillRow(b,pt);
    if(!row.unit)return t+'须选择价格表中的物料';
    if(!count(pt.qty))return t+'数量须为正整数，最多 6 位';
    if(!validSize('w',row)||!validSize('h',row))return t+'请检查宽高，尺寸为正整数毫米，最多 6 位';
  }
  if(totals(fromBase(b)).total===null)return '金额过大，请把总额控制在 16 位整数内';
  return '';
}
function audit(s){
  const b=s.basis,q=s.quote, expected=fromBase(b), std=totals(expected), calc=totals(q);
  const issues=[],seen=new Set(),matched=new Map(),original=new Map(expected.rows.map(r=>[r.code,r]));
  const show=(k,x)=>x===''?'未填':x+({rate:'%',w:' mm',h:' mm',price:' 元',amount:' 元',tax:' 元',total:' 元'}[k]||'');
  function addFixed(target,k,current,wanted,group,i=-1,auto=false){
    const label=target+' · '+names[k];
    issues.push({group,label,desc:'当前 '+show(k,current)+'，'+(auto?'重算 ':'应为 ')+show(k,wanted),kind:'field',i,k,value:auto?null:wanted});
  }
  // 同号多行优先保留与原始点位最相符的一行，避免错报后续行
  function distance(row,ref){return rowFields.filter(k=>k!=='amount'&&row[k]!==ref[k]).length}
  q.rows.forEach((r,i)=>{
    const ref=original.get(r.code),old=matched.get(r.code);
    if(ref&&(old===undefined||distance(r,ref)<distance(q.rows[old],ref)))matched.set(r.code,i);
  });
  q.rows.forEach((r,i)=>{
    const ref=original.get(r.code),target=(r.code||'第 '+(i+1)+' 行')+' '+(r.title||'未填物料');
    if(!ref||matched.get(r.code)!==i){
      const dupe=!!ref||seen.has(r.code);
      issues.push({group:'point',label:target+' · '+(dupe?'重复报价':'清单外项目'),desc:'第 '+(i+1)+' 行，'+(dupe?'同一清单号出现多次':'依据中没有此清单号')+'，请核实是否移除',kind:'remove',i});
    }else{
      for(const k of rowFields){
        if(k==='amount'||k==='code')continue;
        const numeric=k==='price'?decimal:['w','h','qty'].includes(k)?sizeMM:null;
        const equal=numeric?((ref[k]===''&&r[k]==='')||(numeric(r[k])!==null&&numeric(r[k])===numeric(ref[k]))):r[k].trim()===ref[k].trim();
        if(!equal)addFixed(target,k,r[k],ref[k],priceFields.includes(k)?'price':'point',i);
      }
    }
    seen.add(r.code);
    const v=calc.lines[i].amount;
    if(r.amount!==null&&v!==null&&cents(r.amount)!==v)addFixed(target,'amount',r.amount,fmt(v),'money',i,true);
  });
  expected.rows.forEach((r,i)=>{
    if(!matched.has(r.code))issues.push({group:'point',label:r.code+' '+r.title+' · 漏项',desc:r.spot+' 缺少 '+r.sku+' '+r.title+'，应有 '+r.qty+' '+(['㎡','米'].includes(r.unit)?'件':r.unit),kind:'restore',row:r,pos:i,i:-1});
  });
  if(q.mode!==b.mode)addFixed('整单','mode',q.mode,b.mode,'money');
  if(percent(q.rate)===null||percent(q.rate)!==percent(b.rate))addFixed('整单','rate',q.rate,b.rate,'money');
  if(calc.total!==null){
    for(const k of ['tax','total'])if(q[k]!==null&&cents(q[k])!==calc[k])addFixed('手填',k,q[k],fmt(calc[k]),'money',-1,true);
    if(q.upper!==null&&normUpper(q.upper)!==normUpper(calc.upper))addFixed('手填','upper',q.upper,calc.upper,'upper',-1,true);
  }
  if(calc.total===null&&!issues.length)issues.push({group:'money',label:'无法计算',desc:'检查数值范围和明细',kind:'review',i:-1});
  return {expected,std,calc,issues};
}
function repair(q,issue){
  if(issue.kind==='field')(issue.i<0?q:q.rows[issue.i])[issue.k]=issue.value;
  if(issue.kind==='remove')q.rows.splice(issue.i,1);
  if(issue.kind==='restore')q.rows.splice(issue.pos,0,copy(issue.row));
}
function disturbed(s){
  const v=copy(s);const q=v.quote=fromBase(v.basis);
  q.rows[0].w='6500';q.rows[2].qty='3';q.rows[4].price='162.00';
  q.rows.splice(1,1);q.rate='9';
  return v;
}
// 严格限定本工具自有格式。导入时只复制固定字段，不加载 HTML、附件或远程地址。
function parseLocal(raw){
  const doc=JSON.parse(raw),fail=()=>{throw Error('请选择本工具保存的完整 FN27 文件')};
  const str=(x,n=64)=>{if(typeof x!=='string'||x.length>n||/[\x00-\x1f]/.test(x))fail();return x};
  const fields=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,k==='amount'&&obj[k]===null?null:str(obj[k],k==='amount'?32:64)]));
  const array=(a,keys)=>{if(!Array.isArray(a)||a.length>300)fail();return a.map(row=>fields(row,keys))};
  if(doc?.version!=='FN27/1'||!doc.basis||!doc.quote)fail();
  const b=doc.basis,q=doc.quote;
  const basis={prices:array(b.prices,priceFields),points:array(b.points,pointFields),...fields(b,['mode','rate'])};
  let problem=checkBasis(basis);
  if(problem)throw Error(problem);
  const quote={rows:array(q.rows,rowFields),...fields(q,['mode','rate'])};
  if(quote.rate.length>8)fail();
  if(!modes.includes(quote.mode)||quote.rows.some(r=>!units.includes(r.unit)))fail();
  for(const k of ['tax','total','upper'])quote[k]=q[k]===null?null:str(q[k],k==='upper'?128:32);
  const name=str(doc.name);
  if(!name.trim())fail();
  return {version:doc.version,name,basis,quote};
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseLocal, example, audit, fillRow, fmt, totals, uppercase, disturbed };
}
