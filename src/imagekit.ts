import type {User} from "firebase/auth";

type ImageKitUploadResult={url:string;fileId:string;name:string;fileType:"image"|"non-image"};

export async function uploadVyboraMedia(file:File,user:User,folder="/vybora/posts"):Promise<ImageKitUploadResult>{
  const isImage=file.type.startsWith("image/");
  const isVideo=file.type.startsWith("video/");
  if(!isImage&&!isVideo) throw new Error("Choose an image or video file.");
  const maxBytes=isVideo?50*1024*1024:15*1024*1024;
  if(file.size>maxBytes) throw new Error(isVideo?"Videos must be 50 MB or smaller.":"Photos must be 15 MB or smaller.");

  const token=await user.getIdToken();
  const authResponse=await fetch("/api/imagekit-auth",{headers:{Authorization:"Bearer "+token}});
  const authData=await authResponse.json().catch(()=>({}));
  if(!authResponse.ok) throw new Error(authData.error||"Could not authorize media upload.");

  const form=new FormData();
  form.append("file",file);
  form.append("fileName",file.name);
  form.append("publicKey",authData.publicKey);
  form.append("token",authData.token);
  form.append("expire",String(authData.expire));
  form.append("signature",authData.signature);
  form.append("useUniqueFileName","true");
  form.append("folder",folder);

  const response=await fetch("https://upload.imagekit.io/api/v1/files/upload",{method:"POST",body:form});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(result.message||"The media upload failed. Please try again.");
  if(!result.url||!result.fileId) throw new Error("ImageKit returned an incomplete upload result.");
  return {url:result.url,fileId:result.fileId,name:result.name||file.name,fileType:result.fileType==="image"?"image":"non-image"};
}
