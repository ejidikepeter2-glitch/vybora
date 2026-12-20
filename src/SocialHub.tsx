import {useEffect,useState} from "react";
import type {FormEvent} from "react";
import {addDoc,collection,deleteDoc,doc,getDoc,onSnapshot,orderBy,query,serverTimestamp,setDoc,where} from "firebase/firestore";
import type {User} from "firebase/auth";
import {db} from "./firebase";
import {Send,UserPlus,Check,Save,ShieldAlert,UsersRound,Gamepad2} from "lucide-react";
type Item={id:string;[k:string]:any};
const name=(u:User)=>u.displayName||u.email?.split("@")[0]||"VYBORA member";
export default function SocialHub({section,user}:{section:string;user:User}){
 const [items,setItems]=useState<Item[]>([]),[text,setText]=useState(""),[to,setTo]=useState(""),[err,setErr]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[admin,setAdmin]=useState(false),[profile,setProfile]=useState({displayName:name(user),bio:"",location:""});
 useEffect(()=>{setItems([]);setErr("");let q:any=null;
 if(section==="Explore")q=query(collection(db,"posts"),orderBy("createdAt","desc"));
 if(section==="Friends")q=query(collection(db,"friendRequests"),where("receiverId","==",user.uid));
 if(section==="Messages")q=query(collection(db,"messages"),where("members","array-contains",user.uid));
 if(section==="Stories")q=query(collection(db,"stories"),orderBy("createdAt","desc"));
 if(section==="Reels")q=query(collection(db,"reels"),orderBy("createdAt","desc"));
 if(section==="Groups")q=query(collection(db,"groups"),orderBy("createdAt","desc"));
 if(section==="Gaming")q=query(collection(db,"gameScores"),orderBy("score","desc"));
 if(section==="Admin"){getDoc(doc(db,"users",user.uid)).then(s=>setAdmin(s.exists()&&s.data().role==="admin"));q=query(collection(db,"reports"),orderBy("createdAt","desc"));}
 if(q)return onSnapshot(q,s=>setItems(s.docs.map(d=>({id:d.id,...d.data()}))),e=>setErr(e.code==="permission-denied"?"Firestore rules do not yet allow this feature. Publish the VYBORA rules update.":e.message));
 if(section==="Profile")getDoc(doc(db,"profiles",user.uid)).then(s=>{if(s.exists())setProfile(p=>({...p,...s.data()} as typeof p));}).catch(e=>setErr(e.message));
 },[section,user.uid]);
 async function act(fn:()=>Promise<unknown>){setBusy(true);setErr("");setNote("");try{await fn();setText("");setTo("");setNote("Saved successfully.");}catch(e){setErr(e instanceof Error?e.message:"Action failed.");}finally{setBusy(false);}}
 async function submit(e:FormEvent){e.preventDefault();const v=text.trim();if(!v)return;
 if(section==="Friends")return act(()=>addDoc(collection(db,"friendRequests"),{senderId:user.uid,senderName:name(user),receiverId:to.trim(),status:"pending",createdAt:serverTimestamp()}));
 if(section==="Messages")return act(()=>addDoc(collection(db,"messages"),{senderId:user.uid,senderName:name(user),recipientId:to.trim(),members:[user.uid,to.trim()],text:v,createdAt:serverTimestamp()}));
 if(section==="Stories")return act(()=>addDoc(collection(db,"stories"),{authorId:user.uid,authorName:name(user),text:v,createdAt:serverTimestamp(),expiresAt:Date.now()+86400000}));
 if(section==="Reels")return act(()=>addDoc(collection(db,"reels"),{authorId:user.uid,authorName:name(user),caption:v,createdAt:serverTimestamp()}));
 if(section==="Groups")return act(()=>addDoc(collection(db,"groups"),{name:v,ownerId:user.uid,ownerName:name(user),members:[user.uid],createdAt:serverTimestamp()}));
 if(section==="Gaming")return act(()=>addDoc(collection(db,"gameScores"),{userId:user.uid,userName:name(user),score:Number(v),createdAt:serverTimestamp()}));
 if(section==="Admin")return act(()=>addDoc(collection(db,"reports"),{reporterId:user.uid,details:v,status:"open",createdAt:serverTimestamp()}));
 }
 async function saveProfile(e:FormEvent){e.preventDefault();await act(()=>setDoc(doc(db,"profiles",user.uid),{...profile,userId:user.uid,updatedAt:serverTimestamp()},{merge:true}));}
 const form=(placeholder:string,button:string)=><form className="vy-hub-form" onSubmit={submit}><input value={text} onChange={e=>setText(e.target.value)} placeholder={placeholder}/><button disabled={busy||!text.trim()}><Send/> {button}</button></form>;
 return <section className="vy-hub"><header><small>VYBORA COMMUNITY</small><h2>{section==="Profile"?"Your profile":section}</h2><p>{({Explore:"Discover community posts.",Friends:"Send and accept friend requests.",Messages:"Private text messaging.",Stories:"Share a 24-hour text story.",Reels:"Publish short-form captions.",Groups:"Create public interest groups.",Gaming:"Non-cash community score board.",Admin:"Moderation tools for authorised admins.",Profile:"Edit your public profile."} as Record<string,string>)[section]}</p></header>
 {section==="Profile"&&<form className="vy-hub-form" onSubmit={saveProfile}><label>Display name<input value={profile.displayName} onChange={e=>setProfile({...profile,displayName:e.target.value})}/></label><label>Bio<textarea value={profile.bio} onChange={e=>setProfile({...profile,bio:e.target.value})}/></label><label>Location<input value={profile.location} onChange={e=>setProfile({...profile,location:e.target.value})}/></label><button disabled={busy}><Save/> Save profile</button></form>}
 {section==="Friends"&&<><form className="vy-hub-form" onSubmit={submit}><label>Recipient's Firebase user ID<input value={to} onChange={e=>setTo(e.target.value)} placeholder="User ID"/></label><button disabled={busy||!to.trim()}><UserPlus/> Send request</button></form>{items.map(x=><article className="vy-hub-item" key={x.id}><b>{x.senderName}</b><button onClick={()=>act(async()=>{await setDoc(doc(db,"friendships",[x.senderId,user.uid].sort().join("_")),{members:[x.senderId,user.uid],createdAt:serverTimestamp()});await deleteDoc(doc(db,"friendRequests",x.id));})}><Check/> Accept</button></article>)}</>}
 {section==="Messages"&&<><form className="vy-hub-form" onSubmit={submit}><label>Recipient user ID<input value={to} onChange={e=>setTo(e.target.value)} placeholder="User ID"/></label><label>Message<input value={text} onChange={e=>setText(e.target.value)} placeholder="Write a message"/></label><button disabled={busy||!to.trim()||!text.trim()}><Send/> Send</button></form>{items.map(x=><article className="vy-hub-item" key={x.id}><b>{x.senderName||"Member"}</b><p>{x.text}</p></article>)}</>}
 {section==="Stories"&&form("What's happening?","Share story")}
 {section==="Reels"&&form("Write a reel caption…","Publish reel")}
 {section==="Groups"&&form("New group name","Create group")}
 {section==="Gaming"&&<><p>VYBORA points only. No deposits, betting, cash prizes or withdrawals.</p>{form("Enter your quiz score","Save score")}<h3>Leaderboard</h3></>}
 {section==="Admin"&&!admin&&<div className="vy-hub-item"><ShieldAlert/><b>Administrator access required</b><p>Only the owner can assign role=admin in the users/{user.uid} document.</p></div>}
 {section==="Admin"&&admin&&form("Describe a report to submit","Submit report")}
 {["Explore","Stories","Reels","Groups","Gaming","Admin"].includes(section)&&items.map(x=><article className="vy-hub-item" key={x.id}><b>{x.authorName||x.name||x.userName||"Community member"}</b><p>{x.text||x.caption||x.description||x.details||""}</p>{x.score!==undefined&&<b>{x.score} points</b>}</article>)}
 {err&&<p className="vy-hub-error">{err}</p>}{note&&<p className="vy-hub-notice">{note}</p>}
 </section>;
}