#!/usr/bin/env python3
"""Resumable two-batch VELO test-profile image generator.

Database batch RPC provides corrected 18-45 test ages, with 22-35 as the majority.

Generates two distinct, identity-consistent images per fictional adult test profile.
The job is idempotent: stable Storage paths and DB attachment RPCs let later runs
resume safely after the Workers AI daily free allowance is exhausted.
"""
import base64
import io
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from PIL import Image

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
WORKER_URL = os.environ["IMAGE_WORKER_URL"]
GENERATOR_TOKEN = os.environ["GENERATOR_TOKEN"]
BATCH = os.environ.get("IMAGE_BATCH", "auto").strip().lower()
BUCKET = "profile-photos"
MIN_PHOTOS = 2
MAX_IMAGE_BYTES = 4_500_000

class QuotaReached(Exception):
    pass

def request(url, method="GET", data=None, headers=None, timeout=90):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, response.read(), dict(response.headers)
    except urllib.error.HTTPError as exc:
        body = exc.read()
        message = body.decode("utf-8", errors="replace")[:1200]
        if exc.code == 429 or any(x in message.lower() for x in ("daily limit", "neurons", "quota exceeded", "rate limit")):
            raise QuotaReached(message)
        raise RuntimeError(f"HTTP {exc.code} for {url}: {message}") from exc

def api_headers(extra=None):
    h = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}
    if extra:
        h.update(extra)
    return h

def rpc(name, payload):
    url = f"{SUPABASE_URL}/rest/v1/rpc/{name}"
    status, body, _ = request(url, "POST", json.dumps(payload).encode(), api_headers({"Content-Type":"application/json"}))
    return json.loads(body.decode() or "null")

def image_bytes_for_reference(raw):
    with Image.open(io.BytesIO(raw)) as im:
        im = im.convert("RGB")
        im.thumbnail((384, 384))
        out = io.BytesIO()
        im.save(out, format="JPEG", quality=84, optimize=True)
        return out.getvalue()

def optimize_image(raw):
    with Image.open(io.BytesIO(raw)) as im:
        im.verify()
    with Image.open(io.BytesIO(raw)) as im:
        im = im.convert("RGB")
        im.thumbnail((512, 512))
        out = io.BytesIO()
        im.save(out, format="JPEG", quality=88, optimize=True, progressive=True)
        data = out.getvalue()
    if len(data) < 10_000 or len(data) > MAX_IMAGE_BYTES:
        raise RuntimeError(f"optimized image size outside safe bounds: {len(data)}")
    return data

def fetch_public_image(url):
    status, body, _ = request(url, "GET", headers={"User-Agent":"VELO-test-image-pipeline/1.0"})
    if status != 200 or len(body) < 1000:
        raise RuntimeError("existing profile image could not be fetched for identity reference")
    return body

def storage_url(path):
    return f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/" + urllib.parse.quote(path, safe="/")

def existing_object(path):
    url = storage_url(path)
    try:
        _, body, _ = request(url, "GET", headers={"User-Agent":"VELO-test-image-pipeline/1.0"})
        if len(body) > 1000:
            return body
    except Exception:
        return None
    return None

def upload_object(path, image_data):
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/" + urllib.parse.quote(path, safe="/")
    request(url, "POST", image_data, api_headers({
        "Content-Type":"image/jpeg",
        "x-upsert":"true"
    }))
    # Read back the public object; do not attach an unverified URL.
    status, body, _ = request(storage_url(path), "GET", headers={"User-Agent":"VELO-test-image-pipeline/1.0"})
    if status != 200 or len(body) < 1000:
        raise RuntimeError("Storage upload did not pass read-back verification")
    return body

def generate(prompt, reference, seed):
    payload = {"prompt": prompt, "seed": seed}
    if reference:
        payload["referenceImage"] = base64.b64encode(image_bytes_for_reference(reference)).decode("ascii")
    # Use curl for the Cloudflare Worker endpoint. Python urllib's default
    # Python-urllib User-Agent is rejected by Cloudflare Browser Integrity checks
    # (403 / Ray 1010); curl is the same transport that passed the pilot.
    command = [
        "curl", "--silent", "--show-error", "--max-time", "180",
        "--write-out", "\\n__VELO_HTTP_STATUS__%{http_code}",
        "-X", "POST", WORKER_URL,
        "-H", f"Authorization: Bearer {GENERATOR_TOKEN}",
        "-H", "Content-Type: application/json",
        "--data-binary", json.dumps(payload)
    ]
    result = subprocess.run(command, capture_output=True, check=False)
    if result.returncode != 0:
        detail = (result.stderr + result.stdout)[-1200:].decode("utf-8", errors="replace")
        raise RuntimeError(f"image Worker curl failed ({result.returncode}): {detail}")
    marker = b"\n__VELO_HTTP_STATUS__"
    if marker not in result.stdout:
        raise RuntimeError("image Worker response did not include an HTTP status")
    body, status_text = result.stdout.rsplit(marker, 1)
    try:
        status = int(status_text.decode("ascii").strip())
    except ValueError:
        raise RuntimeError("image Worker returned an invalid HTTP status marker")
    body_text = body[:1200].decode("utf-8", errors="replace")
    quota_markers = ("4006", "daily free allocation", "quota exceeded", "rate limit", "neurons")
    if status == 429 or any(marker in body_text.lower() for marker in quota_markers):
        raise QuotaReached(body_text)
    if status != 200:
        raise RuntimeError(f"image Worker returned HTTP {status}: {body_text}")
    return optimize_image(body)

def age_label(age):
    try:
        n = int(age)
        if 18 <= n <= 120:
            return f"{n}-year-old"
    except (TypeError, ValueError):
        pass
    return "adult"

def prompt_for(profile, slot):
    gender = (profile.get("gender") or "").strip().lower()
    if gender in ("woman", "female"):
        identity = "Kenyan woman"
    elif gender in ("man", "male"):
        identity = "Kenyan man"
    else:
        identity = "Kenyan adult person"
    city = (profile.get("city") or "Mombasa").strip()
    age = age_label(profile.get("age_years"))
    if slot == 1:
        scene = "a natural, warm head-and-shoulders portrait in soft daylight, tasteful modern casual clothing, friendly confident expression, softly blurred Kenyan coastal urban background"
        instruction = "Create a believable dating profile portrait, direct camera gaze, realistic skin texture, natural anatomy."
    else:
        scenes = [
            "relaxed smart-casual look at a stylish seaside cafe terrace in Kenya, golden-hour daylight",
            "tasteful summer outfit on a quiet Mombasa beach promenade, ocean softly out of focus",
            "modern casual outfit walking through a leafy city courtyard in Kenya, candid lifestyle photography",
            "neat evening casual outfit in a warmly lit hotel lounge, elegant but understated atmosphere",
            "weekend casual outfit at an outdoor coffee spot, natural candid full upper-body framing"
        ]
        scene = scenes[(uuid.UUID(profile["user_id"]).int + slot) % len(scenes)]
        instruction = "Use the supplied reference as the same exact person: preserve facial identity, age, skin tone, hair, and distinctive features. Change pose, outfit and setting naturally; do not create a different person."
    return (
        f"Photorealistic profile photograph of a fictional {age} {identity}, clearly an adult. "
        f"{scene}. {instruction} Authentic East African appearance, natural proportions, tasteful non-revealing fashion, "
        f"high-end real photography, no text, no watermark, no logos, no collage, no other people. "
        f"Setting inspired by {city}, Kenya."
    )

def attach(profile_id, url):
    return rpc("velo_attach_test_profile_photo", {"p_user_id":profile_id, "p_photo_url":url})

def process_profile(profile):
    profile_id = str(profile["user_id"])
    avatar = profile.get("avatar_url")
    extras = profile.get("extra_photos") or []
    count = int(profile.get("photo_count") or 0)
    if count >= MIN_PHOTOS:
        return "already-complete"
    # Use an existing image as the identity anchor whenever one exists.
    reference = None
    if avatar:
        reference = fetch_public_image(avatar)
    elif extras:
        reference = fetch_public_image(extras[0])

    while count < MIN_PHOTOS:
        slot = count + 1
        object_path = f"ai-generated-test/{profile_id}/photo-{slot}.jpg"
        url = storage_url(object_path)
        image_data = existing_object(object_path)
        if image_data is None:
            prompt = prompt_for(profile, slot)
            seed = (uuid.UUID(profile_id).int + slot * 7919) % 2_147_483_647
            image_data = generate(prompt, reference, seed)
            image_data = upload_object(object_path, image_data)
        else:
            image_data = optimize_image(image_data)
        attached = attach(profile_id, url)
        if not isinstance(attached, dict) or int(attached.get("photo_count", 0)) < 1:
            raise RuntimeError(f"photo attachment did not confirm for {profile_id}")
        count = int(attached["photo_count"])
        avatar = attached.get("avatar_url") or avatar
        extras = attached.get("extra_photos") or extras
        reference = image_data
        print(f"PROFILE {profile_id}: {count}/{MIN_PHOTOS} images attached", flush=True)
    return "completed"

def main():
    if BATCH not in ("auto", "1", "2"):
        raise SystemExit("IMAGE_BATCH must be auto, 1, or 2")
    batches = [1, 2] if BATCH == "auto" else [int(BATCH)]
    totals = {"completed":0, "already-complete":0, "errors":0, "quota":False, "remaining":0}
    for batch in batches:
        rows = rpc("velo_get_test_image_batch", {"p_batch":batch})
        pending = [p for p in rows if int(p.get("photo_count") or 0) < MIN_PHOTOS]
        print(f"BATCH {batch}: {len(rows)} profiles, {len(pending)} need at least two photos", flush=True)
        for index, profile in enumerate(pending, start=1):
            try:
                result = process_profile(profile)
                totals[result] = totals.get(result, 0) + 1
            except QuotaReached as exc:
                print(f"FREE DAILY AI ALLOWANCE REACHED; stopping cleanly for tomorrow: {str(exc)[:700]}", flush=True)
                totals["quota"] = True
                totals["remaining"] += len(pending) - index + 1
                break
            except Exception as exc:
                totals["errors"] += 1
                print(f"PROFILE ERROR {profile.get('user_id')}: {str(exc)[:900]}", flush=True)
                if "HTTP 401" in str(exc) or "HTTP 403" in str(exc) or "Unauthorized" in str(exc):
                    raise
            if index % 25 == 0:
                print(f"BATCH {batch} PROGRESS: {index}/{len(pending)} pending rows visited", flush=True)
        if totals["quota"]:
            break
    print("FINAL_SUMMARY " + json.dumps(totals), flush=True)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as f:
            f.write("## VELO test profile image generation\n\n")
            f.write(f"- Completed profiles this run: {totals['completed']}\n")
            f.write(f"- Already complete: {totals['already-complete']}\n")
            f.write(f"- Profile errors: {totals['errors']}\n")
            f.write(f"- Stopped at free daily allowance: {totals['quota']}\n")
            f.write(f"- Remaining in current batch at stop: {totals['remaining']}\n")
    if totals["errors"] > 10:
        raise SystemExit(f"Too many profile errors: {totals['errors']}")

if __name__ == "__main__":
    main()
