'use strict';
const $=id=>document.getElementById(id), put=(id,v)=>$(id).textContent=v;
const paths={
 brand:'M4 8L12 4L20 8L12 12Z M4 12L12 16L20 12 M4 16L12 20L20 16',
 layers:'M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12 M2 17L12 22L22 17',
 wifi:'M2 8Q12 0 22 8M5 12Q12 6 19 12M8 16Q12 12 16 16M12 20h.1',
 download:'M12 3V15M7 10L12 15L17 10M4 15V20H20V15',
 weight:'M5 8H19L22 21H2ZM12 8a3 3 0 1 1 .01 0M9 14h6',
 distance:'M3 3v18M21 3v18M6 12h12M10 8l-4 4 4 4M14 8l4 4-4 4',
 lid:'M4 6H20M9 6V3H15V6M6 9L7 21H17L18 9M10 10v7M14 10v7',
 tilt:'M8 4L17 7L13 20L4 17ZM3 7L2 12M20 10L18 17M21 17L22 13'
};
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[e.dataset.icon]+'"/></svg>');
const topic='dustbin/data/', cmd='dustbin/cmd/threshold';
const fields=['fill','kg','cm','open','tilt','full','limit','led','raw','zero','factor'];
const colors={green:'#0ba879',yellow:'#edaf14',purple:'#934ada',blue:'#205ee5',red:'#de4139'};
const unit=(v,u)=>v==null?'—':v+u;
const clock=t=>new Date(t).toLocaleTimeString('en-GB');
const date=t=>new Date(t).toLocaleDateString('en-GB')+' '+clock(t);
const alerts=r=>[r.full&&'Bin full',r.tilt&&'Tilt detected',r.cm==null&&'Distance unavailable',r.kg==null&&'Scale unavailable'].filter(Boolean).join(' · ');
let demo=true, client=null, last=null, records=[], key='', error='', pending=null, page=0, field='fill', points=[], memory=false;
const maxRows=18000;
function read(key){try{return localStorage.getItem(key)||''}catch{return ''}}
function save(key,value){try{localStorage.setItem(key,value)}catch{memory=true}}
function valid(r){
 return r && fields.every(k=>Object.hasOwn(r,k)) && Object.hasOwn(colors,r.led) && typeof r.led==='string'
 && ['open','full','tilt'].every(k=>[0,1].includes(r[k]))
 && Number.isInteger(r.limit)&&r.limit>=10&&r.limit<=100
 && (r.fill===null||(Number.isFinite(r.fill)&&r.fill>=0&&r.fill<=100))
 && ['kg','raw','cm'].every(k=>r[k]===null||Number.isFinite(r[k]))
 && Number.isFinite(r.zero)&&Number.isFinite(r.factor);
}
function record(r){
 last={t:Date.now()};
 for(const k of fields) last[k]=r[k];
 records.push(last);
 if(records.length>maxRows)records.shift();
 if(!demo){
   // Save compact rows to keep local storage small.
   save(key,JSON.stringify(records.map(a=>[a.t,...fields.map(k=>a[k])])));
   error='';
 }
 if(pending&&last.limit===pending.v){pending=null;put('response','Threshold confirmed at '+last.limit+'%.')}
 drawAll();
}
function restore(){
 try{return JSON.parse(read(key)||'[]').map(([t,...a])=>Object.fromEntries([['t',t],...fields.map((k,i)=>[k,a[i]])])).filter(r=>valid(r)&&Number.isFinite(r.t)).slice(-maxRows)}
 catch{return []}
}
function simulated(fill,limit,full){
 const kg=+(fill*.0275).toFixed(3);
 return {fill,kg,cm:30-fill*.25,open:0,tilt:0,full:+full,limit,led:full?'red':'green',raw:Math.round(kg*420500+5270),zero:5270,factor:420.5};
}
function reset(){
 const old=client;client=null;if(old)old.end(true);
 last=null;pending=null;error='';memory=false;page=0;records=[];
 put('response','');$('value').value=90;$('filter').value='';$('pass').value='';
}
function runDemo(){
 reset();demo=true;
 const values=[21,21,23,24,24,30,31,30,32,33,38,40,40,39,42,43,46,46,51,52,51,52,53,57,59,60,60,65,66,65,68];
 records=values.map((v,i)=>({...simulated(v,90,false),t:Date.now()-(30-i)*29000}));
 last=records.at(-1);drawAll();
}
$('demo').onclick=()=>{$('dialog').close();runDemo()};
$('connect').onclick=()=>{put('notice',error);$('dialog').showModal()};
$('close').onclick=()=>$('dialog').close();
$('dialog').onclose=()=>{$('pass').value=''};
$('host').value=read('binwise-host');
$('login').onsubmit=e=>{
 e.preventDefault();
 const host=$('host').value.trim().toLowerCase();
 if(!/^[a-z0-9.-]+\.(emqxsl\.com|emqx\.cloud|emqx\.com)$/.test(host)||host.includes('..'))return put('notice','Enter the EMQX Serverless hostname without a port or https://');
 if(!window.mqtt)return put('notice','Missing vendor/mqtt.min.js. Extract the entire ZIP first.');
 const password=$('pass').value, username=$('user').value.trim();
 reset();demo=false;key='binwise-v1:'+host;save('binwise-host',host);
 records=restore();$('dialog').close();error='Connecting to EMQX…';drawAll();
 try{
 const c=client=mqtt.connect('wss://'+host+':8084/mqtt',{username,password,clientId:'binweb_'+Math.random().toString(36).slice(2,12),clean:true,protocolVersion:4,reconnectPeriod:5000,connectTimeout:12000,resubscribe:false});
 const fail=msg=>{if(client===c){error=msg;last=null;drawAll()}};
 c.on('connect',()=>{
   if(client!==c)return;
   fail('MQTT connected. Waiting for ESP32 readings…');
   c.subscribe(['sensors','status','alert'].map(k=>topic+k),{qos:0},(err,grants)=>{
     if(err||!grants||grants.some(g=>g.qos===128))fail('Subscription refused. Check dashboard permissions.');
   });
 });
 c.on('error',()=>fail('MQTT error. Check the broker address and credentials.'));
 c.on('close',()=>fail('MQTT disconnected. Check network and credentials. Retrying…'));
 c.on('message',(name,data,packet)=>{
   if(client!==c)return;
   if(name===topic+'status'&&data.toString()==='offline'){fail('ESP32 is offline. Waiting for new readings.');return}
   // Sensor frames carry the current alarms. Ignore old retained alerts.
   if(name!==topic+'sensors'||packet.retain||data.length>1500)return;
   try{
    const r=JSON.parse(data.toString());
    if(!valid(r))throw Error();
    if(!last&&!pending)$('value').value=r.limit;
    record(r);
   }catch{fail('Invalid sensor payload. Check the firmware.')}
 });
 }catch{error='Could not open MQTT. Check the hostname.';drawAll()}
};
$('setLimit').onsubmit=e=>{
 e.preventDefault();
 const v=+$('value').value;
 if(!last||pending||!Number.isInteger(v)||v<10||v>100)return;
 if(demo){
   record(simulated(last.fill,v,last.fill>=v||(last.full&&last.fill>v-5)));
   put('response','Demo only. No command sent.');return;
 }
 if(!client?.connected)return;
 pending={v,until:Date.now()+15000};put('response','Waiting for ESP32 confirmation…');$('apply').disabled=true;
 client.publish(cmd,String(v),{qos:0,retain:false});
};
function metric(k,u){
 put(k,last?.[k]??'—');
 if(last?.[k]!=null){let s=document.createElement('span');s.textContent=' '+u;$(k).append(s)}
}
function drawAll(){
 const r=last, warning=r?alerts(r):error;
 put('mode',demo?'Demo data':r?'Live':'Offline');$('mode').classList.toggle('live',!demo&&!!r);
 put('connection',demo?'Connect MQTT':client?.connected?'MQTT connected':'MQTT settings');
 put('stamp',r?'Updated '+clock(r.t):'No live reading');
 $('banner').hidden=!warning;put('banner',warning);
 put('fill',r?.fill??'—');put('limit',unit(r?.limit,'%'));
 put('condition',!r?'Unavailable':r.full?'Full':warning?'Check sensors':'Normal');
 $('condition').classList.toggle('warn',!!warning);
 $('fluid').style.transform='translateY('+(198-1.54*(r?.fill??0))+'px)';
 $('fluid').style.visibility=r?.fill?'visible':'hidden';
 $('cover').style.transform=r?.open?'translateY(-14px)':'none';
 $('mark').setAttribute('transform','translate(0 '+(198-1.54*(r?.limit??90))+')');$('mark').style.visibility=r?'visible':'hidden';
 metric('kg','kg');metric('cm','cm');
 put('lid',r?r.open?'Open':'Closed':'—');put('tilt',r?r.tilt?'Detected':'Clear':'—');
 put('led',r?r.led[0].toUpperCase()+r.led.slice(1):'—');$('dot').style.background=colors[r?.led]||'#ccc';
 put('alarm',r?r.tilt||r.full?'Pulsing':'Off':'—');
 put('calibration',r?'Raw ADC: '+(r.raw??'—')+'   ·   Tare: '+r.zero+'   ·   Factor: '+r.factor+' counts/g':'No reading available.');
 $('apply').disabled=!r||!!pending;
 if(!$('response').textContent)put('response',demo?'Simulated controls only.':'10–100% · Resets to 90% on reboot.');
 put('storage',demo?'Simulation · No live data':memory?'Storage full or blocked · Session only':'Saved in this browser · Up to 18,000 readings');
 $('export').disabled=!records.length;
 if($('home').hidden) table();else chart();
}
function table(){
 const a=records.filter(r=>!$('filter').value||alerts(r)).reverse();
 const total=Math.max(1,Math.ceil(a.length/12));page=Math.min(total-1,page);
 put('scope',demo?'Simulated readings only.':'Readings received in this browser while connected. Export CSV includes all stored readings.');
 $('rows').replaceChildren();
 for(const r of a.slice(page*12,page*12+12)){
  const tr=$('rows').insertRow();
  for(const v of [date(r.t),unit(r.fill,'%'),unit(r.kg,' kg'),unit(r.cm,' cm'),r.open?'Open':'Closed',r.limit+'%',alerts(r)||'Normal'])tr.insertCell().textContent=v;
 }
 put('page',a.length?(page+1)+' / '+total:'No readings');$('prev').disabled=!page;$('next').disabled=page>=total-1;
}
$('filter').onchange=()=>{page=0;table()};
$('prev').onclick=()=>{page--;table()};
$('next').onclick=()=>{page++;table()};
for(const id of ['overview','history'])$(id).onclick=()=>{
 const hist=id==='history';$('overview').classList.toggle('active',!hist);$('history').classList.toggle('active',hist);
 $('home').hidden=hist;$('log').hidden=!hist;put('heading',hist?'History':'Smart Dustbin');drawAll();
};
$('export').onclick=()=>{
 const source=demo?'demo':'esp32';
 const csv=[['source','timestamp_utc',...fields],...records.map(r=>[source,new Date(r.t).toISOString(),...fields.map(k=>r[k])])].map(a=>a.join(',')).join('\r\n');
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.download='Binwise-'+source+'-'+Date.now()+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
};
function chart(){
 if($('home').hidden)return;
 const canvas=$('plot'),w=canvas.clientWidth,h=canvas.clientHeight,d=window.devicePixelRatio||1;
 canvas.width=w*d;canvas.height=h*d;
 const p=canvas.getContext('2d');p.scale(d,d);p.font='12px Arial';p.fillStyle='#697890';
 const end=Date.now(),start=end-Number($('range').value)*1000;
 const a=records.filter(r=>r.t>=start&&r.t<=end);
 const fill=field==='fill',max=fill?100:Math.max(1,Math.ceil(Math.max(...a.map(r=>Math.abs(r.kg||0)))*2)/2);
 const min=fill?0:Math.min(0,Math.floor(Math.min(...a.map(r=>r.kg||0))));
 const left=fill?43:55,right=w-22,base=h-28;
 const x=t=>left+(right-left)*(t-start)/(end-start),y=v=>base-(base-10)*(v-min)/(max-min);
 put('samples',a.length+' readings · '+(fill?'%':'kg'));
 for(let i=0;i<=4;i++){
  let v=min+i*(max-min)/4;
  p.fillText(+(v.toFixed(2))+(fill?'%':''),1,y(v)+4);
  p.strokeStyle='#e5eaf2';p.beginPath();p.moveTo(left,y(v));p.lineTo(right,y(v));p.stroke();
 }
 p.textAlign='center';
 const ticks=w<430?3:5;
 for(let i=0;i<=ticks;i++){
  let t=start+(end-start)*i/ticks;p.fillText(clock(t).slice(0,5),x(t),h-5);
 }
 points=[];let segment=[];
 const gradient=p.createLinearGradient(0,0,0,base);gradient.addColorStop(0,'#3f79ff52');gradient.addColorStop(1,'#3f79ff04');
 function stroke(){
  if(!segment.length)return;
  p.beginPath();for(const q of segment)p.lineTo(q.x,q.y);
  p.strokeStyle='#2a62ed';p.lineWidth=2.5;p.lineJoin='round';p.stroke();
  const last=segment.at(-1);p.lineTo(last.x,base);p.lineTo(segment[0].x,base);p.closePath();p.fillStyle=gradient;p.fill();
  p.beginPath();p.arc(last.x,last.y,4,0,Math.PI*2);p.fillStyle='#2459dd';p.fill();segment=[];
 }
 for(const r of a){
  if(r[field]==null||segment.length&&r.t-segment.at(-1).t>(demo?35000:16000))stroke();
  if(r[field]!=null){let q={x:x(r.t),y:y(r[field]),v:r[field],t:r.t};points.push(q);segment.push(q)}
 }
 stroke();$('tip').hidden=true;
 if(!points.length){p.fillStyle='#61718a';p.fillText('No readings in this range',w/2,base/2)}
}
$('plot').onpointermove=e=>{
 if(!points.length)return;
 const q=points.reduce((a,b)=>Math.abs(b.x-e.offsetX)<Math.abs(a.x-e.offsetX)?b:a);
 put('tip',clock(q.t)+' · '+q.v+(field==='fill'?'%':' kg'));$('tip').hidden=false;
 $('tip').style.left=Math.max(0,Math.min(q.x-50,$('plot').clientWidth-$('tip').offsetWidth))+'px';
};
$('plot').onpointerleave=()=>$('tip').hidden=true;
function switchField(k){field=k;$('byFill').classList.toggle('active',k==='fill');$('byKg').classList.toggle('active',k==='kg');chart()}
$('byFill').onclick=()=>switchField('fill');$('byKg').onclick=()=>switchField('kg');
$('range').onchange=chart;window.addEventListener('resize',chart);
setInterval(()=>{
 if(demo)return;
 if(last&&Date.now()-last.t>16000){last=null;error='ESP32 readings stopped. Check the device and Wi-Fi.';drawAll()}
 if(pending&&Date.now()>pending.until){pending=null;put('response','No confirmation. Check the ESP32.');drawAll()}
},1000);
runDemo();
requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.add('animate')));
