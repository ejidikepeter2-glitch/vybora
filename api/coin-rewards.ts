import {createHash,randomUUID} from "node:crypto";
import {adminServices,FieldValue} from "../server/otp.js";

const clean=(v:unknown,n=120)=>typeof v==="string"?v.trim().slice(0,n):"";
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
export default async function handler(req:any,res:any){
 const json=(status:number,data:unknown)=>res.status(status).json(data);
 if(req.method!=="POST")return json(405,{error:"Method not allowed."});
 try{
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  if(!token)return json(401,{error:"Sign in first."});
  const {auth,db}=adminServices(),actor=await auth.verifyIdToken(token),body=req.body&&typeof req.body==="object"?req.body:{};
  const action=clean(body.action,24);
  const actorRecord=await auth.getUser(actor.uid);
  const actorName=clean(actorRecord.displayName,80)||clean(actorRecord.email,120)||"VYBORA";
  const isOwner=String(actor.email||"").toLowerCase()==="ejidikepeter2@gmail.com"&&actor.email_verified===true;\n  if(action==="ensure_super_admin"){\n   if(!isOwner)return json(403,{error:"Only the verified owner account can receive Super Admin access."});\n   await db.collection("users").doc(actor.uid).set({role:"super_admin",email:actor.email,updatedAt:FieldValue.serverTimestamp()},{merge:true});\n   return json(200,{success:true,role:"super_admin",message:"Super Admin access is active."});\n  }\n  if(action==="welcome"){
   const createdAt=Date.parse(actorRecord.metadata.creationTime||"");
   if(!Number.isFinite(createdAt)||Date.now()-createdAt>24*60*60*1000)return json(200,{granted:false,reason:"not_new"});
   const claimRef=db.collection("welcomeBonusClaims").doc(actor.uid);
   const walletRef=db.collection("wallets").doc(actor.uid);
   const ledgerRef=db.collection("walletTransactions").doc(hash(actor.uid+":welcome-bonus-v1"));
   const notificationRef=db.collection("notifications").doc(hash("welcome:"+actor.uid));
   const result=await db.runTransaction(async(tx:any)=>{
    const [claim,wallet,ledger]=await Promise.all([tx.get(claimRef),tx.get(walletRef),tx.get(ledgerRef)]);
    if(claim.exists||ledger.exists)return{granted:false,duplicate:true};
    const w=wallet.data()||{},ecoin=Number(w.ecoinBalance||0)+500,egold=Number(w.egoldBalance||0)+2;
    if(!Number.isSafeInteger(ecoin)||!Number.isSafeInteger(egold))throw new Error("Wallet balance is invalid.");
    const now=FieldValue.serverTimestamp();
    tx.set(walletRef,{userId:actor.uid,ecoinBalance:ecoin,egoldBalance:egold,createdAt:w.createdAt||now,updatedAt:now},{merge:true});
    tx.create(ledgerRef,{userId:actor.uid,currency:"ecoin",amount:500,balanceAfter:ecoin,feature:"welcome_bonus",type:"bonus",description:"VYBORA new-member welcome bonus: 500 Ecoin",idempotencyKey:"welcome-bonus-v1",createdAt:now});
    tx.create(db.collection("walletTransactions").doc(hash(actor.uid+":welcome-bonus-egold-v1")),{userId:actor.uid,currency:"egold",amount:2,balanceAfter:egold,feature:"welcome_bonus",type:"bonus",description:"VYBORA new-member welcome bonus: 2 Egold",idempotencyKey:"welcome-bonus-egold-v1",createdAt:now});
    tx.create(claimRef,{userId:actor.uid,ecoin:500,egold:2,createdAt:now});
    tx.create(notificationRef,{receiverId:actor.uid,actorId:"system",actorName:"VYBORA",type:"coin_reward",title:"Welcome to VYBORA! 🎉",body:"Your welcome gift is here: 500 Ecoin and 2 Egold have been added to your wallet. Use Ecoin to join Arcade games and keep Egold for premium features and special rewards. Have fun, connect with friends and enjoy your time on VYBORA!",link:"Profile",read:false,createdAt:now});
    return{granted:true,ecoin,egold};
   });
   return json(200,result);
  }
  if(action==="admin_grant"){
   const roleSnap=await db.collection("users").doc(actor.uid).get();
   const role=String(roleSnap.data()?.role||"").toLowerCase().replace(/\s+/g,"_");
   if(!isOwner&&(!roleSnap.exists||!["admin","super_admin"].includes(role)))return json(403,{error:"Administrator access required."});
   const identifier=clean(body.user,254),currency=clean(body.currency,8).toLowerCase(),amount=Number(body.amount),reason=clean(body.reason,180);
   if(!identifier||!["ecoin","egold"].includes(currency)||!Number.isSafeInteger(amount)||amount<1||amount>1000000||!reason)return json(400,{error:"Enter a valid user, currency, whole-number amount and reason."});
   let target:any;
   try{target=identifier.includes("@")?await auth.getUserByEmail(identifier):await auth.getUser(identifier);}catch{return json(404,{error:"That VYBORA user could not be found."});}
   const grantId=randomUUID(),walletRef=db.collection("wallets").doc(target.uid),ledgerRef=db.collection("walletTransactions").doc(hash(target.uid+":admin-grant:"+grantId)),notificationRef=db.collection("notifications").doc();
   const result=await db.runTransaction(async(tx:any)=>{
    const wallet=await tx.get(walletRef),w=wallet.data()||{},field=currency==="ecoin"?"ecoinBalance":"egoldBalance",next=Number(w[field]||0)+amount;
    if(!Number.isSafeInteger(next))throw new Error("Wallet balance is invalid.");
    const now=FieldValue.serverTimestamp();
    tx.set(walletRef,{userId:target.uid,[field]:next,createdAt:w.createdAt||now,updatedAt:now},{merge:true});
    tx.create(ledgerRef,{userId:target.uid,currency,amount,balanceAfter:next,feature:"admin_reward",type:"admin_grant",description:reason,idempotencyKey:"admin-grant:"+grantId,referenceId:grantId,grantedBy:actor.uid,grantedByName:actorName,createdAt:now});
    tx.create(notificationRef,{receiverId:target.uid,actorId:actor.uid,actorName,type:"coin_reward",title:"You received a VYBORA coin reward! 🎁",body:actorName+" credited "+amount.toLocaleString()+" "+(currency==="ecoin"?"Ecoin":"Egold")+" to your wallet. Reason: "+reason+". Your updated "+(currency==="ecoin"?"Ecoin":"Egold")+" balance is "+next.toLocaleString()+".",link:"Profile",read:false,createdAt:now});
    return{granted:true,userId:target.uid,userName:target.displayName||target.email||target.uid,currency,amount,balance:next,grantId};
   });
   return json(200,{...result,message:"Reward granted successfully. The recipient has been notified."});
  }
  return json(400,{error:"Unknown coin reward action."});
 }catch(error:any){
  console.error("coin rewards error",error);
  const status=error?.code?.startsWith?.("auth/")?401:500;
  return json(status,{error:error instanceof Error?error.message:"Unable to process this coin reward."});
 }
}
