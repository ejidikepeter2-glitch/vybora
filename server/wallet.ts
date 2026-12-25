import {createHash} from "node:crypto";
import {adminServices,FieldValue} from "./otp.js";

export type WalletCurrency = "ecoin" | "egold";
export type WalletChange = {
  userId:string;
  currency:WalletCurrency;
  delta:number;
  feature:string;
  type:string;
  description:string;
  idempotencyKey:string;
  referenceId?:string;
};

const clean=(value:unknown,max=120)=>typeof value==="string"?value.trim().slice(0,max):"";
const transactionId=(userId:string,key:string)=>createHash("sha256").update(userId+":"+key).digest("hex");

export async function applyWalletDelta(change:WalletChange){
  const userId=clean(change.userId,128),feature=clean(change.feature,48),type=clean(change.type,48);
  const description=clean(change.description,240),key=clean(change.idempotencyKey,180);
  const {db}=adminServices();
  if(!userId||!feature||!type||!description||!key) throw new Error("Wallet transaction details are incomplete.");
  if(change.currency!=="ecoin"&&change.currency!=="egold") throw new Error("Unsupported wallet currency.");
  if(!Number.isSafeInteger(change.delta)||change.delta===0) throw new Error("Wallet changes must be non-zero whole numbers.");
  const walletRef=db.collection("wallets").doc(userId);
  const ledgerRef=db.collection("walletTransactions").doc(transactionId(userId,key));
  const field=change.currency==="ecoin"?"ecoinBalance":"egoldBalance";
  return db.runTransaction(async tx=>{
    const [walletSnap,ledgerSnap]=await Promise.all([tx.get(walletRef),tx.get(ledgerRef)]);
    if(ledgerSnap.exists){
      const prior=ledgerSnap.data()||{};
      if(prior.userId!==userId||prior.idempotencyKey!==key) throw new Error("Wallet transaction key conflict.");
      return {duplicate:true,balance:Number(prior.balanceAfter||0),transactionId:ledgerRef.id};
    }
    const wallet=walletSnap.data()||{};
    const current=Number(wallet[field]||0);
    if(!Number.isSafeInteger(current)||current<0) throw new Error("Wallet balance is invalid.");
    const next=current+change.delta;
    if(!Number.isSafeInteger(next)||next<0) throw new Error("Insufficient "+change.currency.toUpperCase()+" balance.");
    const now=FieldValue.serverTimestamp();
    if(walletSnap.exists) tx.update(walletRef,{[field]:next,updatedAt:now});
    else tx.create(walletRef,{userId,ecoinBalance:change.currency==="ecoin"?next:0,egoldBalance:change.currency==="egold"?next:0,createdAt:now,updatedAt:now});
    tx.create(ledgerRef,{
      userId,currency:change.currency,amount:change.delta,balanceAfter:next,
      feature,type,description,referenceId:clean(change.referenceId,160)||null,
      idempotencyKey:key,createdAt:now
    });
    return {duplicate:false,balance:next,transactionId:ledgerRef.id};
  });
}

export async function creditWallet(input:Omit<WalletChange,"delta"> & {amount:number}){
  if(!Number.isSafeInteger(input.amount)||input.amount<=0) throw new Error("Credit amount must be a positive whole number.");
  return applyWalletDelta({...input,delta:input.amount});
}

export async function debitWallet(input:Omit<WalletChange,"delta"> & {amount:number}){
  if(!Number.isSafeInteger(input.amount)||input.amount<=0) throw new Error("Debit amount must be a positive whole number.");
  return applyWalletDelta({...input,delta:-input.amount});
}

export async function reserveWallet(input:Omit<WalletChange,"delta"|"type"> & {amount:number}){
  return debitWallet({...input,type:"reserve"});
}

export async function refundWallet(input:Omit<WalletChange,"delta"|"type"> & {amount:number}){
  return creditWallet({...input,type:"refund"});
}
