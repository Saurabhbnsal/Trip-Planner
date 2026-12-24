# Trip planner

A shared phone app for our trips, past and planned: budget, expenses, day plan, bookings and lists. It is plain HTML and JavaScript with no build step, hosted on GitHub Pages. Trip data is never stored in this repo.

## Turn on the website

Repo **Settings > Pages > Deploy from a branch**, then choose `main` and `/ (root)`.

## Turn on sync between two phones

1. Create a project at <https://console.firebase.google.com> (the free Spark plan is enough).
2. **Authentication > Sign-in method**: enable Google.
3. **Authentication > Settings > Authorized domains**: add `saurabhbnsal.github.io`.
4. **Firestore Database**: create a database in production mode.
5. **Firestore > Rules**: paste `firestore.rules`, replace the two example addresses with your own Google emails, and publish. Do this in the console only, because this repo is public.
6. **Project settings > Your apps**: add a web app and copy its config values into `config.js`. These values are not secret; the rules control access.

Until `config.js` is filled in, each phone keeps its own entries. They move into the shared trip at first sign-in.

## Files

- `app.js`: screens and forms
- `money.js`: budget sums
- `store.js`: saving and sync
- `places.js`: India map outlines, simplified from [DataMeet](https://github.com/datameet/maps) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- `sw.js`: offline copy of the app
- `vendor/`: Firebase SDK bundle and the Anek Latin font (SIL Open Font License)
