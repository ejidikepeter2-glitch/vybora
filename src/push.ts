import {getMessaging,getToken,isSupported,onMessage} from "firebase/messaging";
import type {User} from "firebase/auth";
import {auth} from "./firebase";

export async function enableVyboraPush(user:User){
 if(!("Notification" in window)||!("serviceWorker" in navigator))throw new Error("This browser does not support web push notifications.");
 if(!import.meta.env.VITE_FIREBASE_VAPID_KEY)throw new Error("Add VITE_FIREBASE_VAPID_KEY in Vercel after creating the Firebase Web Push certificate.");
 if(!await isSupported())throw new Error("Web push is not supported by this browser.");
 const permission=await Notification.requestPermission();
 if(permission!=="granted")throw new Error("Notifications are blocked. Allow notifications for VYBORA in your browser settings.");
 const registration=await navigator.serviceWorker.register("/firebase-messaging-sw.js");
 const messaging=getMessaging();
 const token=await getToken(messaging,{vapidKey:import.meta.env.VITE_FIREBASE_VAPID_KEY,serviceWorkerRegistration:registration});
 if(!token)throw new Error("Firebase did not return a device notification token.");
 const idToken=await user.getIdToken();
 const response=await fetch("/api/push",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+idToken},body:JSON.stringify({action:"register",token})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"Could not register this device.");
 onMessage(messaging,payload=>{
  const data=payload.data||{};
  window.dispatchEvent(new CustomEvent("vybora-push-message",{detail:data}));
 });
 return "Push notifications are enabled on this device.";
}

export async function sendVyboraPush(notificationId:string,user:User){
 try{
  if(!auth?.currentUser)return;
  const token=await user.getIdToken();
  await fetch("/api/push",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action:"send",notificationId})});
 }catch(error){console.warn("VYBORA push notification was not sent.",error);}
}
