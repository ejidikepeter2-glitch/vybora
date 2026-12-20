import {FieldValue} from "firebase-admin/firestore";
import {json,signedIn} from "../server/sports.js";
import {adminServices} from "../server/otp.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;body?:any};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
async function adminContext(req:Req){
 const ctx=await signedIn(req),profile=await ctx.db.collection("users").doc(ctx.uid).get();
 if(profile.data()?.role!=="admin")throw Object.assign(new Error("Admin access is required."),{status:403});
 return ctx;
}
export default async function handler(req:Req,res:Res){
 try{
  const {uid,db}=await adminContext(req);
  if(req.method==="GET"){
   const [wallets,bets]=await Promise.all([
    db.collection("virtualWallets").orderBy("updatedAt","desc").limit(50).get(),
    db.collection("virtualBets").orderBy("createdAt","desc").limit(30).get()
   ]);
   return json(res,200,{wallets:wallets.docs.map(d=>({userId:d.id,balance:Number(d.data().balance||0),updatedAt:d.data().updatedAt})),recentBets:bets.docs.map(d=>({id:d.id,userId:d.data().userId,status:d.data().status,stake:d.data().stake,potentialReturn:d.data().potentialReturn,createdAt:d.data().createdAt}))});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const targetUserId=String(req.body?.userId||""),delta=Number(req.body?.delta),reason=String(req.body?.reason||"").trim();
  if(!targetUserId||targetUserId===uid||!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>10000||reason.length<5||reason.length>200)
   return json(res,400,{error:"Enter another user's UID, a coin adjustment from -10,000 to 10,000, and a reason of 5–200 characters."});
  await adminServices().auth.getUser(targetUserId);
  const walletRef=db.collection("virtualWallets").doc(targetUserId);
  let nextBalance=0;
  await db.runTransaction(async tx=>{
   const wallet=await tx.get(walletRef),balance=Number(wallet.data()?.balance||0);
   if(balance+delta<0)throw Object.assign(new Error("This adjustment would make the wallet balance negative."),{status:409});
   nextBalance=balance+delta;
   tx.set(walletRef,{userId:targetUserId,balance:nextBalance,updatedAt:FieldValue.serverTimestamp(),...(wallet.exists?{}:{createdAt:FieldValue.serverTimestamp()})},{merge:true});
   tx.set(db.collection("virtualWalletTransactions").doc(),{userId:targetUserId,kind:"admin_adjustment",amount:delta,description:"Admin adjustment: "+reason,adminId:uid,createdAt:FieldValue.serverTimestamp()});
  });
  return json(res,200,{userId:targetUserId,balance:nextBalance});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Sports admin action failed."});}
}
