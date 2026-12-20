import {useEffect,useRef,useState} from "react";
import type {Dispatch,SetStateAction} from "react";
import {addDoc,collection,doc,getDoc,onSnapshot,query,serverTimestamp,updateDoc,where} from "firebase/firestore";
import type {User} from "firebase/auth";
import {db} from "./firebase";
import {Phone,PhoneOff,Video,VideoOff,Mic,MicOff,X} from "lucide-react";
export type ActiveCall={id:string;callerId:string;calleeId:string;callerName:string;calleeName:string;kind:"audio"|"video";status:string};
export function CallCenter({user,activeCall,setActiveCall}:{user:User;activeCall:ActiveCall|null;setActiveCall:Dispatch<SetStateAction<ActiveCall|null>>}){
 const [incoming,setIncoming]=useState<ActiveCall|null>(null),[callError,setCallError]=useState(""),[muted,setMuted]=useState(false),[cameraOff,setCameraOff]=useState(false);
 const localVideo=useRef<HTMLVideoElement>(null),remoteVideo=useRef<HTMLVideoElement>(null),remoteAudio=useRef<HTMLAudioElement>(null),pcRef=useRef<RTCPeerConnection|null>(null),localStream=useRef<MediaStream|null>(null),pending=useRef<RTCIceCandidateInit[]>([]),offerStarted=useRef(false),answerStarted=useRef(false);
 useEffect(()=>onSnapshot(query(collection(db,"calls"),where("members","array-contains",user.uid)),s=>{const d=s.docs.find(x=>x.id!==activeCall?.id&&x.data().calleeId===user.uid&&x.data().status==="ringing");if(d){const v=d.data();setIncoming({id:d.id,...v} as ActiveCall);}else setIncoming(null);},e=>setCallError(e.message)),[user.uid,activeCall?.id]);
 useEffect(()=>{
  if(!activeCall)return;
  let alive=true;offerStarted.current=false;answerStarted.current=false;pending.current=[];setCallError("");
  const stop=async()=>{alive=false;pcRef.current?.close();pcRef.current=null;localStream.current?.getTracks().forEach(t=>t.stop());localStream.current=null;if(localVideo.current)localVideo.current.srcObject=null;if(remoteVideo.current)remoteVideo.current.srcObject=null;if(remoteAudio.current)remoteAudio.current.srcObject=null;};
  const boot=async()=>{
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error("This browser does not support microphone or camera access. Try the latest Chrome or Safari over HTTPS.");
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:activeCall.kind==="video"});if(!alive){stream.getTracks().forEach(t=>t.stop());return;}localStream.current=stream;if(localVideo.current)localVideo.current.srcObject=stream;
    let iceServers:RTCIceServer[]=[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}];
    try{
     const idToken=await user.getIdToken();
     const response=await fetch("/api/turn-ice",{headers:{Authorization:"Bearer "+idToken}});
     const result=await response.json().catch(()=>({}));
     if(response.ok&&Array.isArray(result.iceServers)&&result.iceServers.length)iceServers=result.iceServers as RTCIceServer[];
     else setCallError((result.error||"TURN relay is not configured.")+" Trying a direct connection; some networks may block it.");
    }catch{setCallError("Could not load TURN relay settings. Trying a direct connection.");}
    const pc=new RTCPeerConnection({iceServers});pcRef.current=pc;
    stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    pc.ontrack=e=>{if(remoteVideo.current)remoteVideo.current.srcObject=e.streams[0];if(remoteAudio.current)remoteAudio.current.srcObject=e.streams[0];};
    pc.onicecandidate=e=>{if(e.candidate)void addDoc(collection(db,"calls",activeCall.id,"candidates"),{from:user.uid,candidate:e.candidate.toJSON(),createdAt:serverTimestamp()}).catch(x=>setCallError(x.message));};
    const candidateStop=onSnapshot(collection(db,"calls",activeCall.id,"candidates"),s=>{s.docChanges().forEach(change=>{if(change.type!=="added")return;const d=change.doc.data();if(d.from===user.uid||!d.candidate)return;const c=d.candidate as RTCIceCandidateInit;if(pc.remoteDescription)void pc.addIceCandidate(new RTCIceCandidate(c)).catch(x=>setCallError(x.message));else pending.current.push(c);});});
    const callStop=onSnapshot(doc(db,"calls",activeCall.id),async snap=>{
     if(!alive||!snap.exists())return;const d=snap.data();
     if(["ended","declined","failed","missed"].includes(d.status)){setActiveCall(null);await stop();return;}
     try{
      if(activeCall.callerId===user.uid){
       if(d.answer&&pc.signalingState!=="stable"&&!pc.remoteDescription){await pc.setRemoteDescription(new RTCSessionDescription(d.answer));for(const c of pending.current.splice(0))await pc.addIceCandidate(new RTCIceCandidate(c));}
       if(!offerStarted.current){offerStarted.current=true;const offer=await pc.createOffer();await pc.setLocalDescription(offer);await updateDoc(doc(db,"calls",activeCall.id),{offer:{type:offer.type,sdp:offer.sdp}});}
      }else if(d.offer&&!answerStarted.current){answerStarted.current=true;await pc.setRemoteDescription(new RTCSessionDescription(d.offer));for(const c of pending.current.splice(0))await pc.addIceCandidate(new RTCIceCandidate(c));const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await updateDoc(doc(db,"calls",activeCall.id),{answer:{type:answer.type,sdp:answer.sdp}});}
     }catch(x){setCallError(x instanceof Error?x.message:"Could not establish the call.");}
    },e=>setCallError(e.message));
    return()=>{candidateStop();callStop();};
   }catch(e){setCallError(e instanceof Error?e.message:"Could not access the microphone or camera.");await updateDoc(doc(db,"calls",activeCall.id),{status:"failed"}).catch(()=>{});}
  };
  let unsubscribe:(()=>void)|undefined;
  void boot().then(v=>{if(typeof v==="function")unsubscribe=v;});
  return()=>{alive=false;unsubscribe?.();void stop();};
 },[activeCall?.id,user.uid]);
 async function logCall(call:ActiveCall,recipientId:string,label:string){await addDoc(collection(db,"messages"),{senderId:user.uid,senderName:user.displayName||user.email||"VYBORA member",recipientId,recipientName:recipientId===call.callerId?call.callerName:call.calleeName,members:[user.uid,recipientId],text:label,kind:"call_log",createdAt:serverTimestamp(),read:false});}
 useEffect(()=>{if(!activeCall||activeCall.callerId!==user.uid)return;const timer=window.setTimeout(()=>{void getDoc(doc(db,"calls",activeCall.id)).then(async s=>{if(s.exists()&&s.data().status==="ringing"){await updateDoc(doc(db,"calls",activeCall.id),{status:"missed"});await logCall(activeCall,activeCall.calleeId,"No answer · "+activeCall.kind+" call");setActiveCall(null);}}).catch(e=>setCallError(e.message));},45000);return()=>window.clearTimeout(timer);},[activeCall?.id,user.uid]);
 async function accept(){if(!incoming)return;const call=incoming;setIncoming(null);setActiveCall(call);await updateDoc(doc(db,"calls",call.id),{status:"accepted"}).catch(e=>setCallError(e.message));}
 async function decline(){if(!incoming)return;const call=incoming;await updateDoc(doc(db,"calls",call.id),{status:"declined"}).catch(e=>setCallError(e.message));await logCall(call,call.callerId,"Missed "+call.kind+" call");await addDoc(collection(db,"notifications"),{receiverId:call.callerId,actorId:user.uid,actorName:user.displayName||user.email||"VYBORA member",type:"call",title:"Call declined",body:(user.displayName||"Your contact")+" declined your call.",link:"Messages",read:false,createdAt:serverTimestamp()}).catch(e=>setCallError(e.message));setIncoming(null);}
 async function hangup(){if(!activeCall)return;const call=activeCall,other=call.callerId===user.uid?call.calleeId:call.callerId;await updateDoc(doc(db,"calls",call.id),{status:"ended",endedAt:serverTimestamp()}).catch(e=>setCallError(e.message));await logCall(call,other,call.kind==="video"?"Video call ended":"Voice call ended").catch(e=>setCallError(e.message));setActiveCall(null);}
 function toggleMute(){const next=!muted;setMuted(next);localStream.current?.getAudioTracks().forEach(t=>t.enabled=!next);}
 function toggleCamera(){const next=!cameraOff;setCameraOff(next);localStream.current?.getVideoTracks().forEach(t=>t.enabled=!next);}
 return <>{incoming&&<div className="vy-call-backdrop"><section className="vy-call-card"><span className="vy-avatar">{(incoming.callerName||"V").slice(0,1).toUpperCase()}</span><small>INCOMING {incoming.kind.toUpperCase()} CALL</small><h3>{incoming.callerName||"VYBORA member"}</h3><div className="vy-call-actions"><button className="accept" onClick={accept}><Phone/> Accept</button><button className="decline" onClick={decline}><PhoneOff/> Decline</button></div></section></div>}
 {activeCall&&<div className="vy-call-backdrop"><section className="vy-call-window"><header><div><b>{activeCall.callerId===user.uid?activeCall.calleeName:activeCall.callerName}</b><small>{callError||"Connecting securely peer-to-peer…"}</small></div><button onClick={hangup} aria-label="Close call"><X/></button></header><div className="vy-call-video">{activeCall.kind==="video"?<><video ref={remoteVideo} autoPlay playsInline/><video className="local" ref={localVideo} autoPlay muted playsInline/></>:<><audio ref={remoteAudio} autoPlay/><div className="vy-audio-call"><Phone/><b>{activeCall.callerId===user.uid?activeCall.calleeName:activeCall.callerName}</b><small>Voice call</small></div></>}</div><footer><button onClick={toggleMute}>{muted?<MicOff/>:<Mic/>}</button>{activeCall.kind==="video"&&<button onClick={toggleCamera}>{cameraOff?<VideoOff/>:<Video/>}</button>}<button className="decline" onClick={hangup}><PhoneOff/> End call</button></footer></section></div>}
 {callError&&!activeCall&&!incoming&&<div className="vy-call-error" role="status">{callError}<button onClick={()=>setCallError("")}>Dismiss</button></div>}</>;
}
