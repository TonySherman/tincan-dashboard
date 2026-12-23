# tincan-dashboard

An unofficial browser app for a [Tin Can](https://tincan.com) phone: call history on a timeline, missed calls nobody has
followed up, who gets talked to most, phone health, search, date and time-of-day filters, and CSV export.
You can also view contacts, and add, edit and delete the ones that are plain phone numbers, set calling hours
for each weekday, and turn quiet mode on or off.

It runs entirely in the browser and talks straight to Tin Can's API. There is no server of its own.

> [!WARNING]
> This is an unofficial project. I have no affiliation with Tin Can, and Tin Can doesn't endorse or support it.
> It relies on a private API that could change at any time and break this app without notice. Use it at your
> own risk.

```bash
pnpm install
pnpm dev
```

Open the address it prints and sign in with your Tin Can account.

| Command | Does |
| --- | --- |
| `pnpm dev` | Runs the app and reloads it as you edit |
| `pnpm check` | Checks types |
| `pnpm build` | Checks types, then builds static files into `dist/` |
| `pnpm preview` | Serves the built files |

To use it from other devices on your network, add `--host` to `pnpm dev` or `pnpm preview` and open the network
address it prints. For everyday use, put `dist/` on any static file host. It works from a subfolder too.
Use HTTPS if anyone you don't trust shares the network: over plain HTTP they could alter the page and
capture your password.

## How it works

- `src/api.ts` is the API client. The functions at the end of it are the only changes the app can make: contacts,
  weekday calling hours and quiet mode. Tin Can friends and community members are view-only, because no
  capture shows what changing them does.
- Your password isn't stored. Sign-in tokens last about an hour and the app renews them on its own. Each renewal
  is good for another 30 days, so you only sign in again after about a month away.
- You stay signed in until you close the tab, or, with "Keep me signed in", until you sign out. That option saves
  the tokens in local storage, where anyone using the browser, or any other page at the same address
  (such as another project on the same `github.io` name), could read them. Use it on your own devices only.
- Signing out deletes the tokens from the browser. It can't cancel them at Tin Can: the iOS app doesn't
  tell Tin Can about sign-outs either.
- A random device ID is kept in local storage, so each sign-in from a browser isn't seen as a new device.
- The dev server only serves files from `src/`. Keep it that way: traffic captures saved in the main folder
  would contain live passwords.

Set `VITE_API_BASE` when running or building to use a different API, such as a mock.

For Python and Home Assistant, see [tincan-homeassistant](https://github.com/TonySherman/tincan-homeassistant).

## Publishing

[pages.yml](.github/workflows/pages.yml) publishes the app to GitHub Pages on each push to `main`. It's skipped while the
repo is private. To turn it on, make the repo public and choose "GitHub Actions" under Settings > Pages.

## License

[MIT](LICENSE)

## API

This is everything known about the API at `https://api.tincan.com`, worked out from traffic of the iOS app 3.1.6 in
December 2026. It's unofficial, so it may be incomplete or change without notice. It comes from one account
with one phone line. "Not used" marks endpoints this app doesn't call.

[Conventions](#conventions), [Signing in](#signing-in), [Account](#account), [Phone lines](#phone-lines),
[Calls](#calls), [Contacts](#contacts), [Schedule](#schedule), [Devices](#devices),
[Messages and app status](#messages-and-app-status), [Not known](#not-known)

### Conventions

- Send `Authorization: Bearer <token>` with everything except signing in and refreshing. Send bodies as JSON.
- The iOS app also sends `X-App-Version` and `X-App-Platform`. They aren't needed for signing in or reads.
- Browsers can call the API from any site: CORS allows any origin, with the `Authorization` and `Content-Type`
  headers. It doesn't allow the two `X-App` headers.
- `{id}` is a phone line's `subscription_id`. IDs are UUIDs unless noted.
- Timestamps are UTC, like `2026-01-31T15:04:05.000Z`. Phone numbers are like `+15555550123`.
- Most objects also have `created_at`, `updated_at` and `archived_at`, which are left out below.

A successful response wraps its result in `data`:

```json
{ "data": {}, "meta": { "timestamp": "2026-01-31T15:04:05.000Z", "request_id": "<uuid>" } }
```

Errors come in two shapes. A missing or expired token gives a 401 in the first. Invalid input gives a 400 in
the second, where `details` has the useful message:

```json
{ "error": "Unauthorized", "message": "Invalid or expired token" }
```

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "field": "", "message": "Invalid phone number. ..." }]
  },
  "meta": {}
}
```

### Signing in

#### `POST /identity/auth/login`

```json
{ "email": "parent@example.com", "password": "...", "device": "<uuid>" }
```

`device` is a UUID made up by the client and reused each time.

| Field | Type | Notes |
| --- | --- | --- |
| `token` | string | A JWT, good for 1 hour |
| `token_expires` | integer | Unix seconds |
| `refresh_token` | string | Good for 30 days |
| `refresh_token_expires` | integer | Unix seconds |
| `public_id` | UUID | |
| `customer_id` | integer | |
| `email`, `first_name`, `last_name`, `display_name` | string | |

#### `POST /identity/auth/refresh`

```json
{ "refresh_token": "...", "device": "<uuid>" }
```

Returns the same fields as signing in. The refresh token is replaced each time, so save the new one. Send it
without an `Authorization` header.

There's no known sign-out request. The iOS app sends nothing when you sign out.

### Account

#### `GET /user`

| Field | Type | Notes |
| --- | --- | --- |
| `user_id`, `account_id` | UUID | |
| `email`, `phone`, `first_name`, `last_name`, `name` | string | |
| `time_zone` | string | Like `America/New_York` |
| `country` | string | Like `US` |
| `is_admin`, `sms_notifications`, `email_notifications` | boolean | |
| `verification_status` | string | Seen: `none` |
| `settings` | object | `timezone`, `language`, `sms_notifications`, `email_notifications` |
| `account` | object | `id` (integer), `account_id`, `name`, `stripe_customer_id`, `shopify_customer_id`, `country`, `verification_status` |

#### `PATCH /account`

Not used. The iOS app sends this after signing in, with `{ "firestore_uid": ["..."] }`. It returns the account:
`account_id`, `name`, `customer_id`, `stripe_customer_id`, `shopify_customer_id`, `time_zone`, `country`,
`verification_status`.

### Phone lines

#### `GET /subscriptions`

Returns an array of phone lines.

| Field | Type | Notes |
| --- | --- | --- |
| `subscription_id` | UUID | The `{id}` in other paths |
| `caller_id` | string | The line's name |
| `phone_number` | string | |
| `avatar` | URL | |
| `type` | integer | Seen: `2` |
| `dnd_enabled` | boolean | Quiet mode |
| `dnd_until` | timestamp | When quiet mode ends. Left out when it's off |
| `dnd_type` | string | Seen: `user-set` |
| `emergency_enabled` | boolean | |
| `emergency_status` | string | Seen: `enabled` |
| `emergency_address` | object | `external_id`, `street`, `street_secondary`, `city`, `region`, `postal_code`, `country`, `status` (seen: `registered`) |
| `primary_device_type` | string | Seen: `TINCAN` |
| `onboarding_complete`, `is_v2` | boolean | |
| `provider`, `phone_number_id`, `stripe_subscription_id`, `internal_id` | string or null | |

`dnd_until` and `dnd_type` were seen in the response to the request below.

#### `GET /subscriptions/unassigned`

Not used. Returned an empty array.

#### `PATCH /subscription/{id}`

Turns quiet mode on until a time, or off:

```json
{ "dnd_enabled": true, "dnd_until": "2026-01-31T15:34:05.000Z" }
```

```json
{ "dnd_enabled": false, "dnd_until": "" }
```

Returns the line. It may accept other fields, but none have been seen.

#### `GET /subscription/{id}/availability`

| Field | Type | Notes |
| --- | --- | --- |
| `availability` | boolean | Whether the line takes calls right now |
| `until` | timestamp | When that next changes |

### Calls

#### `GET /subscription/{id}/cdrs`

Query: `page` (from 1), `limit` (seen: `50`), `sort_by` (seen: `start_time`), `order` (seen: `desc`).

Returns `records`, `total`, `page`, `totalPages` and `limit`. Records aren't strictly in start-time order.

| Record field | Type | Notes |
| --- | --- | --- |
| `call_id` | string | Not always a UUID |
| `call_type` | string | `incoming`, `outgoing` or `missed` |
| `status` | string | `completed`, `missed` or `voicemail` |
| `start_time` | timestamp | |
| `duration` | integer | Seconds |
| `from_number`, `from_name`, `from_avatar`, `from_routing_id` | string or null | The other person, on incoming and missed calls |
| `to_number`, `to_name`, `to_avatar`, `to_routing_id` | string or null | The other person, on outgoing calls |
| `other_party_is_tincan` | boolean | |

### Contacts

#### `GET /subscription/{id}/contacts/v2`

Query: `request_status`, either `approved` or `pending`. Returns `contacts` and `count`.

| Contact field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | |
| `name` | string | |
| `avatar` | URL | |
| `status` | string | Seen: `approved` |
| `enabled` | boolean | |
| `subscription_id` | UUID or null | |
| `contact_numbers` | array | See below |
| `community_names` | array of strings | Community contacts only |
| `communities` | array | Community contacts only. `name`, and `members` with `community_member_id`, `first_name`, `last_name`, `grade` |
| `contact_id`, `target_phone`, `community_subscription_key` | string | Only on some contacts |

`members` is personal information about other families' children, so don't log or publish it.

| Number field | Type | Notes |
| --- | --- | --- |
| `label` | string | `mobile` (ordinary phone), `tincan` (Tin Can friend) or `community` |
| `phone_number` | string | |
| `favorite` | string or null | Speed dial, `speeddial_1` to `speeddial_4` seen |
| `request_status` | string | Seen: `approved` |
| `enabled` | boolean | |
| `key` | UUID | |
| `dial_plan`, `group_id` | string or null | |
| `contact_number_id`, `contact_id` | UUID | Only on some numbers |

#### `GET /contacts?q={number}`

Looks up a number before adding it. Returns `results`, which was empty for an ordinary phone. It presumably lists
matching Tin Cans, but that hasn't been seen.

#### `POST /subscription/{id}/contacts`

Adds contacts. The body is an array:

```json
[{ "name": "Grandma", "numbers": [{ "phone_number": "5555550123", "label": "mobile" }] }]
```

Numbers outside the US and Canada need a country code. Returns 201 with `created` (how many) and `contacts`. Here a
contact's ID is `contact_id`, not `id`.

#### `PATCH /subscription/{id}/contact/{contact_id}`

```json
{ "name": "Grandma", "numbers": [{ "phone_number": "+15555550123", "label": "mobile" }] }
```

Returns the changed `contact`. What this does to a speed dial number isn't known.

#### `DELETE /subscription/{id}/contact/{contact_id}`

No body. Returns `{ "success": true, "message": "Contact deleted" }` in `data`.

### Schedule

#### `GET /subscription/{id}/time-conditions`

Returns `time_conditions` and `count`. Every type of schedule is listed, and `active` marks the one in use.

| Field | Type | Notes |
| --- | --- | --- |
| `time_condition_id` | UUID | |
| `name` | string | |
| `type` | string | `1` always on, `2` same hours every day, `3` hours for each weekday |
| `active` | boolean | Whether this type is in use |
| `available` | boolean | Whether the line takes calls that day |
| `day` | integer or null | `0` is Sunday |
| `start_time`, `end_time` | string or null | `HH:MM:SS`, in the account's time zone |
| `subscription_id` | integer | Not the UUID used elsewhere |

#### `PATCH /subscription/{id}/time-condition/by-type`

Replaces the whole week. Days left out are turned off. `type` is a number here but a string in responses.

```json
{
  "type": 3,
  "active": true,
  "availabilities": [{ "day": 1, "start_time": "09:00:00", "end_time": "19:00:00" }]
}
```

Returns the updated list as `time_condition`, singular.

### Devices

#### `GET /subscription/{id}/devices`

Returns an array of phones.

| Field | Type | Notes |
| --- | --- | --- |
| `device_id`, `account_id`, `subscription_id` | UUID | |
| `name`, `avatar`, `mac_address` | string | |
| `device_type` | string | Seen: `TINCAN` |
| `provisioning_status` | string | Seen: `provisioned` |
| `device_status` | string | Seen: `online` |
| `telemetry` | object | See below |

| Telemetry field | Type | Notes |
| --- | --- | --- |
| `online` | boolean | |
| `last_connect_at`, `last_disconnect_at`, `last_updated_at` | timestamp | |
| `wifi_rssi` | integer | Signal strength in dBm |
| `sip_status` | string | Seen: `ok` |
| `firmware_version` | string | Like `1.7.7` |
| `hardware_revision` | integer | |
| `ota_status` | string | Seen: `UPDATED` |
| `last_reboot_reason`, `last_restart_cause` | string | |

`online`, `sip_status`, `wifi_rssi`, `firmware_version` and `ota_status` each have a matching `_freshness` timestamp,
presumably when it was last reported.

#### `GET /device/ota-status?subscription_id={id}`

Not used. Firmware update status: `{ "ota_status": "complete" }`.

### Messages and app status

None of these are used here.

| Request | Returns |
| --- | --- |
| `GET /subscription/{id}/in-app-messages` | `messages`, which was always empty |
| `GET /in-app-alerts/active` | `active`, which was always `false` |
| `GET /app-versions/check-upgrade?current_version=3.1.6` | `force_upgrade`, `min_version`, `current_version` |

### Not known

These haven't been captured: switching between schedule types, approving or adding Tin Can friends, setting speed
dial, listening to voicemail, and changing the emergency address or notification settings.

To work one out, capture the iOS app doing it with a tool such as [mitmproxy](https://mitmproxy.org). Captures contain
live passwords and tokens, so never commit or share them. `.gitignore` excludes files named `flows*` and `*.mitm`.
