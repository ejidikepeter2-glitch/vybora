import {useEffect,useState} from "react";
import {doc,getDoc} from "firebase/firestore";
import {UserRound} from "lucide-react";
import {db} from "./firebase";

export default function ProfileAvatar({userId,name,photoURL,className=""}:{userId?:string;name?:string;photoURL?:string|null;className?:string}){
 const [src,setSrc]=useState(photoURL||"");
 useEffect(()=>{
  let live=true;
  if(photoURL){setSrc(photoURL);return()=>{live=false;};}
  if(!userId){setSrc("");return;}
  getDoc(doc(db,"profiles",userId)).then(s=>{if(live)setSrc(String(s.data()?.avatarUrl||""));}).catch(()=>{if(live)setSrc("");});
  return()=>{live=false;};
 },[userId,photoURL]);
 return <span className={["vy-avatar","vy-profile-avatar-image",className].filter(Boolean).join(" ")} aria-label={name||"User profile picture"} title={name||"User"}>
  {src?<img src={src} alt={name?name+" profile picture":"Profile picture"} onError={()=>setSrc("")}/>:<UserRound aria-hidden="true"/>}
 </span>;
}
