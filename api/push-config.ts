type Request={method?:string};
type Response={status:(code:number)=>Response;json:(body:unknown)=>void};
export default function handler(req:Request,res:Response){
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed."});
 const config={apiKey:process.env.VITE_FIREBASE_API_KEY,authDomain:process.env.VITE_FIREBASE_AUTH_DOMAIN,projectId:process.env.VITE_FIREBASE_PROJECT_ID,appId:process.env.VITE_FIREBASE_APP_ID,messagingSenderId:process.env.VITE_FIREBASE_MESSAGING_SENDER_ID};
 if(Object.values(config).some(v=>!v))return res.status(503).json({error:"Firebase web push configuration is incomplete."});
 res.setHeader?.("Cache-Control","public, max-age=300");
 return res.status(200).json(config);
}
