const fs=require('fs'),vm=require('vm'),assert=require('assert');
const path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function saveDetails'));
const elements=new Map(),requests=[]; let ok=true;
function element(id){if(!elements.has(id))elements.set(id,{id,value:'',textContent:'',disabled:false,checked:true,dataset:{},attributes:{},listeners:{},classList:{add(){},remove(){},toggle(){return false}},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,v){this.listeners[k]=v},querySelector(){return element('child')},closest(){return this}});return elements.get(id)}
const checks=[element('check1'),element('check2'),element('check3')];
checks.forEach((check,i)=>{check.checked=false;check.parentElement={querySelector(){return element('status'+i)}};check.closest=()=>element('row'+i)});
['youtubeLink','instagramLink','whatsappLink'].forEach((id,i)=>{element(id).closest=()=>({querySelector(){return checks[i]}})});
const context=vm.createContext({document:{getElementById:element,querySelectorAll(s){return s==='.social-check'?checks:[]},querySelector(){return null},body:element('body')},window:{scrollTo(){},ONLINEBERRY_API_BASE:'https://example.test'},sessionStorage:{getItem(){return null},setItem(){}},crypto:{randomUUID(){return 'test-flow'}},fetch:async(url,options)=>{requests.push(JSON.parse(options.body));return {ok}},alert(m){throw Error(m)},console,Promise,setTimeout,clearTimeout});
vm.runInContext(script,context);
(async()=>{
 await vm.runInContext('trackingQueue',context);
 element('youtubeLink').listeners.click();
 assert.equal(checks[0].checked,true);assert.equal(checks[1].checked,false);assert.equal(checks[2].checked,false);
 element('instagramLink').listeners.click();assert.equal(checks[1].checked,true);assert.equal(checks[2].checked,false);
 element('whatsappLink').listeners.click();assert.equal(checks[2].checked,true);
 await vm.runInContext('trackingQueue',context);
 element('motionToggle').listeners.click();
 assert.equal(element('motionToggle').attributes['aria-pressed'],'true');
 element('name').value='Asha Test';element('city').value='Pune';element('phone').value='+91 9000000000';
 await vm.runInContext('saveDetails()',context);
 assert(requests.some(x=>x.name==='Asha Test'&&x.city==='Pune'&&x.phone==='+91 9000000000'&&x.current_step==='platform'));
 for(const platform of ['amazon','flipkart','meesho','course','playlist']){
  vm.runInContext("pickPlatform({dataset:{platform:'"+platform+"'},classList:{add(){}}})",context);
  const topics=vm.runInContext('DATA[platform].items.map(x=>x[0])',context);
  for(const topic of topics){
   vm.runInContext("pickTopic('"+topic+"')",context);
   await vm.runInContext('trackingQueue',context);
   const last=requests.at(-1);assert.equal(last.platform,platform);assert.equal(last.topic,topic);assert.equal(last.name,'Asha Test');
  }
 }
 ok=false;await vm.runInContext('saveDetails()',context);
 assert(element('detailsStatus').textContent.includes('could not be saved'));
 console.log('PASS: name/city submission, five platform selections, topic tracking, and failed-save feedback');
})().catch(e=>{console.error(e);process.exitCode=1});
