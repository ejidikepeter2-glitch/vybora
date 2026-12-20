import {football,json,signedIn,normalizeOdds,LEAGUES} from "../server/sports.js";
type Req={method?:string;headers?:Record<string,string|string[]|undefined>;query?:Record<string,string|string[]|undefined>};
type Res={status:(n:number)=>Res;json:(v:unknown)=>void};
const value=(v:unknown)=>Array.isArray(v)?String(v[0]||""):String(v||"");
const liveCodes="39-140-135-78-61-2-3-88-94";
export default async function handler(req:Req,res:Res){
 if(req.method!=="GET")return json(res,405,{error:"Method not allowed."});
 try{
  const {uid}=await signedIn(req);
  const action=value(req.query?.action)||"fixtures";
  if(action==="leagues")return json(res,200,{leagues:LEAGUES});
  if(action==="fixtures"){
   const league=value(req.query?.league);
   const live=value(req.query?.live)==="true";
   let rows:any[]=[];
   if(live)rows=await football("fixtures?live="+liveCodes,20*60*1000);
   else{
    const selected=LEAGUES.find(l=>String(l.id)===league);
    if(!selected)return json(res,400,{error:"Choose a supported league."});
    const now=new Date(),from=now.toISOString().slice(0,10),to=new Date(now.getTime()+7*86400000).toISOString().slice(0,10);
    rows=await football("fixtures?league="+selected.id+"&season="+(now.getUTCMonth()<6?now.getUTCFullYear()-1:now.getUTCFullYear())+"&from="+from+"&to="+to,1800000);
   }
   const allowed=new Set<number>(LEAGUES.map(l=>l.id));
   rows=rows.filter((x:any)=>allowed.has(Number(x.league?.id)));
   if(league)rows=rows.filter((x:any)=>String(x.league?.id)===league);
   return json(res,200,{fixtures:rows,updatedAt:Date.now(),source:"API-Football",user:uid});
  }
  if(action==="match"){
   const id=Number(value(req.query?.fixture));
   if(!Number.isInteger(id)||id<=0)return json(res,400,{error:"A valid fixture ID is required."});
   const [fixtures,events,statistics]=await Promise.all([
    football("fixtures?id="+id,60*1000),
    football("fixtures/events?fixture="+id,5*60*1000),
    football("fixtures/statistics?fixture="+id,15*60*1000)
   ]);
   if(!fixtures.length)return json(res,404,{error:"Match not found."});
   return json(res,200,{fixture:fixtures[0],events,statistics,updatedAt:Date.now()});
  }
  if(action==="markets"){
   const id=Number(value(req.query?.fixture));
   if(!Number.isInteger(id)||id<=0)return json(res,400,{error:"A valid fixture ID is required."});
   const fixtures=await football("fixtures?id="+id,60*1000);
   if(!fixtures.length)return json(res,404,{error:"Match not found."});
   const status=String(fixtures[0]?.fixture?.status?.short||"");
   const isLive=["1H","HT","2H","ET","BT","P","LIVE"].includes(status);
   const rows=await football((isLive?"odds/live?fixture=":"odds?fixture=")+id,isLive?30*1000:3*60*60*1000);
   const odds=normalizeOdds(rows);
   return json(res,200,{fixtureId:id,isLive,...odds,updatedAt:Date.now(),notice:odds.markets.length?"":"No odds are currently supplied for this match."});
  }
  return json(res,400,{error:"Unknown sports data action."});
 }catch(e){
  const error=e instanceof Error?e.message:"Unable to load football data.";
  return json(res,(e as any)?.status||500,{error});
 }
}
