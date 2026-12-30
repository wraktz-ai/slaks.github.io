# Player accounts

Players can make an account with an e-mail address and a password. It keeps a copy of their garage, so they can carry on on another device. Nobody needs one to play. The website and the App Store edition use the same accounts.

The accounts run on Firebase, a free service by Google. There is no server to look after. The game shows no account button until `js/service.js` names a project.

## Switching it on (about ten minutes, free)

1. Go to https://console.firebase.google.com and sign in with a Google account. Choose **Create a project** and give it any name, for example `full-lock`. Say no to Google Analytics.
2. **Authentication**, **Get started**, **Email/Password**: switch it on and save. Leave "Email link" off.
3. **Realtime Database**, **Create database**. Pick the location where the garages will be kept (Belgium for players in Europe). Start in **locked mode**.
4. In the database, open **Rules**, replace everything there with the text of `accounts.rules.json`, and choose **Publish**. Without this nobody can save.
5. **Project settings** (the gear), **General**, **Your apps**: add a web app (`</>`), any nickname, no hosting. It shows a piece of code. Two values matter: `apiKey` and `databaseURL`.
6. Put them into `js/service.js`:

   ```js
   export const SERVICE = { key: 'AIza…', db: 'https://….firebasedatabase.app' };
   ```

   Both are public by design. They only say which project to talk to. What a player may read or write is decided by the rules from step 4.
7. Run `node tools/stamp.mjs`, then `node ../full-lock-ios/tools/site.mjs`, which adds the account part to the privacy policy.

Worth doing as well, under **Authentication**, **Settings**:

- **Password policy**: at least 8 characters.
- **User actions**: leave "Email enumeration protection" on.
- **Templates**: the name that players see as the sender of the letters.

Leave the key as Google made it. If you limit it to certain websites, the iPhone app can no longer use it.

## What is kept, and what is not

| In the account | Only on the device |
| --- | --- |
| E-mail address, scrambled password (both with Google) | Settings, controls, graphics |
| Driver name, cars, parts, liveries, cash, stars, records | Pictures on cars |
| | Player number and blocked players for the meets, age answer |

- One entry per player, `saves/<account>`, packed, up to about 0.9 MB. A normal garage is a few kB. The free plan holds 1 GB and 10 GB of downloads a month.
- Every save has a number. The rules only take the next one, so an old device cannot wipe out a newer garage. When two devices went on separately, the player picks which garage to keep.
- Cars that only one edition has stay in the account untouched.
- Sandbox try-outs are never saved to the account.
- Deleting the account in the game removes the entry and the sign-in at once.

## Looking after it

- Somebody writes that they want their data or want it deleted: find them under **Authentication**, **Users**. Their account number is the name of their entry in the database.
- Closing an account that breaks the rules: **Authentication**, **Users**, **Disable account**.
- A demo account for App Review: make one in the game with an address you own, and put it into the review notes.

## Trying it out without a project

The Firebase emulators run the same service on your own computer: `firebase emulators:start --only auth,database`, with `accounts.rules.json` as the database rules. For a test copy, `service.js` may also hold `auth` and `token` addresses that point there.
