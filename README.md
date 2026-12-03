# Job Track Stat

A private, self-hosted job-application tracker. Paste a job link to start tracking it, and your Gmail keeps its status and assessment deadlines up to date.

## Why

Because nothing says "dream career" like a spreadsheet with 14 colour-coded columns, last updated three rejections ago. I got tired of lovingly documenting my own ghosting by hand, so I did the mature thing and vibe coded my way out of it. The rejections are now fully automated. You're welcome.

## What it does

- Reads the company, role, location and closing date from a job link
- Moves jobs through applied, assessment, interview, offer and rejected as emails arrive
- Saves assessment links and deadlines, including relative ones such as "within 5 days"
- Asks you to review anything it is unsure about
- One user, one password. Each person runs their own copy

Built with Next.js and React, Postgres on Supabase, Google Apps Script and any OpenAI-compatible LLM with JSON schema output (Groq by default). It is designed to fit in free tiers.

## Setup

Every key and password belongs in your host's settings or `.env.local`, never in the repo.

1. **Supabase:** create a project. In *SQL Editor*, paste and run [db/schema.sql](db/schema.sql) once. Under *Connect*, copy the **Transaction pooler** string (port 6543) and put your database password in it. This is `DATABASE_URL`.
2. **Groq:** create a key at console.groq.com for `LLM_API_KEY`. Review its data controls, where you can turn on Zero Data Retention.
3. **Secrets:** run this twice, for `SESSION_SECRET` and `INGEST_SECRET`:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Choose a long, unique `APP_PASSWORD` (12+ characters).
4. **Vercel:** fork and import this repo, add the variables from [.env.example](.env.example) and deploy. Set `APP_TIMEZONE` to your own time zone, and pick a function region near your database.
5. **Gmail:** at script.google.com, in the account that receives your application emails:
   1. Create a project and replace `Code.gs` with [gmail/Code.gs](gmail/Code.gs).
   2. In *Project Settings*, show `appsscript.json` in the editor, then replace it with [gmail/appsscript.json](gmail/appsscript.json).
   3. In *Project Settings > Script properties*, add `APP_URL` (your site's address, with no path) and `INGEST_SECRET`.
   4. In the editor, choose `install` in the function dropdown and press *Run*. Google warns that the app is unverified because it is your own.

Open pages refresh every 20 seconds and Gmail is checked every 5 minutes. The footer shows the last sync.

## Privacy

The script has read-only access to Gmail. It searches for tracked companies and known assessment platforms, from 3 days before your first job was added. Matches that also contain job-related words are sent to your site, and to your LLM provider if they match a job. The database keeps the sender, subject, a one-sentence summary and a link to the email, not its body. Mail judged irrelevant keeps only its id.

LLMs make mistakes. Check important deadlines against the original email.

## Development

```
npm install
npm test
npm run dev    # needs .env.local
```

## License

[MIT](LICENSE)
