importScripts("https://www.gstatic.com/firebasejs/12.6.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.6.0/firebase-messaging-compat.js");

let messagingReady;
async function initialiseMessaging(){
 const response=await fetch("/api/push-config",{cache:"no-store"});
 if(!response.ok)throw new Error("VYBORA push configuration is unavailable.");
 const config=await response.json();
 if(!firebase.apps.length)firebase.initializeApp(config);
 const messaging=firebase.messaging();
 messaging.onBackgroundMessage(payload=>{
  const data=payload.data||{};
  const title=data.title||"VYBORA";
  const options={body:data.body||"You have a new update.",icon:"/favicon.svg",badge:"/favicon.svg",data:{link:data.link||"/",notificationId:data.notificationId||""},tag:data.notificationId||undefined};
  self.registration.showNotification(title,options);
 });
 return true;
}
messagingReady=initialiseMessaging().catch(error=>{console.error("VYBORA background notifications:",error);return false;});
self.addEventListener("install",event=>event.waitUntil(messagingReady));
self.addEventListener("activate",event=>event.waitUntil((async()=>{await messagingReady;await self.clients.claim();})()));
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const target=event.notification.data?.link||"/";
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  for(const client of windows){if("focus" in client){await client.focus();if("navigate" in client)await client.navigate(target);return;}}
  if(self.clients.openWindow)await self.clients.openWindow(target);
 })());
});
