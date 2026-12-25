import {adminServices,FieldValue} from "../server/otp.js";

export default async function handler(req:any,res:any){
  const json=(status:number,data:unknown)=>res.status(status).json(data);
  if(req.method!=="GET") return json(405,{error:"Method not allowed."});
  try{
    const header=String(req.headers.authorization||"");
    const token=header.startsWith("Bearer ")?header.slice(7):"";
    if(!token) return json(401,{error:"Sign in to view your wallet."});
    const {auth,db}=adminServices();
    const decoded=await auth.verifyIdToken(token);
    const ref=db.collection("wallets").doc(decoded.uid);
    await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists) tx.create(ref,{userId:decoded.uid,ecoinBalance:0,egoldBalance:0,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    });
    const [snap,history]=await Promise.all([
      ref.get(),
      db.collection("walletTransactions").where("userId","==",decoded.uid).limit(50).get()
    ]);
    const data=snap.data()||{};
    const transactions=history.docs.map((doc:any)=>{
      const item=doc.data();
      return {id:doc.id,currency:item.currency,amount:Number(item.amount||0),balanceAfter:Number(item.balanceAfter||0),feature:item.feature,type:item.type,description:item.description,referenceId:item.referenceId||null,createdAt:item.createdAt?.toMillis?.()||null};
    }).sort((a:any,b:any)=>Number(b.createdAt||0)-Number(a.createdAt||0)).slice(0,25);
    return json(200,{userId:decoded.uid,ecoinBalance:Number(data.ecoinBalance||0),egoldBalance:Number(data.egoldBalance||0),transactions});
  }catch(error:any){
    const status=error?.code==="auth/id-token-expired"||error?.code==="auth/argument-error"?401:500;
    console.error("wallet read error",error);
    return json(status,{error:status===401?"Your session expired. Sign in again.":"Unable to load your wallet right now."});
  }
}
