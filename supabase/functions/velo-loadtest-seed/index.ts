import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const first = ["Amani","Wanjiku","Njeri","Achieng","Atieno","Zawadi","Neema","Mumbi","Nyambura","Akinyi","Wambui","Imani","Naliaka","Chebet","Kiptoo","Kamau","Otieno","Barasa","Mwangi","Maina","Moraa","Linet","Faith","Joy","Brian","Kevin","Ian","Ethan","Noah","Maya","Ava","Zoe","Amara","Leah","Sofia","Mila","Chloe","Olivia","Daniel","Lucas"];
const last = ["Omondi","Mwangi","Kamau","Wanjala","Kiptoo","Mutua","Otieno","Njoroge","Kimani","Barasa","Ochieng","Wekesa","Cheruiyot","Moraa","Maina","Njeri","Hassan","Abdi","Muli","Kariuki","Smith","Johnson","Brown","Davis","Wilson","Taylor","Anderson","Thomas","Jackson","White","Martin","Thompson","Garcia","Miller","Robinson","Clark","Lewis","Walker","Hall","Young"];
const interests = ["Travel","Live music","Hiking","Coffee","Cooking","Fitness","Photography","Books","Art","Beach days","Football","Movies","Nature","Dancing","Fashion","Tech","Volunteering","Food markets","Cycling","Yoga","Gaming","Museums","Running","Podcasts"];
const goals = ["Long-term relationship","Life partner","Long-term, open to short","New friends first"];
const bios = ["Always up for good conversation, new places and a little spontaneity.","Coffee enthusiast, weekend explorer and believer in thoughtful connections.","I enjoy live music, good food and finding beauty in everyday moments.","Equal parts ambitious and easygoing. Looking for genuine chemistry.","Hiking trails, city lights and conversations that go past midnight.","Here for kindness, laughter and something real.","Curious by nature. I like learning, travelling and meeting good people.","A calm soul with a playful side. Let's make ordinary days memorable."];
const KE = [["Nairobi","KE",-1.2864,36.8172],["Mombasa","KE",-4.0435,39.6682],["Kisumu","KE",-0.0917,34.7680],["Nakuru","KE",-0.3031,36.0800],["Eldoret","KE",0.5143,35.2698],["Nyeri","KE",-0.4167,36.9500],["Meru","KE",0.0463,37.6559],["Kakamega","KE",0.2827,34.7519],["Kisii","KE",-0.6817,34.7667],["Thika","KE",-1.0333,37.0693],["Machakos","KE",-1.5177,37.2634],["Kitale","KE",1.0157,35.0062],["Garissa","KE",-0.4532,39.6461],["Malindi","KE",-3.2175,40.1169],["Naivasha","KE",-0.7172,36.4310],["Kericho","KE",-0.3676,35.2831],["Embu","KE",-0.5390,37.4575],["Nanyuki","KE",0.0167,37.0720],["Bungoma","KE",0.5635,34.5606],["Voi","KE",-3.3961,38.5561],["Lamu","KE",-2.2717,40.9020],["Kilifi","KE",-3.6305,39.8499],["Isiolo","KE",0.3546,37.5822],["Homa Bay","KE",-0.5273,34.4571],["Migori","KE",-1.0634,34.4731],["Bomet","KE",-0.7813,35.3416],["Murang'a","KE",-0.7210,37.1526],["Busia","KE",0.4608,34.1115],["Siaya","KE",0.0612,34.2880],["Kitui","KE",-1.3667,38.0106],["Wajir","KE",1.7471,40.0573],["Mandera","KE",3.9366,41.8670],["Lodwar","KE",3.1191,35.5973],["Kapenguria","KE",1.2389,35.1119],["Maralal","KE",1.0968,36.6980],["Makueni","KE",-2.2550,37.8930],["Kajiado","KE",-1.8524,36.7768],["Narok","KE",-1.0783,35.8601],["Vihiga","KE",0.0768,34.7071],["Taveta","KE",-3.3988,37.6834],["Kwale","KE",-4.1738,39.4521],["Tana River","KE",-1.5236,40.0020],["Laikipia","KE",0.0167,37.0720],["Nandi Hills","KE",0.1036,35.1840],["Baringo","KE",0.4667,35.9667],["Elgeyo-Marakwet","KE",0.5167,35.2833],["Trans Nzoia","KE",1.0157,35.0062]];
const US = [["New York","US",40.7128,-74.0060],["Los Angeles","US",34.0522,-118.2437],["Chicago","US",41.8781,-87.6298],["Houston","US",29.7604,-95.3698],["Atlanta","US",33.7490,-84.3880],["Seattle","US",47.6062,-122.3321],["Miami","US",25.7617,-80.1918],["Austin","US",30.2672,-97.7431],["Boston","US",42.3601,-71.0589],["Denver","US",39.7392,-104.9903]];
const GB = [["London","GB",51.5072,-0.1276],["Manchester","GB",53.4808,-2.2426],["Birmingham","GB",52.4862,-1.8904],["Leeds","GB",53.8008,-1.5491],["Bristol","GB",51.4545,-2.5879],["Glasgow","GB",55.8642,-4.2518]];
const OTHER = [["Lagos","NG",6.5244,3.3792,100],["Johannesburg","ZA",-26.2041,28.0473,80],["Toronto","CA",43.6532,-79.3832,80],["Sydney","AU",-33.8688,151.2093,70],["Mumbai","IN",19.0760,72.8777,70],["Berlin","DE",52.5200,13.4050,50],["Paris","FR",48.8566,2.3522,50],["Dubai","AE",25.2048,55.2708,50],["Accra","GH",5.6037,-0.1870,50]];
function pick<T>(a:T[]):T { return a[Math.floor(Math.random()*a.length)]; }
function birthDate() {
  // Weighted distribution: 75% ages 22–35, 15% ages 18–21, 10% ages 36–45.
  const roll = Math.random();
  const age = roll < 0.75
    ? 22 + Math.floor(Math.random() * 14)
    : roll < 0.90
      ? 18 + Math.floor(Math.random() * 4)
      : 36 + Math.floor(Math.random() * 10);
  // Use today's UTC date minus whole years; avoid randomly selecting a future birthday.
  const dob = new Date();
  dob.setUTCHours(12, 0, 0, 0);
  dob.setUTCFullYear(dob.getUTCFullYear() - age);
  return dob.toISOString().slice(0, 10);
}
function makeProfile(i:number, place:any) {
  const gender=pick(["woman","man","woman","man","non-binary"]);
  const name=pick(first)+" "+pick(last);
  const chosen=[...new Set(Array.from({length:3+Math.floor(Math.random()*5)},()=>pick(interests)))];
  return {email:"velo-loadtest-"+String(i+1).padStart(4,"0")+"@example.com",password:crypto.randomUUID()+"Aa9!",email_confirm:true,user_metadata:{display_name:name},
    profile:{display_name:name,birth_date:birthDate(),gender,interested_in:gender==="man"?["women"]:gender==="woman"?["men"]:["men","women"],bio:pick(bios),city:place[0],country_code:place[1],latitude:place[2]+(Math.random()-.5)*.05,longitude:place[3]+(Math.random()-.5)*.05,is_complete:true,last_active_at:new Date(Date.now()-Math.floor(Math.random()*7*86400000)).toISOString()},
    extras:{interests:chosen,languages:place[1]==="KE"?["English","Swahili"]:["English"],relationshipGoal:pick(goals),education:pick(["University","College","Postgraduate","Trade School","Self-taught"]),jobTitle:pick(["Designer","Engineer","Teacher","Founder","Nurse","Analyst","Chef","Consultant","Student","Photographer","Doctor","Marketing Manager"]),height:pick(["5'2\"","5'4\"","5'6\"","5'8\"","5'10\"","6'0\"","6'2\""]),smoking:pick(["Never","Socially","Sometimes"]),drinking:pick(["Never","Socially","Sometimes"]),pets:pick(["Have a dog","Want a dog","Love cats","No pets"])}};
}
const rows:any[]=[];
for(let i=0;i<2000;i++) rows.push(makeProfile(i,pick(KE)));
for(let i=0;i<300;i++) rows.push(makeProfile(2000+i,pick(US)));
for(let i=0;i<100;i++) rows.push(makeProfile(2300+i,pick(GB)));
let next=2400; for(const p of OTHER) for(let n=0;n<p[4];n++) rows.push(makeProfile(next++,p));
async function handleRequest(req:Request):Promise<Response>{
  if(req.method!=="POST") return new Response("Method not allowed",{status:405});
  const token=(req.headers.get("Authorization")??"").replace(/^Bearer\s+/i,"");
  if(!token) return new Response("Unauthorized",{status:401});
  const {data:{user},error:authError}=await supabase.auth.getUser(token);
  if(authError||!user||(user.app_metadata as Record<string,unknown>)?.role!=="admin") return new Response("Forbidden",{status:403});
  let body:any; try{body=await req.json()}catch{return Response.json({error:"JSON body required"},{status:400})}
  const batch=Number(body.batch);
  if(!Number.isInteger(batch)||batch<0||batch>29) return Response.json({error:"batch must be 0-29"},{status:400});
  const slice=rows.slice(batch*100,(batch+1)*100); let created=0; const failed:any[]=[];
  const {data:usersData,error:usersError}=await supabase.auth.admin.listUsers({page:1,perPage:1000});
  if(usersError) return Response.json({error:"Could not check existing accounts: "+usersError.message},{status:500});
  const existingByEmail=new Map((usersData.users??[]).map((u:any)=>[u.email,u]));
  for(const item of slice){
    const {profile,extras,...auth}=item;
    let account:any=existingByEmail.get(auth.email);
    if(!account){
      const {data,error}=await supabase.auth.admin.createUser(auth);
      if(error||!data.user){failed.push({email:auth.email,error:error?.message??"no user"});continue;}
      account=data.user;
      existingByEmail.set(auth.email,account);
    }
    const {error:profileError}=await supabase.from("profiles").update(profile).eq("id",account.id);
    if(profileError){failed.push({email:auth.email,error:"profile: "+profileError.message});continue;}
    const {error:settingsError}=await supabase.from("member_settings").upsert({user_id:account.id,preferences:{},settings:{pushAlerts:true,visibility:"standard",activeStatus:true,enableDiscovery:true,recentlyActiveStatus:true},profile_extras:extras},{onConflict:"user_id"});
    if(settingsError) failed.push({email:auth.email,error:"settings: "+settingsError.message}); else created++;
  }
  return Response.json({batch,requested:slice.length,created,failed_count:failed.length,failed:failed.slice(0,10),target_total:3000});
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  const response = await handleRequest(req);
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
});
