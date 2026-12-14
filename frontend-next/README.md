# Re-Pair frontend (Next.js)

This import runs the Re-Pair v0.5.0 interface in Next.js. It uses React and shadcn/ui (Base UI, Nova) for public and authentication screens, with the existing signed-in screen renderer mounted inside the Next.js app. The original stylesheet, hash routes, form fields, and API contract are retained. Tailwind CSS v4 and PostCSS are configured. The teacher's Button, Card, Input, Label, Separator, Sheet, and Badge components are included from the official shadcn registry. Button, Input, and Label use the existing CSS on the public screens. Lucide React is installed for the component setup, and existing screen icons retain their original appearance.

## Import into your local team checkout

Use the clone with the merged `backend/re-pair/` folder. The repository version used for this import had `frontend/` tracked as a separate Git entry without a mapping. The ZIP extracts to a new `frontend-next/` folder, beside `backend/` and `frontend/`. This preserves any frontend work already in your checkout. Review the changes in a frontend branch before merging.

In PowerShell from the project root:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/re-pair-next-frontend
Expand-Archive -LiteralPath "$HOME\Downloads\Re-Pair_Nextjs_Frontend_Import.zip" -DestinationPath .
Test-Path .\frontend-next\app\page.tsx
npm.cmd --prefix frontend-next ci
```

Use Node.js 24. The shadcn configuration and component files are already included, so start directly with the commands below.

## Run both services locally

In the first VS Code PowerShell terminal, from the project root:

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '3001'
$env:REPAIR_DEMO = '1'
npm.cmd --prefix backend/re-pair start
```

In a second PowerShell terminal at the project root:

```powershell
npm.cmd --prefix frontend-next run dev -- --port 3000
```

Open [http://localhost:3000](http://localhost:3000). The browser calls `/api/*` on the Next.js origin, and the API route forwards those calls to the Node.js backend on port 3001. Use the same site address throughout a session.

For a fresh local demo database, sign in as `client@repair.demo`, `moto@repair.demo`, or `admin@repair.demo` with `RePairDemo24!`. Test a request with two separate browser sessions for the client and provider. Check the admin dashboard in a third session. Stop the services with Ctrl+C.

```powershell
npm.cmd --prefix frontend-next run build
npm.cmd --prefix backend/re-pair test
```

Stage the new folder with `git add -- frontend-next`. Review the staged paths, then commit and push your frontend branch and open a pull request into `main`.

## Deployment configuration

Run the backend and Next.js as separate processes. Keep SQLite on persistent storage and use a private backend URL where supported. Point `REPAIR_API_ORIGIN` on the Next.js service to the running backend, and set `REPAIR_WEB_ORIGIN` to the exact public HTTPS origin of the Next.js app. Serve the public URL through the Next.js service. Follow `backend/re-pair/README.md` for backend deployment variables. For a public instance use a fresh database, disable local demo seeding, and configure secure cookies. The Next.js build uses `npm ci` and `npm run build`, followed by `npm start` from `frontend-next/`.

The original beta stylesheet is in `app/re-pair.css`. The signed-in screen renderer is in `lib/re-pair.js`. Public screens are in `components/public-page.tsx`. The shadcn/ui components are distributed with their [license](SHADCN-LICENSE.md).
