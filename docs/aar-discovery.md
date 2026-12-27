# Optional AAR anime discovery

On Search, expand **Anime discovery with AAR** and enter your own AAR API key. Register at https://aarecords.tech/signup for a free tier with daily quotas. Keys are available in https://aarecords.tech/dashboard; current limits are at https://aarecords.tech/pricing. An AAR subscription is optional.

Search a story, theme, or mood description. Recommendations accepts one to five titles or public IDs separated by commas, for example `Steins;Gate, al:1`. Use AniList/MAL IDs for ambiguous titles or titles containing commas. Similar uses the canonical AAR work ID and excludes the seed franchise.

Results use the existing `/anime/mal:ID` detail route with verified positive MAL IDs. The client requests only the SFW anime catalog, even in adult mode, and discards unmapped, malformed, duplicate, or explicitly adult entries. Discovery is separate from Tatakai's ordinary catalog filters and history-personalized recommendations; those filters are not sent to AAR. No playback, downloads, or library changes are started automatically. Resolving a detail page still requires Tatakai's existing content backend.

The API key stays in Search-page memory. Forget key or leaving Search clears it. It is not saved to local/session storage, app configuration, backups, URLs, or logs. Only explicitly submitted descriptions or seeds go directly to https://api.aarecords.tech. Watch history, library, account credentials, and taste profiles are not uploaded. AAR is operated by this contribution's author. See https://aarecords.tech/privacy.

Requests have a 30-second timeout, reject redirects, never retry automatically, and wait 1.05 seconds after the previous response before the next sequential call. Closing the panel cancels pending work; an upstream request already accepted may still consume quota. A rate/quota error is displayed without exposing upstream error bodies or keys.

Run focused protocol tests with `bun test src/components/search/aar/client.test.ts`. Interface text is included in English, Spanish, and Japanese. Native desktop/mobile binaries, private backend detail resolution, and the complete application test suite need their own environment and validation.
