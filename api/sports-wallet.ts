import {FieldValue} from "firebase-admin/firestore";
import {json,signedIn} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
const STARTING_COINS=10000;
export default async function handler(req:Req,res:Res){
 if(req.method!=="GET")return json(res,405,{error:"Method not allowed."});
 try{
  const {uid,db}=await signedIn(req);
  const walletRef=db.collection("virtualWallets").doc(uid);
  await db.runTransaction(async tx=>{
   const snap=await tx.get(walletRef);
   if(!snap.exists){
    tx.set(walletRef,{userId:uid,balance:STARTING_COINS,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    tx.set(db.collection("virtualWalletTransactions").doc(),{userId:uid,kind:"welcome",amount:STARTING_COINS,description:"Welcome to VYBORA Sports — virtual coins only.",createdAt:FieldValue.serverTimestamp()});
   }
  });
  const [wallet,history]=await Promise.all([
   walletRef.get(),
   db.collection("virtualWalletTransactions").where("userId","==",uid).limit(100).get()
  ]);
  return json(res,200,{balance:Number(wallet.data()?.balance||0),currency:"VYBORA coins",transactions:history.docs.map(d=>({id:d.id,...d.data()})).sort((a:any,b:any)=>(b.createdAt?._seconds||0)-(a.createdAt?._seconds||0)).slice(0,40),cashValue:0,withdrawalsEnabled:false});
 }catch(e){return json(res,(e as any)?.status||500,{error:e instanceof Error?e.message:"Could not load your virtual wallet."});}
}
