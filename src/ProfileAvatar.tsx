import {useEffect,useState} from "react";
import {doc,onSnapshot} from "firebase/firestore";
import {UserRound} from "lucide-react";
import {db} from "./firebase";

export default function ProfileAvatar({userId,name,photoURL,className=""}:{userId?:string;name?:string;photoURL?:string|null;className?:string}){
 const [src,setSrc]=useState(photoURL||"");
 useEffect(()=>{
  let live=true;
  if(photoURL){setSrc(photoURL);return()=>{live=false;};}
  if(!userId){setSrc("");return;}
  const stop=onSnapshot(doc(db,"profiles",userId),s=>{if(live)setSrc(String(s.data()?.avatarUrl||""));},()=>{if(live)setSrc("");});
  return()=>{live=false;stop();};
 },[userId,photoURL]);
 return <span className={["vy-avatar","vy-profile-avatar-image",className].filter(Boolean).join(" ")} aria-label={name||"User profile picture"} title={name||"User"}>
  {src?<img src={src} alt={name?name+" profile picture":"Profile picture"} onError={()=>setSrc("")}/>:<UserRound aria-hidden="true"/>}
 </span>;
}
