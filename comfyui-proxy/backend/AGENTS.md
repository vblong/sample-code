# Agent notes

Backend of an image/video editing platform: an Express + Sequelize (MySQL) proxy to a ComfyUI server. The Angular frontend is in the sibling folder `../frontend`.

Read [docs/task-workflow-system.md](docs/task-workflow-system.md) first. It explains the data-driven workflow and task system (concepts, API, runner, verification method, open issues). Frontend side: `../frontend/docs/task-system-frontend.md`.

Quick facts:

- Tests: `npm test` (tsx, 266 tests). Typecheck: `npx tsc --noEmit`.
- Dev environment is Windows + PowerShell. Migrations run from `dist/migrations`, so compile before starting.
- New code lives in `src/modules/workflow` and `src/modules/task` (TypeScript). Older flows are JS in `modules/`, `routes/`, `helper/`.
- Never test against the real database or the real ComfyUI (`COMFYUI_URL` in `consts.ts`). Use a scratch DB and a fake ComfyUI, and patch the ESM `axios` instance.
- Never push. Do not run `git push` or use any tool that pushes (GitKraken `git_push`, etc.). Local commits are fine when asked; the owner pushes and opens PRs.
- Security: logins are signed with `APP_AUTH_SECRET_KEY` from `.env` (at least 32 characters). `POST /coins` is admin-only.
