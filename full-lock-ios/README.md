# Full Lock for iPhone and iPad

The App Store edition of Full Lock: the web game in `../full-lock`, without the parts that only make sense on a web page and without vehicles whose licence does not allow a shop, inside a native app.

You do not need a Mac. GitHub builds the app and sends it to Apple.

## What only you can do

1. **Join the Apple Developer Program**: https://developer.apple.com/programs/enroll/ (99 USD a year). You have to be of legal age, or a parent joins and publishes for you.
2. **Pick a public e-mail address** for players and for Apple, best a new mailbox. Put it and the name you want to appear under into `app/config.json` (`support` and `maker`), then run `node tools/site.mjs`.
3. **Put the public pages online**: the folder `../full-lock-app` has to be on the `main` branch. Apple opens the privacy policy and the help page during the review.
4. **Accounts, if you want them**: follow `../full-lock/ACCOUNTS.md`, then run `node tools/site.mjs` again.

## Getting it into the App Store

1. **Register the app's ID**: https://developer.apple.com/account/resources/identifiers , plus sign, **App IDs**, **App**. Description `Full Lock`, Bundle ID **Explicit** `io.github.wraktz-ai.fulllock`. Tick **Declared Age Range**.
2. **Make the entry**: https://appstoreconnect.apple.com , **Apps**, plus sign, **New App**. Copy the values from `store/LISTING.md`.
3. **Make a key** so that GitHub may upload: App Store Connect, **Users and Access**, **Integrations**, **App Store Connect API**, **Team Keys**, plus sign, access **Admin**. Download the file; that works only once.
4. **Give GitHub the key**: in this repository **Settings**, **Secrets and variables**, **Actions**, **New repository secret**, four times:

   | Name | Value |
   | --- | --- |
   | `ASC_KEY_P8` | the whole text of the downloaded file |
   | `ASC_KEY_ID` | the Key ID next to the key |
   | `ASC_ISSUER_ID` | the Issuer ID above the list |
   | `APPLE_TEAM_ID` | https://developer.apple.com/account , **Membership details**, Team ID |

   Never put any of these into a file or a chat.
5. **Upload**: **Actions**, **Full Lock to App Store Connect**, **Run workflow**. After about half an hour the build shows up in App Store Connect under **TestFlight**. The button appears once the workflow files are on the `main` branch.
6. **Try it on your own iPhone** with the TestFlight app before you send it to Apple. Nobody has run it on a real device yet. Please try at least: sound with and without the silent switch, tilt steering, a sticker from the camera, an online meet with a second phone, and a long drive to see how warm it gets.
7. **Fill in the forms** with `store/ANSWERS.md`, drag in the pictures from `store/screenshots`, choose the build, and press **Add for Review**.

## Looking after it

- **Reports** about players come by e-mail. The house rules promise a look within 24 hours. To shut somebody out, add the "Player number" from the report to `../full-lock-app/bans.json`, for example `["k3m9…"]`, and put it on `main`.
- **A new version**: change the game, run the workflow with a higher version number.
- **Every April** Apple asks for its newest tools. The workflow uses the newest Xcode by itself.

## How it is made

| | |
| --- | --- |
| `app/names.mjs` | which cars, motorcycles and engines are in, and what their files are called |
| `app/legal.js` | privacy policy, house rules and help, for the app and the website |
| `app/config.json` | name, version, addresses |
| `img/`, `sky/`, `tex/` | the few pictures that differ from the web game |
| `FullLock/`, `Config/` | the native app |
| `tools/build.mjs` | makes `Game/` out of all that and stops if a real brand or web wording is left |
| `tools/pictures.mjs`, `screenshots.mjs`, `art.mjs` | shoot the pictures |
| `tools/site.mjs`, `rights.mjs` | write the public pages and the list of rights |
| `tools/simtest.sh` | lets the app test itself in the simulator |

With a Mac: `node tools/build.mjs`, then open `FullLock.xcodeproj`.
