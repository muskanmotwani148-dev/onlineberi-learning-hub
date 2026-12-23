const resourceSearch=document.getElementById('resourceSearch'),resourcePlatform=document.getElementById('resourcePlatform');
let visibleResourceLimit=6;
function chooseGoal(term){resourceSearch.value=term;visibleResourceLimit=6;renderResources();document.getElementById('library').scrollIntoView({behavior:'smooth'})}
function renderResources(){
 const query=resourceSearch.value.toLowerCase().trim(),selected=resourcePlatform.value;
 const resources=Object.entries(DATA).flatMap(([key,data])=>data.items.map(([id,title,description])=>({key,id,title,description,platform:data.title}))).filter(x=>(!selected||x.key===selected)&&(!query||[x.title,x.description,x.platform,x.id].join(' ').toLowerCase().includes(query)));
 const root=document.getElementById('resourceResults');root.replaceChildren();
 resources.slice(0,visibleResourceLimit).forEach(resource=>{const card=document.createElement('article');card.className='resource-card';const badge=document.createElement('span');badge.className='goal-number';badge.textContent=resource.key==='course'||resource.key==='playlist'?'VIDEO LESSONS':'PDF STARTER GUIDE';const title=document.createElement('h3');title.textContent=resource.title;const desc=document.createElement('p');desc.textContent=resource.description;const platformName=document.createElement('small');platformName.textContent=resource.platform;const button=document.createElement('button');button.className='btn secondary';button.textContent='Start with this guide →';button.onclick=()=>{platform=resource.key;topic=resource.id;document.querySelectorAll('.platform').forEach(x=>x.classList.toggle('selected',x.dataset.platform===platform));document.getElementById('platformNext').disabled=false;buildTopics();pickTopic(resource.id);startGuide()};card.append(badge,title,desc,platformName,button);root.append(card)});
 document.getElementById('resourceCount').textContent=resources.length?resources.length+' resources available':'No matching resources. Try another topic or platform.';
 document.getElementById('moreResources').hidden=resources.length<=visibleResourceLimit;
}
resourceSearch.addEventListener('input',()=>{visibleResourceLimit=6;renderResources()});resourcePlatform.addEventListener('change',()=>{visibleResourceLimit=6;renderResources()});document.getElementById('moreResources').onclick=()=>{visibleResourceLimit+=6;renderResources()};renderResources();
document.getElementById('profitForm').addEventListener('submit',event=>{event.preventDefault();const values=['sellPrice','productCost','shippingCost','otherCost'].map(id=>Number(document.getElementById(id).value));const result=document.getElementById('profitResult');if(values.some(x=>!Number.isFinite(x)||x<0)){result.textContent='Enter valid, non-negative amounts.';return}const [price,...costs]=values,profit=price-costs.reduce((a,b)=>a+b,0);result.textContent='Estimated '+(profit<0?'loss':'profit')+' ₹'+Math.abs(profit).toFixed(2)+(price>0?' · '+(profit/price*100).toFixed(1)+'% margin':'');});
const checklistItems=['Choose a marketplace and product category','Prepare clear product photos','Write a specific product title','Check product dimensions and variations','Plan packaging, fees and shipping','Review the marketplace listing requirements'];
let checklistState=[];try{checklistState=JSON.parse(localStorage.getItem('ob_listing_checklist')||'[]');if(!Array.isArray(checklistState))checklistState=[]}catch{}
function renderChecklist(){const container=document.getElementById('listingChecklist');container.replaceChildren();checklistItems.forEach((text,i)=>{const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!!checklistState[i];check.onchange=()=>{checklistState[i]=check.checked;try{localStorage.setItem('ob_listing_checklist',JSON.stringify(checklistState))}catch{}updateChecklist()};label.append(check,document.createTextNode(text));container.append(label)});updateChecklist()}
function updateChecklist(){document.getElementById('checklistProgress').textContent=checklistItems.filter((_,i)=>checklistState[i]).length+' of '+checklistItems.length+' tasks complete'}
document.getElementById('resetChecklist').onclick=()=>{checklistState=[];try{localStorage.removeItem('ob_listing_checklist')}catch{}renderChecklist()};renderChecklist();

// Keep navigation outside animated and filtered panels so fixed positioning
// is relative to the viewport, not a card.
const stepDock=document.createElement('nav');
stepDock.className='step-dock';
stepDock.setAttribute('aria-label','Step navigation');
document.body.append(stepDock);
const dockRows=new Map();
document.querySelectorAll('.screen:not(#welcome)').forEach(screen=>{
 const row=screen.querySelector('.row-actions');
 if(row){dockRows.set(screen.id,row);row.hidden=true;stepDock.append(row)}
});
function syncStepDock(){
 const active=document.querySelector('.screen.active');
 let hasControls=false;
 dockRows.forEach((row,id)=>{const visible=!!active&&active.id===id;row.hidden=!visible;if(visible)hasControls=true});
 stepDock.hidden=!hasControls;
 document.body.classList.toggle('has-step-dock',hasControls);
}
document.querySelectorAll('.screen').forEach(screen=>new MutationObserver(syncStepDock).observe(screen,{attributes:true,attributeFilter:['class']}));
syncStepDock();
