# Public Road-Camera Data Sources, Terms & Guardrails

This document records the official terms, registration steps, attribution requirements, rate limits, and conservative project guardrails for external public road-camera feeds supported by this repository.

---

## 1. Transport for London (TfL) — JamCams & Unified API

- **Source Name:** Transport for London (TfL) Open Data — JamCams (`Place/Type/JamCam`)
- **Official Terms & Conditions:** [https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service)
- **Developer Portal & Registration:** [https://api-portal.tfl.gov.uk/](https://api-portal.tfl.gov.uk/)
- **Open Data Catalogue:** [https://tfl.gov.uk/info-for/open-data-users/our-open-data](https://tfl.gov.uk/info-for/open-data-users/our-open-data)

### Registration & Credentials
From the official TfL API Portal (`https://api-portal.tfl.gov.uk/`):
> *"To use the Unified API, it is recommended to register for an account... Once signed in, you should click on the Products section... where you can create a subscription for the 500 requests data plan... When making an API request, please append the `app_key` as a query parameter to your requests. Please ignore any references to passing the `app_id` as this is no longer required."*

Configure credentials strictly via environment variables (never committed, never logged):
- `TFL_APP_KEY` — TfL API Portal subscription key (`app_key` query parameter).
- `TFL_APP_ID` — Optional legacy parameter if needed (`app_id`).

### Required Attribution
From TfL's **Transport Data Service** licence (`https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service`):
> *"Acknowledge TfL as the source of the Information by including the following attribution statement ‘Powered by TfL Open Data’"*
>
> *"Acknowledge that this Information contains Ordnance Survey derived data by including the following attribution statement: ‘Contains OS data © Crown copyright and database rights 2016’ and Geomni UK Map data © and database rights [2019]"*

When displaying TfL JamCam feeds or geospatial data in the UI, this project displays **`Powered by TfL Open Data`** (and OS / Geomni notice where applicable).

### Rate Limits & Refresh Cadence
From TfL's **Transport Data Service** licence:
> *"Limit traffic requests up to a maximum of 500 calls per minute per data feed. TfL reserves the right to throttle or limit access to feeds when it is believed the overall service is being degraded by excessive use"*

- **Camera list caching:** This application caches `Place/Type/JamCam` responses in memory (`PUBLIC_CAMERAS_CACHE_TTL_S`, default `300` seconds) and backs off exponentially on HTTP 420/429/5xx or network errors.
- **Media refresh cadence:** TfL JamCam media (rolling ~11 s MP4 clips and JPEG stills hosted on `s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/`) are not continuous live RTSP streams; they update roughly every **3 to 5 minutes**. Snapshot polling in this application defaults to **180 seconds** (3 minutes) for JamCam URLs so requests do not poll faster than the source updates.

### Key Conditions & What Is Not Allowed
From TfL's **Transport Data Service** licence:
> *"These licence terms and conditions apply to TfL’s free transport data service and are based on version 2.0 of the Open Government Licence with specific amendments for Transport for London (the ‘Licence’)."*
>
> *"Ensure our intellectual property rights, including all logos, design rights, patents and trademarks, are protected by following our design and branding guidelines"*
>
> *"This Licence does not: Transfer any intellectual property rights in the Information to You or any third party; Include personal data in the Information; Provide any rights to use the Information after this Licence has ended; Grant any rights to use any other intellectual property rights...; or permit You to: Use data from the Oyster, Congestion Charging and Santander Cycles websites to populate or update any other software or database or Use any automated system, software or process to extract content and/or data, including trawling, data mining and screen scraping in relation to the Oyster, Congestion Charging and Santander Cycles websites..."*
>
> *"This Licence does not grant You any right to use the Information in a way that suggests any official status or that TfL endorses You or Your use of the Information."*
>
> *"The Information is licensed ‘as is’ and TfL excludes all representations, warranties, obligations and liabilities in relation to the Information... TfL does not guarantee the continued supply of the Information."*

### Unclear Points & Conservative Project Guardrails
- Although the general Transport Data Service licence grants broad rights to *"Copy, publish, distribute and transmit the Information"*, the Transport Data Service page does not separately clarify long-term archival or redistribution rules specifically for roadside JamCam video/image stills containing identifiable vehicles or pedestrians.
- Because of that ambiguity and privacy considerations, this project **disables saving evidence clips, snapshots, and PDF dossiers to disk for external feeds by default** (`EXTERNAL_FEED_SAVE_EVIDENCE=false`) and **disables external Telegram/Slack/Email/Webhook alerts by default** (`EXTERNAL_FEED_ALLOW_ALERTS=false`).

---

## 2. California Department of Transportation (Caltrans) — CWWP2

- **Source Name:** Caltrans Commercial Wholesale Web Portal 2 (CWWP2) CCTV Feed
- **Documentation & Status Link:** [https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm](https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm)
- **Expected Attribution:** `Data provided by Caltrans CWWP2`

### Verification Note (Unverified Direct Terms)
- Direct HTTP requests from this environment to `https://cwwp2.dot.ca.gov` timed out (`URLError: <urlopen error timed out>` across multiple attempts), so the current live Caltrans terms text and refresh cadence could **not** be read directly from the portal in this session.
- Until verified directly on `cwwp2.dot.ca.gov`, treat Caltrans feeds as **unverified terms**: evidence saving (`EXTERNAL_FEED_SAVE_EVIDENCE=false`) and external alerting (`EXTERNAL_FEED_ALLOW_ALERTS=false`) remain disabled by default, snapshot polling is conservatively capped at 60 s, and users should verify Caltrans Conditions of Use directly before enabling any storage or redistribution.
