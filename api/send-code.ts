export default async function handler(req:any,res:any){
  const json=(status:number,data:unknown)=>res.status(status).json(data);
  if(req.method!=="POST") return json(405,{error:"Method not allowed."});
  let stage="loading OTP service";
  let otpRef:any=null,otpSaved=false;
  try{
    const otp=await import("../server/otp.js");
    const body=otp.parseBody(req),email=otp.normalizeEmail(body.email);
    if(!otp.validEmail(email)) return json(400,{error:"Enter a valid email address."});
    stage="connecting Firebase Admin";
    const {auth,db,pepper}=otp.adminServices();
    stage="checking Firebase Authentication";
    try{
      await auth.getUserByEmail(email);
      return json(409,{error:"An account with this email already exists. Please sign in."});
    }catch(error:any){
      if(error?.code!=="auth/user-not-found") throw error;
    }
    stage="checking Firestore OTP cooldown";
    const ref=db.collection("vybora_email_otps").doc(encodeURIComponent(email));
    const previous=await ref.get();
    const now=Date.now();
    if(previous.exists&&now-(previous.data()?.sentAt||0)<60000)
      return json(429,{error:"Please wait 60 seconds before requesting another code."});
    const code=otp.newOtp();
    otpRef=ref;
    stage="saving verification code in Firestore";
    await ref.set({email,codeHash:otp.otpHash(email,code,pepper),sentAt:now,expiresAt:now+10*60*1000,attempts:0});
    otpSaved=true;
    const key=process.env.RESEND_API_KEY;
    if(!key){await ref.delete();otpSaved=false;return json(503,{error:"Email delivery is not configured."});}
    stage="sending email through Resend";
    const response=await fetch("https://api.resend.com/emails",{
      method:"POST",
      headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({
        from:"VYBORA <onboarding@resend.dev>",
        to:[email],
        subject:"Your VYBORA verification code",
        html:`<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#172033"><h1 style="color:#6654d9">VYBORA</h1><h2>Verify your email</h2><p>Use this six-digit code to finish creating your account:</p><div style="font-size:32px;font-weight:700;letter-spacing:9px;padding:18px;background:#f3f1ff;border-radius:12px;text-align:center">${code}</div><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>`
      })
    });
    if(!response.ok){
      const detail=await response.text();
      console.error("Resend delivery failed:",response.status,detail.slice(0,300));
      await ref.delete();otpSaved=false;
      return json(502,{error:"We couldn't send the code. Check your Resend sender/domain setup and try again.",diagnostic:process.env.VERCEL_ENV==="preview"?"Resend rejected the email (HTTP "+response.status+").":undefined});
    }
    return json(200,{message:"Verification code sent. Check your inbox and spam folder."});
  }catch(error:any){
    if(otpSaved&&otpRef){try{await otpRef.delete();}catch(cleanupError){console.error("OTP cleanup failed",cleanupError);}}
    console.error("send-code error at",stage,error);
    return json(500,{
      error:"Unable to send a verification code right now. Please try again.",
      diagnostic:process.env.VERCEL_ENV==="preview"?stage+": "+String(error?.code||error?.name||"server error"):undefined
    });
  }
}
