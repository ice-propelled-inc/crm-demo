"""Create or update the demo Vapi assistant of one business set and point the Vapi SIP number at it.

Business sets: "dental" (docs/agent-config.json and docs/schedule.json) or a folder in
docs/crm-demo-local/businesses (sushi, plumber, locksmith). Each set gets its own assistant
("<name> demo"); its server URL carries ?biz=<set>, so the backend uses that set's services and schedule.
The Vapi SIP number (VAPI_SIP_URI) that Twilio forwards unanswered calls to answers with the assistant
deployed last: deploying a set switches the phone line to it.

The desk now creates and updates the assistants itself (admin Edge Function, docs/demo-process.md 10.7), with the
agent harness edited on the desk. This script does not read the harness: after it runs, save the business on the desk
to bring back the harness settings.

Usage:
    $env:VAPI_API_KEY = "<private API key from the Vapi dashboard>"
    python scripts/deploy_vapi_assistant.py                       # dental
    python scripts/deploy_vapi_assistant.py --business sushi      # sushi restaurant
    python scripts/deploy_vapi_assistant.py --business plumber --dry-run   # print the payload only
    python scripts/deploy_vapi_assistant.py --business locksmith --no-sip  # assistant only, phone line unchanged

Shared values are read from supabase/.env (same file as the Edge Function secrets):
    VAPI_SECRET, VAPI_SIP_URI, FUNCTIONS_PUBLIC_URL
Optional (environment or supabase/.env):
    VAPI_MODEL_PROVIDER (default openai), VAPI_MODEL (default gpt-4o-mini),
    VAPI_VOICE_PROVIDER (default vapi), VAPI_VOICE_ID (default Elliot),
    ADMIN_TRANSFER_SIP (default sip:admin@transfer.invalid; Twilio handles the REFER, the target is not dialled)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Languages of the assistant (agent-config.json "languages"), as in supabase/functions/_shared/languages.ts.
LANGUAGES = {"en": "English", "zh": "Mandarin Chinese", "fr": "French", "ru": "Russian"}


def business_languages(config: dict) -> list[str]:
    langs = list(dict.fromkeys(c for c in config.get("languages") or [] if c in LANGUAGES))
    return langs or ["en"]


def language_rule(langs: list[str]) -> str:
    names = [LANGUAGES[c] for c in langs]
    text = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    if len(langs) == 1:
        return f"Languages: speak only {text}. If the caller uses another language, say politely in {text} that you can help only in {text}."
    return (f"Languages: you speak {text}. Always reply in the language the caller uses, and change the language when the "
            f"caller changes it. If the caller uses another language, say in English that you can help in {text}. The data "
            "below is in English: translate it in your replies. Use the ids, dates (YYYY-MM-DD), times (HH:MM) and tool "
            "arguments exactly as defined.")
API = "https://api.vapi.ai"
BUSINESSES = ROOT / "docs" / "crm-demo-local" / "businesses"
NOW = '{{"now" | date: "%A, %B %d, %Y, %I:%M %p", "TZ"}}'
# Vapi fills {{customer.number}} on phone calls only; a web call (fake caller page) has no caller ID.
CALLER = '{{customer.number | default: "unknown"}}'
CALLER_LINE = (f"Caller phone number (caller ID): {CALLER}. If it is unknown (web call), use caller_phone from the "
               "update_call_state result; if that is empty too, ask for the number. Never say or store a placeholder.")


def business_dir(business: str) -> Path:
    if business == "dental":
        return ROOT / "docs"
    d = BUSINESSES / business
    if not (d / "agent-config.json").exists():
        known = ", ".join(["dental"] + sorted(p.name for p in BUSINESSES.iterdir() if (p / "agent-config.json").exists()))
        sys.exit(f"Unknown business set {business!r}. Known: {known}")
    return d


def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    env_file = ROOT / "supabase" / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    values.update({k: v for k, v in os.environ.items() if k.startswith(("VAPI_", "FUNCTIONS_", "ADMIN_"))})
    return values


def build_prompt(config: dict, schedule: dict) -> str:
    """Phone prompt of any business set. Same content as agentPrompt() in supabase/functions/_shared/prompt.ts,
    which rebuilds it when the administrator saves clinic data on the page."""
    info = config.get("clinic") or config["business"]
    now = NOW.replace("TZ", info["timezone"])
    labels = config.get("labels", {})
    handoff = config["handoff"]
    rules = [r for v in config["rules"].values() for r in (v if isinstance(v, list) else [v])]
    doctors = schedule.get("doctors") or schedule.get("resources") or []
    intro = (config["prompts"]["agent"].replace("{clinic.name}", info["name"]).replace("{business.name}", info["name"])
             .replace("{{now}}", now).replace("{{customer.number}}", CALLER))
    lines = [
        intro,
        "Be warm, brief and clear: one question at a time, short sentences, no lists or markdown.",
        language_rule(business_languages(config)),
        f"Current date and time: {now}.",
        CALLER_LINE,
        "",
        "## Rules",
        *[f"- {r}" for r in rules],
        "- Use only the knowledge base and the services list below. Never invent prices, names or slots.",
        "- Always get slots from get_free_slots and book only slots it returned. Dates are YYYY-MM-DD, times HH:MM, local time.",
        "- If a tool returns an error, follow what the error says.",
        "- Report every answer as soon as the caller gives it: call update_call_state with that field (field ids below), "
        "even when the caller answers out of order. Do not keep a field for book_slot only.",
        "- Names: never guess or invent a name. If you did not hear it clearly or it is unusual, ask the caller to spell it letter by letter, then read it back. Store it exactly as spelled.",
        "- Unclear speech: if the caller's words make no sense in context (the speech recognition can turn unclear speech into random words), do not guess. Say politely, in the language of the conversation, that you didn't quite catch that and ask the caller to say it again.",
        "- Corrections: when the caller corrects any detail, even after booking, call update_call_state with the corrected field at once and confirm it; a booked appointment is updated too (for a new time or service use reschedule).",
        "",
        "## Handoff",
        "Hand over when:",
        *[f"- {t['description']} (handoff_reason: {t['id']})" for t in handoff["triggers"]],
        *[f"- {s}" for s in handoff.get("urgent_case_steps") or handoff.get("handoff_steps") or []],
        f'Before the handoff, call update_call_state with stage handoff and the handoff_reason, then say: "{handoff["say_before_transfer"]}"',
        "and call transferCall.",
        *([f"If the handoff is not possible: {handoff['admin_busy_or_offline']}"] if handoff.get("admin_busy_or_offline") else []),
        "",
        "## Funnel stages (id: label)",
        *[f"- {s['id']}: {s['label']}" for s in config["funnel_stages"]],
        "",
        "## Script (step id / stage: what to say or do)",
        *[f"- {s['step']} / {s['stage']}{' (when ' + s['when'] + ')' if s.get('when') else ''}: {s.get('say') or s.get('goal')}"
          for s in config["script"]],
        "",
        "## Fields for update_call_state and book_slot (field id: label)",
        *[
            f"- {f['id']}: {f['label']}{' (required)' if f['required'] else ' (optional)'}"
            + (f" - {f['note']}" if f.get("note") else "")
            for f in config["appointment_fields"]
        ],
        "",
        f"## Services (service_id: name, price in {info['currency']}, duration)",
        *[
            f"- {s['id']}: {s['name']}, {s['price_min']}-{s['price_max']}"
            + (f" ({s['price_note']})" if s.get("price_note") else "")
            + f", about {s['duration_min']} min"
            + (f", {s['speciality']}" if s.get("speciality") else "")
            + (", urgent" if s["urgent"] else "")
            for s in config["services"]
        ],
        "",
        f"## {labels.get('resources', 'Doctors')} ({labels.get('resource_field', 'doctor')} id: name, speciality)",
        *[f"- {d['id']}: {d['name']}, {d.get('speciality_label', '')} ({d['speciality']})" for d in doctors],
    ]
    menu = config["knowledge_base"].get("menu")
    if menu:
        lines += ["", f"## Menu (prices in {info['currency']})",
                  *[f"- {m['name']}, {m['price']}" + (f" - {m['description']}" if m.get("description") else "") for m in menu]]
    # Catalog (the breeder's puppies): the same text as supabase/functions/_shared/prompt.ts.
    catalog = [x for x in config.get("catalog") or [] if x.get("name") and x.get("status") != "sold"]
    if catalog:
        lines += ["", f"## {labels.get('catalog', 'Catalog')} (the current list from the owner: name, details, status)",
                  "Offer only items with the status available. A reserved item is taken: say so if asked. A coming item is not "
                  "ready yet. Do not promise or hold a specific item: the owner confirms it at the visit or the video call.",
                  *[f"- {x['name']}: " + ", ".join(str(v) for v in [
                      x.get("breed"), x.get("sex"), x.get("colour"),
                      f"born {x['birth_date']}" if x.get("birth_date") else "",
                      f"{x['price']} {info['currency']}" if x.get("price") else "", x.get("note")] if v)
                    + f" - {x['status']}" for x in catalog]]
    lines += ["", "## Knowledge base", *[f"Q: {f['q']}\nA: {f['a']}" for f in config["knowledge_base"]["faq"]]]
    return "\n".join(lines)


# Interruptions need a recognized word, so echo from the speakers, noise or speech the recognizer cannot turn
# into words do not cut the assistant off. Silence hooks: after 8 s the assistant asks politely to repeat,
# unless the caller asked it to wait ("give me a minute"); then it waits and asks after a minute.
# The call ends only after 3 minutes of silence. Same values in supabase/functions/_shared/prompt.ts (VOICE_PLAN).
VOICE_PLAN = {
    "stopSpeakingPlan": {
        "numWords": 1
    },
    "silenceTimeoutSeconds": 180,
    "hooks": [
        {
            "on": "customer.speech.timeout",
            "options": {
                "timeoutSeconds": 8,
                "triggerMaxCount": 10,
                "triggerResetMode": "onUserSpeech"
            },
            "do": [
                {
                    "type": "say",
                    "prompt": "The caller has said nothing for 8 seconds. Conversation so far: {{transcript}}. If the caller's last words asked you to wait or said they need time (for example wait, hold on, give me a minute, one moment, just a second, let me check, let me find it), reply with an empty response: no words at all, they have up to a minute. Otherwise say politely, in the language of the conversation and in one or two short sentences, that you didn't quite catch that, and ask them to say it again."
                }
            ]
        },
        {
            "on": "customer.speech.timeout",
            "options": {
                "timeoutSeconds": 60,
                "triggerMaxCount": 3,
                "triggerResetMode": "onUserSpeech"
            },
            "do": [
                {
                    "type": "say",
                    "prompt": "The caller has said nothing for a minute. Conversation so far: {{transcript}}. In the language of the conversation: if they asked you to wait, ask politely in one short sentence whether they are ready to continue. Otherwise ask politely in one short sentence whether they are still on the line."
                }
            ]
        }
    ]
}


def build_assistant(config: dict, schedule: dict, env: dict[str, str], business: str = "dental") -> dict:
    server = {
        "url": env["FUNCTIONS_PUBLIC_URL"].rstrip("/") + f"/vapi-webhook?biz={business}",
        "headers": {"x-vapi-secret": env["VAPI_SECRET"]},
    }
    tools = [
        {"type": "function", "function": t}
        for t in config["tools"]
        if t["name"] != "transfer_to_admin"  # replaced by Vapi's own transferCall tool
    ]
    tools.append({
        "type": "transferCall",
        "destinations": [{
            "type": "sip",
            "sipUri": env.get("ADMIN_TRANSFER_SIP", "sip:admin@transfer.invalid"),
            "description": config.get("labels", {}).get("admin", "Clinic administrator"),
        }],
    })
    stt = config["speech_to_text"]
    langs = business_languages(config)
    voice = {"provider": env.get("VAPI_VOICE_PROVIDER", "vapi"), "voiceId": env.get("VAPI_VOICE_ID", "Elliot")}
    if voice["provider"] == "vapi":  # version 2 speaks the language of each reply
        voice |= {"version": "2", "language": "auto" if len(langs) > 1 else langs[0]}
    greet = next(s["say"] for s in config["script"] if s["step"] == "greet")
    info = config.get("clinic") or config["business"]
    prompt = build_prompt(config, schedule)
    return {
        "name": f"{info['name']} demo",
        "firstMessage": greet,
        "firstMessageMode": "assistant-speaks-first",
        "model": {
            "provider": env.get("VAPI_MODEL_PROVIDER", "openai"),
            "model": env.get("VAPI_MODEL", "gpt-4o-mini"),
            "temperature": 0.3,
            "messages": [{"role": "system", "content": prompt}],
            "tools": tools,
        },
        "voice": voice,
        "transcriber": {
            "provider": stt["provider"], "model": stt["model"], "language": "multi" if len(langs) > 1 else langs[0], "keyterm": stt["keyterms"],
        },
        "server": server,
        "serverMessages": ["transcript", "status-update", "tool-calls", "end-of-call-report"],
        **VOICE_PLAN,
        "endCallFunctionEnabled": True,
        "artifactPlan": {"recordingEnabled": True},
    }


def call(method: str, path: str, key: str, body: dict | None = None):
    req = urllib.request.Request(
        API + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        # Cloudflare in front of api.vapi.ai rejects the default Python-urllib user agent (error 1010).
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "crm-demo-deploy/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        sys.exit(f"Vapi {method} {path} failed: HTTP {e.code} {e.read().decode(errors='replace')}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--business", default="dental", help="business set: dental (default), sushi, plumber, locksmith")
    parser.add_argument("--no-sip", action="store_true", help="do not point the Vapi SIP number at this assistant")
    parser.add_argument("--dry-run", action="store_true", help="print the assistant payload and exit")
    args = parser.parse_args()

    env = load_env()
    missing = [k for k in ("VAPI_SECRET", "VAPI_SIP_URI", "FUNCTIONS_PUBLIC_URL") if not env.get(k)]
    if missing and not args.dry_run:
        sys.exit(f"Missing in supabase/.env or environment: {', '.join(missing)}")
    if args.dry_run:
        env = {"VAPI_SECRET": "<secret>", "VAPI_SIP_URI": "sip:<name>@sip.vapi.ai",
               "FUNCTIONS_PUBLIC_URL": "https://<ref>.supabase.co/functions/v1", **{k: v for k, v in env.items() if v}}

    folder = business_dir(args.business)
    config = json.loads((folder / "agent-config.json").read_text(encoding="utf-8"))
    schedule = json.loads((folder / "schedule.json").read_text(encoding="utf-8"))
    assistant = build_assistant(config, schedule, env, args.business)

    if args.dry_run:
        shown = json.loads(json.dumps(assistant))
        shown["server"]["headers"]["x-vapi-secret"] = "<hidden>"
        print(json.dumps(shown, indent=2, ensure_ascii=False))
        return

    key = env.get("VAPI_API_KEY")
    if not key:
        sys.exit("Set VAPI_API_KEY (private key from the Vapi dashboard) in the environment.")

    existing = next((a for a in call("GET", "/assistant?limit=100", key) if a.get("name") == assistant["name"]), None)
    if existing:
        result = call("PATCH", f"/assistant/{existing['id']}", key, assistant)
        print(f"Updated assistant {result['id']}")
    else:
        result = call("POST", "/assistant", key, assistant)
        print(f"Created assistant {result['id']}")
    assistant_id = result["id"]
    print(f'Put it in docs/crm-demo-local/config.js: vapiAssistants: {{ {args.business}: "{assistant_id}" }}')
    if args.no_sip:
        return

    sip_uri = env["VAPI_SIP_URI"]
    numbers = call("GET", "/phone-number?limit=100", key)
    number = next((n for n in numbers if n.get("sipUri") == sip_uri), None)
    if number:
        call("PATCH", f"/phone-number/{number['id']}", key, {"assistantId": assistant_id})
        print(f"SIP number {sip_uri} now uses the assistant")
    else:
        created = call("POST", "/phone-number", key, {
            "provider": "vapi", "sipUri": sip_uri, "assistantId": assistant_id, "name": "Twilio forward",
        })
        print(f"Created SIP number {created.get('sipUri', sip_uri)}")


if __name__ == "__main__":
    main()
