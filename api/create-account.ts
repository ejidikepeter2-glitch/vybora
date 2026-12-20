export default async function handler(req:any,res:any){
  const json=(status:number,data:unknown)=>res.status(status).json(data);
  if(req.method!=="POST") return json(405,{error:"Method not allowed."});
  try{
    const otp=await import("../server/otp.js");
    const body=otp.parseBody(req);
    const email=otp.normalizeEmail(body.email);
    const password=body.password;
    const name=typeof body.name==="string"?body.name.trim().slice(0,80):"";
    const code=typeof body.code==="string"?body.code.trim():"";
    if(!otp.validEmail(email)||typeof password!=="string"||password.length<6||password.length>128||!/^\d{6}$/.test(code))
      return json(400,{error:"Check your name, email, password and six-digit code."});
    const {auth,db,pepper}=otp.adminServices();
    const ref=db.collection("vybora_email_otps").doc(encodeURIComponent(email));
    const snap=await ref.get();
    if(!snap.exists) return json(400,{error:"Request a new verification code first."});
    const data=snap.data()!,now=Date.now();
    if(now>data.expiresAt){
      await ref.delete();
      return json(400,{error:"That code has expired. Request a new one."});
    }
    if((data.attempts||0)>=5){
      await ref.delete();
      return json(429,{error:"Too many incorrect attempts. Request a new code."});
    }
    const supplied=otp.otpHash(email,code,pepper);
    if(!otp.safeEqual(String(data.codeHash||""),supplied)){
      await ref.update({attempts:otp.FieldValue.increment(1)});
      return json(400,{error:"That code is incorrect. Check it and try again."});
    }
    try{
      const user=await auth.createUser({
        email,
        password,
        displayName:name||undefined,
        emailVerified:true
      });
      await ref.delete();
      return json(201,{message:"Account created.",uid:user.uid,email:user.email});
    }catch(error:any){
      if(error?.code==="auth/email-already-exists")
        return json(409,{error:"An account with this email already exists. Please sign in."});
      if(error?.code==="auth/invalid-password")
        return json(400,{error:"Choose a stronger password."});
      throw error;
    }
  }catch(error){
    console.error("create-account error",error);
    return json(500,{error:"Unable to create your account right now. Please try again."});
  }
}
