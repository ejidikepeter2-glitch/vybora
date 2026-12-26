import {useState} from "react";
import type {ReactNode} from "react";
import {CircleHelp} from "lucide-react";
export default function GameHelp({title,children}:{title:string;children:ReactNode}){
 const [open,setOpen]=useState(false);
 return <div className="vy-game-help" style={{margin:"12px 0",color:"var(--text-primary,inherit)"}}><button type="button" aria-expanded={open} aria-label={open?"Hide game rules":"Show game rules"} title={open?"Hide game rules":"How to play"} onClick={()=>setOpen(v=>!v)} style={{display:"inline-flex",alignItems:"center",gap:8,padding:"9px 12px",borderRadius:12,border:"1px solid var(--border-color, #8886)",background:"var(--surface-secondary, transparent)",color:"inherit",fontWeight:600,cursor:"pointer"}}><CircleHelp size={17}/><span>{open?"Hide rules":"How to play"}</span></button>{open&&<section className="vy-game-help-content" style={{marginTop:10,padding:14,borderRadius:14,border:"1px solid var(--border-color, #8886)",background:"var(--surface-secondary, transparent)",lineHeight:1.6}}><b>{title}</b><div style={{marginTop:8}}>{children}</div></section>}</div>;
}
