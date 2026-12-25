type Layout="mobile"|"tablet"|"desktop"|"wide";
declare global{interface Window{VYBORAResponsive?:{refresh:()=>void;check:()=>void;viewport:()=>{width:number;height:number;layout:Layout;orientation:string};issues:()=>string[]}}}
(()=>{
 const root=document.documentElement;let frame=0,auditFrame=0,panel:HTMLElement|null=null,issues:string[]=[];
 const px=(n:number)=>Math.round(Number(n)||0);
 const size=()=>({width:px(window.visualViewport?.width||root.clientWidth||innerWidth),height:px(window.visualViewport?.height||innerHeight)});
 function audit(){
  if(!panel)return;const {width,height}=size(),found:string[]=[],seen=new Set<string>();
  document.querySelectorAll(".vy-responsive-warning").forEach(e=>e.classList.remove("vy-responsive-warning"));
  const add=(el:Element,msg:string)=>{const h=el as HTMLElement;const sel=h.id?"#"+h.id:typeof h.className==="string"&&h.className.trim()?"."+h.className.trim().split(/\s+/).slice(0,2).join("."):el.tagName.toLowerCase();const v=(sel+" — "+msg).slice(0,180);if(!seen.has(v)){seen.add(v);found.push(v);h.classList.add("vy-responsive-warning")}};
  if(document.documentElement.scrollWidth>width+2)add(document.documentElement,"page width "+document.documentElement.scrollWidth+"px exceeds viewport "+width+"px");
  document.querySelectorAll("body *").forEach(el=>{
   if(el===panel||panel!.contains(el))return;const st=getComputedStyle(el),r=el.getBoundingClientRect();
   if(st.display==="none"||st.visibility==="hidden"||r.width<1||r.height<1)return;
   const scrollable=/auto|scroll/.test(st.overflowX)||/auto|scroll/.test(st.overflow);
   if(el.scrollWidth>el.clientWidth+3&&!scrollable)add(el,"content exceeds its box ("+el.clientWidth+" / "+el.scrollWidth+"px)");
   if(r.left < -3||r.right>width+3){const p=el.parentElement,ps=p?getComputedStyle(p):null;const rail=!!p&&(/auto|scroll/.test(ps!.overflowX)||/auto|scroll/.test(ps!.overflow));if(!rail)add(el,"extends outside visible viewport")}
   if(st.position==="fixed"&&(r.top < -3||r.bottom>height+3))add(el,"fixed element extends outside visible screen height");
  });
  issues=found;const head=panel.querySelector("strong"),out=panel.querySelector("[data-results]");
  if(head)head.textContent="VYBORA layout check · "+root.dataset.vyLayout+" · "+width+"×"+height;
  if(out){out.textContent="";if(!found.length){const ok=document.createElement("div");ok.className="vy-audit-ok";ok.textContent="✓ No viewport overflow detected in this view.";out.append(ok)}else found.slice(0,35).forEach(v=>{const row=document.createElement("div");row.className="vy-audit-issue";row.textContent="⚠ "+v;out.append(row)})}
 }
 function measure(){const {width,height}=size(),mode:Layout=width<=720?"mobile":width<=900?"tablet":width<=1440?"desktop":"wide";root.dataset.vyLayout=mode;root.dataset.vyOrientation=width>=height?"landscape":"portrait";root.dataset.vyViewportWidth=String(width);root.dataset.vyViewportHeight=String(height);root.style.setProperty("--vy-viewport-width",width+"px");root.style.setProperty("--vy-viewport-height",height+"px");if(panel)audit()}
 function schedule(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;measure()})}
 function scheduleAudit(){if(!panel||auditFrame)return;auditFrame=requestAnimationFrame(()=>{auditFrame=0;audit()})}
 function enable(){if(panel)return;panel=document.createElement("aside");panel.id="vy-responsive-audit";const close=document.createElement("button");close.textContent="Close";close.type="button";const head=document.createElement("strong");const out=document.createElement("div");out.dataset.results="";panel.append(close,head,out);document.body.append(panel);close.onclick=()=>{panel?.remove();panel=null;document.querySelectorAll(".vy-responsive-warning").forEach(e=>e.classList.remove("vy-responsive-warning"))};audit()}
 measure();addEventListener("resize",schedule,{passive:true});addEventListener("orientationchange",schedule,{passive:true});visualViewport?.addEventListener("resize",schedule,{passive:true});visualViewport?.addEventListener("scroll",schedule,{passive:true});
 if("ResizeObserver"in window&&document.body)new ResizeObserver(()=>{schedule();scheduleAudit()}).observe(document.body);
 if("MutationObserver"in window&&document.body)new MutationObserver(scheduleAudit).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","style","hidden"]});
 if(new URLSearchParams(location.search).get("layoutDebug")==="1"){if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",enable,{once:true});else enable()}
 window.VYBORAResponsive={refresh:schedule,check:()=>{if(!panel)enable();else audit()},viewport:()=>({...size(),layout:(root.dataset.vyLayout||"desktop") as Layout,orientation:root.dataset.vyOrientation||"landscape"}),issues:()=>issues.slice()};
})();