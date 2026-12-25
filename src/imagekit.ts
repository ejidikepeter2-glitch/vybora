import type {User} from "firebase/auth";

type ImageKitUploadResult={url:string;fileId:string;name:string;fileType:"image"|"non-image"};
type AuthPayload={publicKey?:string;token?:string;expire?:number;signature?:string;error?:string};

async function readJson(response:Response):Promise<any>{
  const body=await response.text();
  if(!body)return {};
  try{return JSON.parse(body);}catch{return {message:body.slice(0,240)};}
}

export async function uploadVyboraMedia(file:File,user:User,folder="/vybora/posts"):Promise<ImageKitUploadResult>{
  const isImage=file.type.startsWith("image/");
  const isVideo=file.type.startsWith("video/");
  if(!isImage&&!isVideo) throw new Error("Choose an image or video file.");
  const maxBytes=isVideo?50*1024*1024:15*1024*1024;
  if(file.size>maxBytes) throw new Error(isVideo?"Videos must be 50 MB or smaller.":"Photos must be 15 MB or smaller.");

  let authResponse:Response;
  try{
    const token=await user.getIdToken();
    authResponse=await fetch("/api/imagekit-auth",{method:"GET",headers:{Authorization:"Bearer "+token},cache:"no-store"});
  }catch{
    throw new Error("Could not reach VYBORA's upload service. Check your internet connection and try again.");
  }
  const authData=await readJson(authResponse) as AuthPayload;
  if(!authResponse.ok) throw new Error(authData.error||"VYBORA could not authorize this upload (HTTP "+authResponse.status+").");
  if(!authData.publicKey||!authData.token||!authData.signature||!authData.expire){
    throw new Error("VYBORA received incomplete upload authorization. Please contact the administrator.");
  }

  const form=new FormData();
  form.append("file",file);
  form.append("fileName",file.name);
  form.append("publicKey",authData.publicKey);
  form.append("token",authData.token);
  form.append("expire",String(authData.expire));
  form.append("signature",authData.signature);
  form.append("useUniqueFileName","true");
  form.append("folder",folder);

  let response:Response;
  try{
    response=await fetch("https://upload.imagekit.io/api/v1/files/upload",{method:"POST",body:form});
  }catch{
    throw new Error("Could not connect to ImageKit. Check your internet connection and try again.");
  }
  const result=await readJson(response);
  if(!response.ok){
    const detail=typeof result.message==="string"?result.message:typeof result.error==="string"?result.error:"HTTP "+response.status;
    throw new Error("ImageKit upload failed: "+detail);
  }
  if(!result.url||!result.fileId) throw new Error("ImageKit returned an incomplete upload result. Please try again.");
  return {url:result.url,fileId:result.fileId,name:result.name||file.name,fileType:result.fileType==="image"?"image":"non-image"};
}
