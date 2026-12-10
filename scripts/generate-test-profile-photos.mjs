import sharp from "sharp";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GENERATOR_TOKEN = process.env.GENERATOR_TOKEN;
const WORKER_URL = "https://velo-image-generator.timothycheruiyot644.workers.dev";
const MODE = process.env.PHOTO_BATCH_MODE || "sample";
const CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.PHOTO_CONCURRENCY || 2)));

if (!SUPABASE_URL || !SERVICE_KEY || !GENERATOR_TOKEN) {
  throw new Error("Missing required Supabase or image Worker secrets.");
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

async function api(path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${body.slice(0, 1000)}`);
  return body ? JSON.parse(body) : null;
}

async function getLoadTestUsers() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const result = await api(`/auth/v1/admin/users?page=${page}&per_page=1000`);
    const users = result.users || [];
    all.push(...users.filter((u) => /^velo-loadtest-\d+@example\.com$/i.test(u.email || "")));
    if (users.length < 1000) break;
  }
  return all.map((u) => {
    const match = u.email.match(/^velo-loadtest-(\d+)@example\.com$/i);
    return { id: u.id, sequence: Number(match[1]), email: u.email };
  }).sort((a, b) => a.sequence - b.sequence);
}

const genders = {
  man: { label: "man", pronoun: "man" },
  woman: { label: "woman", pronoun: "woman" },
  "non-binary": { label: "non-binary adult", pronoun: "person" },
};
const skin = ["warm medium-brown skin", "deep brown skin", "rich dark-brown skin", "golden-brown skin", "warm deep-brown skin"];
const face = ["oval face and softly defined cheekbones", "gently angular face and expressive eyes", "rounded face with a bright natural smile", "heart-shaped face and softly defined jawline", "balanced facial features and a relaxed smile"];
const hair = ["short natural curls", "neat short twists", "shoulder-length natural curls", "close-cropped natural hair", "neat braids pulled back"];

function identityFor(profile, sequence) {
  const gender = genders[profile.gender] || genders["non-binary"];
  const age = Math.max(18, Math.min(45, Math.floor((Date.now() - new Date(profile.birth_date).getTime()) / 31557600000)));
  return {
    gender,
    age,
    traits: `${age}-year-old fictional adult Kenyan ${gender.label}, ${skin[sequence % skin.length]}, ${face[(sequence * 3) % face.length]}, ${hair[(sequence * 7) % hair.length]}`,
  };
}

function promptFor(identity, scene) {
  const base = `Photorealistic premium dating-profile photograph of the SAME fictional adult person: ${identity.traits}. Preserve the same facial identity, facial proportions, skin tone, eyes, nose, and hairstyle in every photo of this profile. Authentic Kenyan / East African appearance, realistic natural skin texture, believable body proportions, candid confident expression, professional lifestyle photography, tasteful age-appropriate styling, no text, no watermark, no logo, no collage, no other people.`;
  const scenes = [
    "Head-and-shoulders portrait outdoors in soft late-afternoon natural light, wearing a tasteful contemporary casual outfit, softly blurred Nairobi or Mombasa urban background.",
    "Three-quarter lifestyle portrait at a stylish coastal cafe or leafy outdoor terrace, a different tasteful outfit, relaxed natural pose, bright soft daylight.",
  ];
  return `${base} ${scenes[scene]}`;
}

async function generateImage(prompt) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const response = await fetch(WORKER_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${GENERATOR_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Worker HTTP ${response.status}: ${detail.slice(0, 900)}`);
      }
      const raw = Buffer.from(await response.arrayBuffer());
      if (raw.length < 10000 || raw.length > 5_000_000) throw new Error(`Unexpected Worker image size: ${raw.length}`);
      const jpeg = await sharp(raw).rotate().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      if (jpeg.length > 4_500_000) throw new Error(`Optimized image exceeds storage limit: ${jpeg.length}`);
      return jpeg;
    } catch (error) {
      lastError = error;
      if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 1500 * attempt * attempt));
    }
  }
  throw lastError;
}

async function uploadImage(userId, number, bytes) {
  const objectPath = `ai-generated-test/${userId}/photo-${number}.jpg`;
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/profile-photos/${objectPath}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "image/jpeg", "x-upsert": "true" },
    body: bytes,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Storage upload ${response.status}: ${text.slice(0, 900)}`);
  const verify = await fetch(`${SUPABASE_URL}/storage/v1/object/profile-photos/${objectPath}`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  if (!verify.ok) throw new Error(`Storage read-back failed for ${objectPath}: HTTP ${verify.status}`);
  return `${SUPABASE_URL}/storage/v1/object/public/profile-photos/${objectPath}`;
}

async function processProfile(profile, sequence) {
  const existingExtras = profile.profile_extras && typeof profile.profile_extras === "object" ? profile.profile_extras : {};
  const existingGallery = Array.isArray(existingExtras.extraPhotos) ? existingExtras.extraPhotos : [];
  if ((profile.avatar_url || "").includes("/ai-generated-test/") &&
      existingGallery.some((url) => typeof url === "string" && url.includes("/ai-generated-test/"))) {
    return { sequence, email: profile.email, photos: 2, skipped: true };
  }
  const identity = identityFor(profile, sequence);
  const [photo1, photo2] = await Promise.all([
    generateImage(promptFor(identity, 0)),
    generateImage(promptFor(identity, 1)),
  ]);
  const [url1, url2] = await Promise.all([
    uploadImage(profile.id, 1, photo1),
    uploadImage(profile.id, 2, photo2),
  ]);

  const extras = profile.profile_extras && typeof profile.profile_extras === "object" ? profile.profile_extras : {};
  const nextExtras = { ...extras, extraPhotos: [url2] };
  const patchSettings = await fetch(`${SUPABASE_URL}/rest/v1/member_settings?user_id=eq.${profile.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({ profile_extras: nextExtras }),
  });
  const settingsText = await patchSettings.text();
  if (!patchSettings.ok || settingsText === "[]") {
    throw new Error(`Could not associate gallery photo for ${profile.email}: ${settingsText.slice(0, 900)}`);
  }

  const patchProfile = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${profile.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({ avatar_url: url1 }),
  });
  const profileText = await patchProfile.text();
  if (!patchProfile.ok || profileText === "[]") {
    throw new Error(`Could not set avatar for ${profile.email}: ${profileText.slice(0, 900)}`);
  }
  return { sequence, email: profile.email, photos: 2, bytes: [photo1.length, photo2.length] };
}

async function main() {
  const users = await getLoadTestUsers();
  if (users.length !== 1700) throw new Error(`Expected exactly 1,700 load-test accounts; found ${users.length}. Refusing to continue.`);
  let selected;
  if (MODE === "sample") selected = users.slice(0, 1);
  else if (MODE === "1") selected = users.filter((u) => u.sequence >= 1 && u.sequence <= 850);
  else if (MODE === "2") selected = users.filter((u) => u.sequence >= 851 && u.sequence <= 1700);
  else if (MODE === "auto") selected = users;
  else throw new Error(`Invalid PHOTO_BATCH_MODE: ${MODE}`);
  if (MODE !== "auto" && selected.length !== (MODE === "sample" ? 1 : 850)) throw new Error(`Expected correct batch size; selected ${selected.length}`);

  const ids = selected.map((u) => u.id);
  const profileMap = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const inList = `(${chunk.join(",")})`;
    const [profiles, settings] = await Promise.all([
      api(`/rest/v1/profiles?select=id,gender,birth_date,avatar_url&id=in.${encodeURIComponent(inList)}`),
      api(`/rest/v1/member_settings?select=user_id,profile_extras&user_id=in.${encodeURIComponent(inList)}`),
    ]);
    const settingsMap = new Map(settings.map((s) => [s.user_id, s.profile_extras]));
    for (const profile of profiles) {
      const user = selected.find((u) => u.id === profile.id);
      if (!user) continue;
      profileMap.set(profile.id, { ...profile, profile_extras: settingsMap.get(profile.id) || {}, email: user.email });
    }
  }
  if (profileMap.size !== selected.length) throw new Error(`Expected ${selected.length} profiles; found ${profileMap.size}`);

  const isAlreadyComplete = (profile) => {
    if (!profile) return false;
    const gallery = Array.isArray(profile.profile_extras?.extraPhotos) ? profile.profile_extras.extraPhotos : [];
    return (profile.avatar_url || "").includes("/ai-generated-test/") &&
      gallery.some((url) => typeof url === "string" && url.includes("/ai-generated-test/"));
  };
  if (MODE === "auto") {
    const firstBatch = users.filter((u) => u.sequence >= 1 && u.sequence <= 850);
    const pendingFirst = firstBatch.filter((u) => !isAlreadyComplete(profileMap.get(u.id)));
    selected = pendingFirst.length
      ? pendingFirst
      : users.filter((u) => u.sequence >= 851 && u.sequence <= 1700 && !isAlreadyComplete(profileMap.get(u.id)));
    if (!selected.length) {
      console.log(JSON.stringify({ mode: MODE, complete: true, batch1: "complete", batch2: "complete" }));
      return;
    }
    console.log(`AUTO resume: processing ${selected.length} pending profiles in batch ${selected[0].sequence <= 850 ? 1 : 2}`);
  }

  let cursor = 0;
  let completed = 0;
  let quotaReached = false;
  const failures = [];
  async function runner() {
    while (true) {
      if (quotaReached) return;
      const index = cursor++;
      if (index >= selected.length) return;
      const user = selected[index];
      const profile = profileMap.get(user.id);
      try {
        const result = await processProfile(profile, user.sequence);
        completed++;
        if (result.skipped) console.log(`SKIPPED ${completed}/${selected.length}: account ${result.sequence} already has its two generated photos`);
        else console.log(`SUCCESS ${completed}/${selected.length}: account ${result.sequence}, 2 photos, ${result.bytes.join("+")} bytes`);
      } catch (error) {
        const message = String(error.message || error);
        failures.push({ sequence: user.sequence, email: user.email, error: message });
        console.error(`FAILED account ${user.sequence}: ${message}`);
        if (/HTTP 429|daily (usage|limit)|quota|neurons exhausted|usage limit/i.test(message)) {
          quotaReached = true;
          console.log("Cloudflare daily AI allowance reached; stopping cleanly so the next scheduled run can resume.");
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, selected.length) }, runner));
  console.log(JSON.stringify({ mode: MODE, selected: selected.length, completed, failed: failures.length, pausedForQuota: quotaReached, failures }, null, 2));
  if (failures.length && !quotaReached) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
