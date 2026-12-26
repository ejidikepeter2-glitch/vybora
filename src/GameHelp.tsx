import {useState} from "react";
import {CircleHelp} from "lucide-react";
export default function GameHelp({title,children}:{title:string;children:React.ReactNode}){
 const [open,setOpen]=useState(false);
 return <div className="vy-game-help"><button type="button" aria-expanded={open} aria-label={open?"Hide game rules":"Show game rules"} title={open?"Hide game rules":"How to play"} onClick={()=>setOpen(v=>!v)}><CircleHelp size={17}/><span>{open?"Hide rules":"How to play"}</span></button>{open&&<section className="vy-game-help-content"><b>{title}</b><div>{children}</div></section>}</div>;
}
