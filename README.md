# My Daily Dashboard - Vercel + Drive Sheet

Google Apps Script nahi hai. App Vercel par chalegi, `/api/state` backend Drive Sheet me data save karega.

## Deploy steps

1. Is folder ko GitHub repo me upload karke Vercel me Import karo, ya folder me `vercel --prod` chalao.
2. Google Cloud Console me project select karo.
3. **Google Sheets API** enable karo.
4. **IAM & Admin > Service Accounts** me service account banao.
5. Us service account ki **JSON key** download karo.
6. Drive Sheet kholo aur service account email (`...@....iam.gserviceaccount.com`) ko **Editor** share karo.
   Sheet: https://docs.google.com/spreadsheets/d/1AQX0rgJoWJZGR5bR_uaLVNJDdc2qxCpV52eSCLyIbz0/edit
7. Vercel project me **Settings > Environment Variables** me ye dalo:

```text
GOOGLE_SERVICE_ACCOUNT_EMAIL=service-account-email
GOOGLE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n
GOOGLE_SHEET_ID=1AQX0rgJoWJZGR5bR_uaLVNJDdc2qxCpV52eSCLyIbz0
APP_PASSKEY=app-ke-Drive-Sync-panel-wala-passkey
```

8. Vercel me **Redeploy** karo.
9. App kholo. Upar **Drive Sync** me **Save & Test** dabao. Passkey app me ready bhara hai, wahi passkey `APP_PASSKEY` me dalna hai.
10. **Drive Saved ✓** aaya matlab data Drive Sheet me ja raha hai.

## Notes

- Private key sirf Vercel Environment Variables me dalni hai. App, GitHub ya chat me mat bhejna.
- `AppState` tab full app data rakhta hai, use manually edit mat karo.
- Reminders, QuickNotes, Events, CalendarNotes, Spanish, Expenses, FocusTasks, Habits, Links, Notepad aur Settings tabs readable form me auto update honge.
- Dusre device par same Vercel URL khologe to Drive wala data load hoga.
