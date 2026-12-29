# Task and workflow system

Context document for people and agents continuing this work. It records what was built, why, how it behaves, and what is still open. The Angular frontend is in the sibling repo `../frontend`; its side is described in `../frontend/docs/task-system-frontend.md`.

## 1. Why this exists

The server is a proxy between the Angular app and a ComfyUI server. Originally every ComfyUI workflow was hard-coded (solvers in `src/modules/task-runner/task-solvers/*`, prompt files, per-feature order types). Adding or editing a workflow meant a code change and a deploy.

The goal, in the owner's words, is to **spend the time in ComfyUI testing workflows, then create the workflow in the admin UI, create tasks on top of it, and have users use it right away, with as little code as possible.**

Product decisions made along the way:

- **Task based, not form based.** Users do not write prompts. They pick a task such as "Change background" or "Make person smile", upload files, press a button and wait. Wording like "Image generation" is avoided.
- **No free-prompt task.** Deliberately not built, because users would abuse it. Prompts live in the task presets, which only an admin edits.
- **Dynamic input shapes.** A workflow decides what the user must upload: 1 image, 2 images, 1 video, image + audio, and so on. Output may be image, video, audio or several files.
- **Limits.** Images are resized to at most 1024 px by the frontend (the server accepts up to 2048 px). Files are at most 10 MB. Uploaded inputs are archived to S3 only after local deletion, so old orders are not re-runnable.
- **Extras via options.** For example "enhanced lighting": a user option that inserts a LoRA node into the graph (and can cost extra tokens).

## 2. Concepts

| Concept | Meaning |
|---|---|
| **Workflow** | Technical. A ComfyUI "API format" graph plus param definitions plus output definitions. Versioned (`workflows` table, one active version per key). |
| **Task** | User facing. Points at a workflow key, holds preset values (prompt text etc.), a price, a premium flag, a category, a before and an after picture and a visibility (hidden, test or live). Many tasks can share one workflow. |
| **Order** | One run of a task by a user. `type='task'`, `taskId`, with the workflow key and version pinned at submit. |
| **Param** | A named value the engine writes into the graph. Has a type, a scope and targets. |
| **Output** | A graph node whose result files are downloaded and stored for the order. |

### Param scopes

Each scope reads only its own input, so users cannot override server or task values.

- `user`: an order option, shown in the user's form (for example `enhancedLighting`).
- `server`: filled by backend code. All file params are server scoped.
- `task`: a preset chosen by the admin when creating a task (prompt, strength, ...).

### Param types

`bool | int | float | string | enum | image | video | audio`.

File params (`image|video|audio`) are required unless `required:false`. The **param name is the upload slot** (the multipart field name). `source: "input_image" | "mask_image"` is a legacy fixed slot, kept for the old flows.

### ParamDef fields (see `src/modules/workflow/workflow.types.ts`)

`type, scope, label, default, required, values, min, max, maxLength, source, targets, map, mode, patches, extraTokenCost`

- `targets`: `"<nodeId>.inputs.<field>"` entries the value is written to.
- `map`: translates the stringified value into the value written to the graph.
- `mode`: `set` (default) or `append` (string concatenation).
- `patches`: keyed by `String(value)`, a list of patch ops applied after all bindings:
  - `setInput`: set one input.
  - `insertNode`: add a node after another and rewire its consumers (default passthrough is the MODEL/CLIP pair of a LoraLoader). This is how a LoRA is added dynamically.
- `extraTokenCost`: a number (charged when a bool is true) or a record keyed by value (enum).

The engine **never removes nodes**. If an exported ComfyUI workflow already contains a LoRA node, it stays. Options only add or set.

### Outputs

`{ name, kind: image|video|audio|file, node, role: final|preview|extra, multiple?, optional? }`. Multiple outputs per workflow are supported. They are stored in `order_outputs` and served with signed URLs.

### Node ids

Import renames ComfyUI's numeric node ids to readable ids (`load_photo`, `save`). `sourceIds` maps our id to the original id, and the import endpoint returns `idMap` (the reverse direction: original to ours).

## 3. Backend layout

```
src/modules/workflow/
  workflow.types.ts        types, WORKFLOW_KEY_RE, WorkflowError(status)
  workflow-graph.ts        graph helpers (links, targets)
  workflow.policy.ts       node-class allowlist (built in + env + app), FILE_KINDS limits, MAX_IMAGE_SIDE
  node-class-registry.ts   in-memory set of the classes allowed in the app (with loader kind)
  node-class-input.ts      validation of a class name / kind / note
  node-class.service.ts    load, list, add, remove (table workflow_node_classes)
  workflow-engine.ts       resolveParams, buildGraph/buildWorkflow, inputSlots, validatePresets,
                           publicSchema/presetSchema, computeExtraCost, userValues
  workflow-validator.ts    save-time validation (simulates every patch variant)
  workflow-import.ts       rename nodes, build draft from a ComfyUI export
  workflow-duplicate.ts    draft of a copy of a version, note of a copy
  workflow-outputs.ts      collect outputs from the ComfyUI history entry
  workflow.seed.ts         seeds the txt2img workflow
  workflow.model.ts        Workflow, OrderInput, OrderOutput (Sequelize)
  workflow.service.ts      versions, activation guards, deletes
  workflow.routes.ts       admin + public routes
  workflow-runner.ts       generic runner: submit, poll, collect, decline, retry
  attempt-tracker.ts       bounded retries / reopen counters
src/modules/task/
  task.model.ts            tasks (paranoid)
  task-logic.ts            presets validation, issues, public mapping
  task-conflicts.ts        which tasks break if a workflow version changes
  task.service.ts          CRUD, loadForRun
  task.routes.ts           client + admin routes
  file-sniff.ts            magic-byte detection of uploaded files
  token-cost.ts            splitTokenCost (free/premium)
  task-upload.ts           per-request multer, sharp image check, limits
  task-images.ts           before/after pictures: processing (sharp -> webp, or a checked mp4/webm kept as is), ImageStore (S3), key check, media kind, signed links
  task-video.ts            checks of an uploaded mp4 or webm (structure, video track, no H.265, 15 MB) without ffmpeg
  task-option-image.model.ts  table task_option_images: one example picture per option value
  task-option-images.ts    canonical value of an option value, which pictures are still valid, limits
  task-order.service.ts    transactional order creation + charging
src/modules/transfer/      export/import of workflows, tasks and node classes between environments
  transfer-bundle.ts       the file format, strict parsing, canonical compare, name for an imported copy
  transfer-input.ts        bodies of export and import
  transfer.service.ts      export, preview (the plan), import
  transfer.routes.ts       /admin/transfer/export|preview|import
src/modules/comfy/comfy-ui.service.ts   uploadFile, isQueued, history, download
migrations/20261101190000-add-task-fields-to-orders.ts
migrations/20261109200000-drop-thumbnail-from-tasks.ts
```

Touched existing files: `modules/orders/orders.model.ts|service.ts|routes.js` (task columns, `declineAndRefund`, `updateOrder` pins workflow, task-aware `getOrderOutputSignedUrl`), `helper/worker.js`, `main.js`, `db/model_registry.js`, DI files, `task-runner.service.ts`, `package.json`.

### HTTP API

Auth is JWT (`authenticateToken`), signed with `APP_AUTH_SECRET_KEY` from `.env` (see "JWT secret" in section 9). Admin routes also require `authorizeRoles(["admin"])`. Admin routers are mounted **before** the global JSON parser and use their own `express.json`.

Workflows (admin, `/admin/workflows`):

- `GET /` list, `GET /:key` detail, `GET /:key/versions/:version`
- `POST /import` preview only (nothing saved): converts a ComfyUI export into `{ draft, idMap, ..., disallowedClasses }`
- `GET /node-classes` `{ builtIn, fromEnvironment, custom }`; `POST /node-classes` `{ className, loaderKind?, note? }` (201; 409 when built in, from env or already allowed); `DELETE /node-classes/:id`. `/validate` also returns `disallowedClasses`. The key `node-classes` is reserved and cannot be a workflow key.
- `POST /validate` validate a draft
- `PUT /:key` create a new version. Body: `{ graph, params, outputs, contextProviders, sourceIds, note, activate, force }`
- `POST /:key/versions/:version/activate` (body `{ force }`; 409 when tasks would no longer fit)
- `POST /:key/test` build the graph with sample `{ values, server, task }` without running it
- `POST /:key/duplicate` body `{ newKey, version? }`: copies a version into a new workflow (version 1, inactive); 409 when the key exists
- `DELETE /:key/versions/:version`, `DELETE /:key` (409 when active, running orders pinned, or used by tasks)

Workflows (user): `GET /workflows/:key/schema`, `GET /order/:id/outputs`.

Legacy orders: `/my-orders` and `/get-orders` return the stored order row without `workflowKey` and `workflowVersion`; which workflow runs an order is internal. The admin list (`/get-all-orders`) keeps them.

Tasks:

- `GET /tasks` (no login needed; a valid token is optional, see the TODO item "Front page for visitors"): the public tasks of the caller's role. A visitor, and anyone whose token is missing, expired or invalid, counts as a normal user. The role is: live ones, and for an `admin` also test ones (marked `isTest: true`; a hidden task is never listed). Hides presets, workflow key and node details. Includes `inputs` (slots), `options`, `outputs`, `tokenCost`, `isPremium`, and `beforeImageUrl` / `afterImageUrl` (signed links, valid for 6 hours, new on every request).
- `POST /tasks/:id/orders` (user, multipart): one file field per slot plus an `options` JSON field. Returns `{ orderId, status, cost:{free,premium}, balance }`. 402 when tokens are insufficient. 404 "Task is not available" when the task is hidden, is a test task and the caller is not an admin, or does not exist (always the same answer, so a test task cannot be probed).
- Admin `/admin/tasks`: `GET /`, `GET /:id` (includes `workflow` schema), `GET /workflow-schema/:key`, `POST /`, `PUT /:id` (partial; `{"workflowKey": null}` unassigns; `visibility` is `hidden`, `test` or `live`, and a new task starts hidden), `DELETE /:id` (soft delete, returns `pendingOrders`).
- Admin task copy: `POST /admin/tasks/:id/duplicate` body `{ name, workflowKey? }` returns the new hidden task (201). See the TODO item "Duplicate a workflow and a task" for the rules.
- Admin task order: `PUT /admin/tasks/order` body `{ ids: [taskId, ...] }` (first to last) sets the order users see; returns `{ updated }`. See the TODO item "Drag and drop to set the order users see".
- Admin task pictures: `PUT /admin/tasks/:id/images/:kind` (`kind` is `before` or `after`; multipart with one file in the field `image`: a jpg, png, gif or webp image up to 8 MB, or an mp4 or webm video up to 15 MB; replaces the picture) and `DELETE /admin/tasks/:id/images/:kind`. Both return the updated task, with `beforeMediaKind` and `afterMediaKind` (`image`, `video` or null). The create/update body ignores `beforeImageUrl`, `afterImageUrl` and the removed `thumbnailUrl`, so the pictures only change through these two endpoints.
- Option value pictures: `PUT /admin/tasks/:id/option-images/:param/:value` (multipart, field `image`; `:value` is URL-encoded and is checked against the option of the saved, active workflow) and `DELETE` on the same address. Both return the updated admin task. Task responses carry `optionImages: { param: { value: signedUrl } }` (public and admin); only pictures valid for the current workflow are returned. An option picture can also be an mp4 or webm video (same checks and 15 MB limit as before/after); `optionMediaKinds: { param: { value: "image" | "video" } }` says which, like `beforeMediaKind`.
- Admin export/import (`/admin/transfer`, admin only, 20 MB body): `POST /export` `{ workflows?: keys, tasks?: ids, nodeClasses?: ids, withDependencies? }` returns the file; `POST /preview` `{ bundle }` returns the plan, changes nothing; `POST /import` `{ bundle, selection?, activateWorkflows? }` returns `{ results }`. See the TODO item "Export and import".

Guards: creating or activating a workflow version that would break a task's presets or slots returns 409 with `errors`. Sending `force: true` overrides.

### Validation rules (save time)

- Every `class_type` must be on the allowlist: the built-in list in `workflow.policy.ts`, the classes allowed in the app (admin page "Allowed node classes", table `workflow_node_classes`), or env `APP_COMFY_EXTRA_NODE_CLASSES` (comma separated; env extras count as loaders of every kind, app classes only of their own kind).
- A file param needs a target on a loader node of its kind. Duplicate slots are an error.
- Free-text `user` params may not target `*_name`, `image` or path-like fields.
- Every patch variant is simulated against the graph.

### Order creation (`task-order.service.ts`)

One transaction, user row locked. `splitTokenCost`: premium-only tasks use premium tokens; otherwise free tokens first, then premium. The exact split is stored in `tokenCostFree` / `tokenCostPremium`. Uploads: multer disk storage with temp names, then magic-byte detection (`file-sniff.ts`) and final name `<orderId>_in_<slot>.<ext>`. Limits: 10 MB per file, images up to 2048 px, `files: slots+1`, `fields: 4`, `fieldSize` 16 KB. The extra cost of options is computed server side from the chosen values.

### Runner (`workflow-runner.ts`) and worker

- `getOpenJobs` returns only the single oldest open/stage1 order (stage2 first). ComfyUI runs one job at a time (checked via `queue_running`). Task orders are in `comfyQueueTypes` in `helper/worker.js`.
- Submit: upload input files to ComfyUI (`overwrite=true`), build the graph, `POST /prompt`.
- Poll: empty `/history` then check `/queue` (`isQueued`), re-check history, reopen at most `MAX_REOPENS=2`, then fail.
- A `busy` set prevents double processing.
- `PermanentFailure` declines and refunds at once. Transient failures retry up to `MAX_ATTEMPTS=24`, then decline.
- `OrderService.declineAndRefund` is idempotent and exact, and only affects open/stage1/stage2 orders. The user-facing reason is stored in `options.declineReason`.
- Completed outputs are downloaded, uploaded to S3, and recorded in `order_outputs`.

### Task pictures (before/after)

The admin uploads them in the task editor: an image, or an mp4 or webm video (see "Real video as the Before/After picture" in section 9; a video is stored as it is, so the rest of this paragraph is about images). The backend checks the content (magic bytes, then a full decode with sharp, at most 8 MB and 36 megapixels), rotates the image upright, shrinks the longest side to 1600 px, re-encodes it as webp (this drops EXIF data such as GPS) and stores it in the private S3 bucket under `task-images/<taskId>/<kind>-<uuid>.webp`. A gif or an animated webp stays an animation: it is stored as an animated webp with its frame timing and loop count, shrunk to at most 800 px, and refused above 200 frames or 50 million pixels over all frames (a small file can hold a huge number of pixels, so the header is read first and nothing is decoded before the limits pass; the largest allowed file peaks about 100 MB above the idle memory). A gif with one frame becomes a still. A gif is only accepted here: the file check of the order files does not know it, so a user still cannot put one into an image slot. The key is built by the server and saved in `tasks.beforeImageUrl` / `afterImageUrl` (the column names are from the time they held links). Every task response swaps the key for a fresh signed link. A stored value is only signed when it matches that exact key shape, so a task can never hand out another object of the bucket. Rows from before uploads existed may still hold an `https://` link or a `/` path; those are returned unchanged.

A replaced or removed picture is deleted from S3 only when no task (deleted ones included) still points at the same key, so a future "duplicate task" can share one object. The S3 user needs `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on `task-images/*`. If delete is not allowed, the error is logged and the unused file stays; nothing else breaks.

### Database

Models: `workflows`, `order_outputs`, `order_inputs`, `tasks` (paranoid). Orders got `taskId`, `workflowKey`, `workflowVersion` and `OrderType.TASK`. The migration reads current enum values with `SHOW COLUMNS` and preserves `type` nullability. The migration `20261109200000-drop-thumbnail-from-tasks` drops `tasks.thumbnailUrl` (it does nothing when the table or the column is missing, because `sync()` creates the table at the same startup). The migration `20261110150000-replace-task-active-with-visibility` replaces `tasks.isActive` with `tasks.visibility` (`hidden`, `test`, `live`). The hourly cleanup job in `main.js` also removes `order_inputs` files and rows.

## 4. Commands

```
npm test        # tsx --test src/modules/workflow/*.test.ts src/modules/task/*.test.ts src/modules/transfer/*.test.ts helper/*.test.ts  (266 tests)
npx tsc --noEmit
npm start       # node main.js (runs migrations from ./dist/migrations, so build first)
```

Migrations run from `dist/migrations/*.js` (Umzug), so TypeScript migrations must be compiled before they take effect.

Windows and PowerShell are the dev environment (no `&&`).

## 5. How features were verified (and how to repeat it)

Unit tests cover the engine, validator, import, inputs, attempt tracker, task logic, sniffing, token split and upload limits. End-to-end checks used a **scratch MySQL database** (copy table structure and `SequelizeMeta` from the real one with `CREATE TABLE ... LIKE`), importing the real `main.js` with:

- `express.application.listen` overridden to port 3100 and `schedule.scheduleJob` stubbed,
- a fake ComfyUI via `axios.defaults.adapter`,
- `s3V3Client.send` stubbed,
- `process.chdir` to a temp dir with a `dist` copy and a `node_modules` junction,
- JWTs signed with `signToken` of `helper/authentication.js` (or, in a harness, with a fixed secret set through `APP_AUTH_SECRET_KEY`).

**Known harness pitfall.** The ESM `import("axios")` and a CJS `require("axios")` are *different instances*. Patch the ESM one (`const axios = (await import("axios")).default`). A previous run patched the CJS one, so the backend talked to the real `COMFYUI_URL` (a remote host) and sent one tiny test order there. Always verify that the fake adapter's log is non-empty before trusting a run. Never point a harness at the real database or ComfyUI.

## 6. Status

Done: workflow engine, validator, import, versioning, admin API, task module, task orders, runner, refunds, cleanup, migration, tests, and the Angular admin and user screens.

Verified offline:

- Migration `20261101190000-add-task-fields-to-orders` on a scratch MySQL 8.0 that had the pre-branch schema and legacy orders: legacy rows are untouched, `taskId`/`workflowKey`/`workflowVersion` and the `task` enum value are added, `type` stays NOT NULL, `down()` and a second `up()` work, `down()` refuses while `task` orders exist. It is also a no-op on a freshly synced database.
- The graph built with the lighting option (`buildWorkflow` on the txt2img seed): `lora_lighting` takes MODEL/CLIP from the checkpoint, and the sampler and both prompt encoders are rewired through it. The VAE stays on the checkpoint. Extra cost is applied only when the option is on.

Not verified:

- A real ComfyUI with video and audio inputs (`/upload/image` for non-images, loader names such as `LoadAudio`, `VHS_LoadVideo`). Needs a manual run against a ComfyUI that is meant for testing.
- Migration on the real database: it runs at the next backend start. Back up first.

Notes for repeating the migration check on a scratch database: the real schema has a legacy `model` table that no Sequelize model defines (`model_option` references it, see the `model_option` TODO in section 9), so a fresh `sync()` fails until a stub `model` table exists. On a fresh database the old `add-timestamps-to-users` migrations also collide with columns that `sync()` already created, so mark them as applied in `SequelizeMeta` first.

## 7. Known issues and open items

1. ~~`POST /coins`~~ Fixed: it now requires the `admin` role and non-negative integer amounts. It credits the calling admin's own account and the frontend does not call it.
   **Fixed, more serious than `/coins`:** logins are now signed and verified with `APP_AUTH_SECRET_KEY` from `.env`, pinned to HS256. The legacy fallback secret is gone, so a forged admin token is no longer accepted. See "JWT secret" in section 9.
2. Legacy order types never refund when declined.
3. `orders.createdAt` has second precision, so FIFO ordering within one second is not guaranteed.
4. ComfyUI's own `input` folder keeps copies of uploaded files. They must be cleaned on the ComfyUI machine.
5. A leftover test image from the accidental run may exist in ComfyUI's input and output folders, and one test order may exist in the real database. Both need a manual cleanup (see the owner).
6. Legacy hard-coded flows (edit, faceswap, img2vid, ...) still exist and have not been migrated onto workflows. This is the natural next step.
7. `PermanentFailure` messages are generic; per-workflow messages could be improved.

## 8. Conventions for future changes

- New workflow capability goes into the engine and validator with unit tests first. Keep the validator strict, because workflows are admin-authored but run on a paid GPU.
- New param scope or type: update `workflow.types.ts`, `workflow-engine.ts`, the validator, the frontend model (`workflow.model.ts`) and the editor.
- Public task data must never expose presets, workflow keys or graph details.
- Anything that charges tokens must be transactional and refundable through `declineAndRefund`.
- Do not write to the user's real database or contact the real ComfyUI from tests.

## 9. TODO

Owner's current focus is the MVP: the task system working end to end. Security hardening and the legacy migration come after. Tick items off here when done.

### MVP (now)

- [ ] Test more ComfyUI workflows by hand (owner is doing this before release): create them in the admin UI, make tasks on top, run them as a user.
- [ ] Run a video input and an image + audio input against a ComfyUI meant for testing. Check the loader classes (`LoadAudio`, `VHS_LoadVideo`) and the file upload for non-images.
- [ ] Run one order with the lighting option end to end (the graph itself is verified offline, a real run is not).
- [ ] Review the Angular admin and user task screens in `../frontend` (not reviewed from the backend side).
- [x] Dropdown option backed by an "Any index switch" node: no code needed. Use an `enum` param whose `map` turns each readable choice into the index (`{"Red": 0, "Black": 1}`) and whose target is the switch's `index` input (e.g. `pick.inputs.index`). Verified offline with `easy anythingIndexSwitch`: the number is written, unknown values are rejected, a missing map entry fails validation. The frontend already renders enums as a dropdown.
- [x] Before/after images for tasks, and the thumbnail removed. Built and verified:
  - The admin uploads one "Before" and one "After" picture in the task editor (replace and remove too; for a new task the pictures are picked first and uploaded right after the first save). See "Task pictures (before/after)" in section 3.
  - Storage is the private S3 bucket. Task responses carry signed links created on every request. The thumbnail is gone (column dropped by migration, `thumbnailUrl` removed from the model, the API and the frontend). The task card uses the After picture as its cover.
  - Verified: unit tests for processing, key check, link resolution and the multipart handler; the service and the migration on a throwaway MySQL with an in-memory store (upload, replace, shared key kept, last user deletes, legacy links, failures); frontend specs and an app build. Not verified against the real S3 bucket.
  - Existing thumbnails were dropped with the column. Tasks that only had a thumbnail show no card picture until an After picture is uploaded.
  - Display (decided and built): the task card shows the After picture, and the Before picture fades in on hover or keyboard focus. On touch screens (no hover) the two pictures take turns by themselves, slowly (a 6 s CSS loop, off with "reduce motion"), and the pictures take no touches, so a tap anywhere on the card opens the task. (The first version showed the Before while a finger was held on the card; on a phone that competed with tapping and was confusing, so it was removed.) A task with only one picture shows that one. The order page shows an example picture under the description with two buttons, Before and After (After first); a task with one picture shows it without buttons. Not done: the slider component `vui-before-after-slider` finds its elements by a global id, so it only works once per page; it would need a fix before it is used for several tasks.
  - Before release: make sure the S3 credentials allow `PutObject` and `DeleteObject` on `task-images/*` (the app only used Put and Get before).
- [x] Allowed node classes editable in the app, so new ComfyUI nodes need no code change and no deploy. Built and verified:
  - Three sources make the allowlist: the built-in list (`ALLOWED_NODE_CLASSES` in `workflow.policy.ts`, always applies, so the app works with an empty table), the env var `APP_COMFY_EXTRA_NODE_CLASSES` (still works, needs a restart), and the classes allowed in the app. `isNodeClassAllowed` and `isFileLoaderClass` (used by `workflow-validator.ts`) consult all three.
  - Table `workflow_node_classes` (created by `sync()`, no migration): `className` (unique, case sensitive, up to 128 characters), `loaderKind` (null, image, video or audio), `note` (up to 255), `createdBy`, `createdAt`. It only adds classes. Adding a built-in, env or already allowed class returns 409.
  - The validator stays synchronous: the allowed set is held in memory (`node-class-registry.ts`), loaded at startup in `main.js` (after the tables exist, before seeding; a failure there only logs and leaves the built-in list) and refreshed after every add or remove. Single-server app, so no cross-instance invalidation.
  - Admin endpoints under `/admin/workflows/node-classes` (see the API section). `DELETE` takes the numeric id, not the name. The name is trimmed and must be 1 to 128 characters without control characters. The author comes from the token; the body cannot set it.
  - Frontend: admin page "Node classes" (`/admin/node-classes`, linked from the management page and the workflow list) with the allowed classes, an "Allow a node class" dialog, remove with confirmation, and the built-in and env classes read only. The import preview lists the refused classes with an "Allow" button each (from the `disallowedClasses` of `/import`), and the workflow editor shows an "Allow <class>" button next to the "class is not allowed" errors and validates again after allowing.
  - The loader kind is per class: a class allowed as a video loader cannot be used for an image param. Env extras keep the old behaviour (a loader for every kind).
  - Removing a class only affects workflows saved afterwards. Workflows already saved keep running (the check happens at save time) and activating a version does not re-check. There is no scan of which workflows use the class.
  - Security: the allowlist is what stops a workflow from running arbitrary custom nodes on the GPU machine, and some custom nodes can run code or read files on the ComfyUI host. The list is now behind admin login (admin role required, and the dialog warns), and every add and remove is logged (`[node-classes] user N allowed/removed ...`).
  - Verified: 27 unit tests (input rules, registry, service, kind-aware loader checks, built-in/env conflicts, reserved key); the full flow on a throwaway MySQL with the real server (add, duplicate, built-in conflict, import and validate with `disallowedClasses`, save before and after allowing, kind mismatch, remove, restart keeps the list, non-admin 403); frontend specs for the service, page, dialog, import panel and editor, and an app build. Not run against the real database.
- [x] Export and import of workflows, tasks and allowed node classes, to bring what was tested in dev to production. Built and verified:
  - Flow: in dev, the admin page "Export / import" (`/admin/transfer`, linked from the admin menu and the management page) lists the workflows, tasks and the node classes allowed in the app; pick any mix and download one JSON file (`vui-export-<date>.json`). In production the same page takes the file, shows a preview of what would happen, and imports the ticked items.
  - The file (`transfer-bundle.ts`): `{ format: "vui-transfer", formatVersion: 1, exportedAt, nodeClasses, workflows, tasks }`. A workflow is its active version (the latest when none is active): key, graph, params, outputs, contextProviders, sourceIds. A task is name, description, category, sort order, workflow key, presets, premium flag, price and estimated time. A node class is name, loader kind and note. Not exported: ids, who made it and when, task visibility, and the before/after pictures (they live in the bucket of the source; upload them again in production).
  - Dependencies (`withDependencies`, on by default): a task brings its workflow, and a workflow brings the node classes it uses that were allowed in the app (built-in ones need no export). Ticking only a task therefore gives a complete file.
  - Preview (`POST /admin/transfer/preview`, no changes): per item, what would happen and whether it is selected by default. Node class: `new` (selected), `exists`, `differs` (allowed here with another loader kind, left alone), `builtIn`, `environment`. Workflow (compared with the active version here, else the latest, by behaviour: graph, params, outputs and providers, not the ComfyUI source ids): `new`, `changed`, `unchanged`, `invalid` (with the validator's errors; not selectable). Workflows are validated as if the classes of the file that are new here were already allowed (`withCustomNodeClasses`, a synchronous scoped override of the registry that is restored at once), so a workflow and the class it needs can come together. Task: `new` or `exists` (same name, not selected by default) plus warnings (no workflow, a workflow that does not exist here, presets that do not fit the workflow).
  - Import (`POST /admin/transfer/import`): items are imported in this order, node classes, workflows, tasks, each on its own: one failing does not stop the others, and the answer has one result per item (`created`, `skipped` with a reason, `failed` with the reason). Without `selection` it takes what the preview selects by default; a name that is not in the file is a 400. The import never trusts the preview: every item goes through the normal path again (`NodeClassService.add`, `WorkflowService.createVersion` with the full validator, `parseTaskInput` when the file is read), so a hand-edited file cannot get past a rule that typing it in would not.
  - Nothing is overwritten. A workflow always arrives as a new version, inactive (note "Imported from export of <date> (v<n>)"), unless `activateWorkflows` is set: then it is activated through the normal activation, with the conflict check against tasks, and a version that would break a task stays inactive and the result says why. A task always arrives hidden and without pictures; when a task with that name exists (names compare without regard to case), the import is a copy named "<name> (imported)", then "(imported 2)" and so on. A class that is already allowed is skipped. A file cannot set an id, a visibility, a picture or an author: those fields are never read, and the author is the importing admin.
  - Security: the file can carry node classes, which can run code on the ComfyUI machine, so the import page warns, classes are ticked on purpose, and the whole feature is admin only; it is as safe as the admin login. Every export and import is logged (`[transfer] user N exported/imported ...`, with the names of what was created), and the classes go through the usual `[node-classes]` log line.
  - Both environments need the same version of the app: the file is checked by `formatVersion`, but a workflow that uses a param type or patch the other side does not know fails validation there and is reported as invalid.
  - Verified: 31 unit tests (the format and every refusal, canonical compare, the free name of a copy, the scoped override, the request bodies); the real backend with two scratch databases (dev on one, production on the other, two servers) running an export in dev and an import in production: 91 HTTP checks (exports with and without dependencies and explicit classes, errors and non-admins, the preview changing nothing and the pending class not leaking into real validation, a tampered file, a failed import without the class, the real import and what it created, importing again, copies of an existing task, a changed workflow imported with and without activation, a version that breaks a task staying inactive, differing and built-in classes, hostile files, a file that tries to set id/visibility/picture); frontend specs for the service, helpers and page, and an app build. The page was not looked at in a browser.
- [x] Duplicate a workflow and a task with one click plus a few inputs. Built and verified:
  - Workflow: `POST /admin/workflows/:key/duplicate` with `{ newKey, version? }` copies the graph, params, outputs, contextProviders and sourceIds of that version into version 1 of `newKey` (`WorkflowService.duplicate`, copy logic in `workflow-duplicate.ts`). `version` defaults to the active one, or the latest when none is active. It goes through the normal save path (`createVersion`), so the validator runs on the copy, and the copy starts inactive: tasks cannot use it until a version is activated (a task refuses a workflow without an active version). The note of the version is "Copy of <key> v<n>". The new key must be valid (`WORKFLOW_KEY_RE`) and not exist (409); two copies to the same key at the same moment give one 201 and 409 for the rest, never a 500.
  - Task: `POST /admin/tasks/:id/duplicate` with `{ name, workflowKey? }` (`TaskService.duplicate`, rules in `parseDuplicateInput` and `taskCopyAttributes` in `task-logic.ts`). It copies description, category, sort order, price, premium flag, estimated time, presets and the before/after pictures, and the copy always starts hidden, whatever the original is. Everything except `name` and `workflowKey` is ignored in the body, so a body cannot set the state, the price or the pictures. A given `workflowKey` replaces the workflow of the copy (null: none) and the presets must then fit it, otherwise 400 with the reason and nothing is created; without it the copy is faithful even when the original has problems (it shows the same issues and stays hidden). A deleted task cannot be copied (404).
  - Frontend (`../frontend`): a copy button on every row of the workflow list and the task list opens a dialog (`DuplicateDialogComponent`) that asks only for the new key or name, with a free suggestion filled in ("qwen-edit-copy", "Change background (copy)", counting up while taken). The dialog checks the same rules as the backend, stays open and shows the reason when the API refuses (for example a key that exists), and on success opens the copy in its editor. For a task it also offers a "Workflow of the copy" choice (the original's workflow first, then the other workflows with an active version).
  - The pictures of a copy are the same files in the bucket (the stored value is copied, not the signed link). A picture is only deleted from S3 when no task, deleted ones included, refers to it any more, so removing or replacing the picture of one task never breaks the other. Verified with the real backend on a throwaway MySQL (dummy AWS keys, so nothing reached the real bucket, no order created): 70 HTTP checks covering the workflow cases (active, chosen and latest version, existing and invalid keys and versions, unknown sources, non-admins, six simultaneous copies) and the task cases (a hidden copy of a live and of a test task, the body ignored, another workflow that fits and one that does not, no workflow, invalid input, deleted source, shared pictures, independence of the copy), plus unit tests, frontend specs and an app build.
- [x] Test mode for tasks, so the owner can use a task as a real user while real users cannot see it. Built and verified:
  - A task has a `visibility` instead of the old `isActive` flag: `hidden` (nobody sees it), `test` (admins only) or `live` (everybody). The migration `20261110150000-replace-task-active-with-visibility` maps a task that was active to live and any other to hidden, soft-deleted tasks included (`down()` turns live back into active and the rest into inactive). A new task starts hidden. The old `isActive` field is gone from the API, and a body that still sends it is ignored, never read as a state.
  - `GET /tasks` and `POST /tasks/:id/orders` take the role from the login token (`listOrderable(role)` and `getForOrder(id, role)` in `task.service.ts`; the role is a required argument, so a caller cannot forget it). Test tasks are listed and orderable only for the exact role `admin`; a moderator is a normal user here. Everyone else gets the usual "Task is not available" 404, identical to an unknown task. Admin orders on a test task charge tokens as usual.
  - The worker (`loadForRun`) ignores the visibility, so moving a task between states never cancels orders already paid for.
  - Frontend (`../frontend`): the task editor has a "Who can see this task" select with an explanation of each state, and the admin list has a status badge (live, test, hidden, needs attention) and a select per row to change the state in place. A test task shows a blue "Test" badge on its card and on its order page (only admins ever receive one, through `isTest`). `isReady` in the admin shape now means live and nothing wrong.
  - Verified: unit tests; the real backend against a throwaway MySQL that started with the old schema (the migration ran at startup and the rows converted), then 31 HTTP checks as user, moderator, admin and without a token: who sees what in `GET /tasks`, ordering a hidden, test and live task (404 or, past the check, 402 because the test users had no tokens, so nothing was ordered or charged), moving a task between the states, and non-admins refused on the admin route; the migration's `down()` and a second `up()`; frontend specs and an app build.
  - Test mode only hides tasks from users whose token does not say `role: "admin"`. The role is read from the token, not from the database, so a demoted admin keeps seeing test tasks until the token expires (7 days).
- [x] Filter and sort the admin task table (`/admin/tasks`, frontend only), for testing with many tasks. Built and verified:
  - Filters above the table: a search box (name, description, category, workflow key), a category select, a status select (needs attention, live, test, hidden; the status the badge shows) and a workflow select (including "No workflow"), with "Showing 2 of 12 tasks" and "Clear filters". An empty result says so and offers the same button. The category and workflow lists come from the tasks that exist.
  - Sorting: click a column header (Order, Task, Category, Workflow, Price, Status, Visibility); a second click sorts the other way, a third goes back to the order of the server. "Order" is a new first column with the `sortOrder` that users see (lower comes first); it is set in the task editor. Names sort without regard to case and numbers as numbers (so "Task 2" comes before "Task 10"). A task without a workflow is always last when sorting by workflow, and equal tasks keep the order they came in. Sorting applies to the filtered tasks.
  - The filters and the sort are in the address (`?q=&category=&status=&workflow=&sort=&dir=`, text when the search box is left), so they are still there after editing a task and going back, and a made up address is ignored.
  - Verified with 21 helper specs and 17 component specs (filters, header clicks, the address both ways) and an app build. Not looked at in a browser. Reordering the rows by dragging is the next item.
- [x] Touch screens on the task list, and shortcuts for admins (frontend only). Built and verified:
  - Task cards on a phone: tapping the picture now opens the task, like tapping the name. The hold-to-see-Before gesture is gone; on touch screens the pictures fade between After and Before on their own, and the pictures take no touches (`pointer-events: none`, no long-press menu), so the link under them always gets the tap. Desktop is unchanged (hover or focus shows the Before). Cause of the old problem: the gesture handlers on the card and the pictures competed with the tap; I could not try a real phone, so this is made to remove every competing gesture rather than reproduced.
  - Order page (`/app/tasks/:id`): an admin sees an "Edit task" button next to "All tasks" that opens `/admin/tasks/edit/:id`. It reads the role from the session (the same role the header uses for the settings button); the server checks the admin role again on every admin call, so this is a convenience, not security. Not shown to users, moderators or visitors.
  - Task editor: when the task has a workflow (the one in the form, so it follows the select), a button "Open workflow ..." opens `/admin/workflows/edit/<key>` in a new tab, so edits of the task that are not saved yet are not lost.
  - Verified with specs (cards, the admin button for each role, the workflow link following the select) and an app build. Not looked at in a browser or on a phone.
- [x] Example pictures for the values of an option (a number, text, switch or choice). Built and verified:
  - What: a task can show an example picture for each value a user can choose. On the order page an info button (ⓘ) sits next to each option that has at least one picture. It opens a popover with the example picture of every value of the option, the chosen one highlighted; a value without a picture shows a "No sample picture" placeholder, and a long list scrolls inside the popover. Tapping a picture chooses that value and closes the popover. A magnifier on each picture opens it large in a dialog on top of the popover (the popover stays open, nothing is chosen); a click on the picture, the ✕ or Esc closes the dialog. A switch lists On and Off, a choice lists all its values, and a number or a text lists only the values that have a picture. Nothing is shown under the control, so the form never jumps. Works for every option type: a switch has `true` and `false`, a choice has one per value, and a number or a text has the values the admin typed (for example 0.5, or "Beach"). Only options a user sets (scope `user`, not files) can have pictures.
  - Admin: the task editor has a section "Pictures for option values" (after saving the task, with its saved workflow). Each value has Upload, Replace and Remove; for numbers and texts type the value, then choose the picture. Same picture rules as before/after (jpg, png, gif or webp up to 8 MB; animations stay animations).
  - Storage: table `task_option_images` (`taskId`, `param`, `value`, `imageKey`, unique on the three), made by `sync()`, no migration. Files are `task-images/<taskId>/option-<uuid>.webp`, private, signed on read. The value is saved in a canonical text (`task-option-images.ts`): `true`/`false`, a number as JavaScript prints it (`0.50` and `0.5` are one value), a choice must be one of the values, a text is kept as typed (max 100 characters). At most 100 pictures per task. The frontend writes the same text (`option-pictures.ts`), so the value the admin typed and the value the user picks meet.
  - Clean-up: when a choice is renamed or removed, or the workflow no longer has the option, its pictures are hidden at once (read time) and deleted on the next save of the task or the next add or remove of a picture. They are not deleted when a workflow is activated, so a temporary activation cannot destroy work. A file is deleted from S3 only when no task and no option picture still uses it (duplicates share files).
  - Duplicate task: copies the pictures that are still valid for the workflow of the copy. Export/import: pictures are not carried (like the before/after ones).
  - Verified: 11 backend unit tests (245 in all), the real backend on a throwaway MySQL with an in-memory image store (61 HTTP checks: access, 13 refusals, every value type, canonical forms, replace and remove with file clean-up, duplicate, hidden stale pictures and the prune on save, no pictures without a workflow, export, soft delete), and frontend specs (helper, service, the order page and its popover, the editor component and its place in the editor) and an app build. The popover was also tried in a real browser on a phone-sized and a desktop-sized screen with the app served and the API mocked (opens, scrolls, placeholder, tapping a picture sets the value and closes it); not tried on a real phone, and not tried with the real S3 bucket.
  - Not built: a number slider or a free text can have many values; there is no "range" picture. Editing the value of a picture means removing it and adding the new one.
- [x] The task of each order in the admin list of all generated images (`/admin/all-generated-images`). Built and verified:
  - Under each card of a task order the admin sees "Task: <name>" and an "Edit task" button to `/admin/tasks/edit/<id>`. A task that was deleted shows its name and "deleted" without a button (it has no editor); an order whose task row is missing shows "not found"; an order that was not made from a task shows nothing. The user's own history does not show it.
  - Backend: `POST /get-all-orders` (admin only) now joins `tasks` and adds `taskName` and `taskDeleted` to every order next to `taskId` (`modules/orders/orders.routes.js`). The `updatedAt` columns are qualified now that two tables are joined, and `pageSize` is turned into a number before it goes into the query.
  - Verified: the query on a throwaway MySQL with a minimal schema (order, paging, no task, deleted task, missing task), frontend specs (card and list) and an app build, and in a browser with the API mocked (the three cases, and the button goes to the editor route). Not run against the real database or a full backend.
- [x] Filter and sort the admin workflow list (`/admin/workflows`, frontend only). Built and verified:
  - Same behaviour as the task table: a search box (key), an "Active version" select (has one / none), "Showing 1 of 3 workflows", "Clear filters" and a message when nothing matches. Click a column header (Key, Active version, Latest version) to sort; a second click reverses, a third returns to the order of the server. Keys sort without regard to case and numbers as numbers; a workflow without an active version is always last when sorting by active version. Filters and sort are kept in the address (`?q=&status=&sort=&dir=`), a made up address is ignored.
  - Not draggable: a workflow has no stored position (the server lists them by key), so there is nothing to save. Dragging would need a position column and an endpoint like the task order one.
  - Verified with 14 helper specs, 9 component specs and an app build. Not looked at in a browser.
- [x] History page shows the results of task orders (frontend only). Built and verified:
  - Cause: `/app/history` only knew the older order types. It chose video or image from a fixed list of those types and always asked for the file `<orderId>_output_image.jpg`, which a task order does not have (its files are rows of `order_outputs`, listed with their kind by `GET /order/:id/outputs`). A task order, whatever it produced, was therefore treated as an image. The order page was right because it reads the kind of each output.
  - Fix: the frontend `OrderType` has `TASK = 'task'`. A history card of a task order asks `order/:id/outputs` once the order is done, shows the final files (or the first file when none is marked final) by their kind: image and video in the media viewer, audio with a player, anything else as a download link. It shows a spinner while the files load and a message when they cannot (for example deleted after 72 hours); an update of the same order does not ask again, and a failed request is retried on the next update. The list no longer fires the legacy `_output_image.jpg` request for task orders. The older order types are unchanged.
  - Verified with 16 specs (history card: video, image, audio and file, previews left out, spinner, still running, declined, no second request, failure and retry, empty, and the two older kinds; the list; the helper) and an app build. The scaffold spec of the card, which never ran, was replaced. Not looked at in a browser.
- [x] Drag and drop to set the order users see (admin task table). Built and verified:
  - In `/admin/tasks` each row has a handle on the left; drag the row, or focus the handle and press the up and down arrows. The change shows at once and is saved with `PUT /admin/tasks/order` `{ ids: [taskId, ...] }` (first to last). Users see it right away: `GET /tasks` is ordered by `sortOrder`, then id, and the user list groups by category in the order the categories first appear.
  - The server (`TaskService.reorder`, rules in `task-sorting.ts`) numbers the tasks 10, 20, 30, ... in the order given, so a number typed in the task editor can still be squeezed in between. A task that is not in the list (made in the meantime) follows the others in its current order, so a stale list never loses or reorders what it did not know. An unknown or deleted id is a 404 that names it and changes nothing; the body is validated (1 to 2000 whole ids, no repeats). Only tasks whose position changes are written, in one transaction on locked rows, so two admins reordering at the same time end up with one of the two lists, never a mix.
  - Filters: with a filter on, only the tasks shown are moved among themselves, into the places those tasks held; the others stay exactly where they are (`moveShownTask`). A column sort turns dragging off (the handles are disabled), with a hint and a "Show that order" button. While a save runs the table cannot be dragged, and when saving fails the list is read again and the error is shown.
  - Verified: 10 unit tests for the rules (backend), 5 for the move helper and 14 component specs (drop, filtered drop, sort on, save running, failure, keyboard, focus kept), the service spec, and the real backend on a throwaway MySQL (29 HTTP checks: access, bad bodies, a full reorder, steps of ten, only moved tasks written, a short list, a task made in between, a deleted task, the other task routes next to `/order`, a typed `sortOrder`, two reorders at once). The drag itself, with the pointer, was not tried in a browser: the specs call the drop handler directly.
- [x] Animated before/after pictures (gif and animated webp), for example for a video generation task. Built and verified:
  - The editor accepts jpg, png, gif and webp. The backend keeps an animation as an animated webp (smaller than the gif, and an `<img>` plays it everywhere, so the task card, the hover swap and the Before/After toggle need no change). Limits and details are in "Task pictures (before/after)" in section 3.
  - Verified: 10 unit tests with a GIF encoder written for the tests (`gif-fixture.ts`, because sharp 0.33 cannot build animations from frames): timing and loop kept, frames in order, size limit, never enlarged, animated webp input, single frame to still, frame limit, pixel limit before any decoding, broken gifs, and a gif still refused for the files of an order; the memory of the largest allowed file; frontend specs and the editor. Not tried with the real S3 bucket or a browser.
  - Heavier than a still: a looping animation on every card costs bandwidth. If the cards feel slow, use fewer frames or a smaller size, or do the video item below.
- [x] Real video as the "Before"/"After" picture (mp4 or webm). Built and verified. A video is roughly 10x smaller than the same animation as a gif or an animated webp:
  - Storage: the file is kept exactly as uploaded (the server has no ffmpeg, so a video is not re-encoded, not shrunk and not stripped of metadata; only admins upload these). The content is checked in `task-video.ts` (never the name or the type the client sent): the sniffer must say mp4 or webm (a quicktime `.mov` is refused), at most 15 MB, and then an mp4 must have `ftyp` first, boxes that fit together exactly to the end of the file (a cut-off upload fails here), `moov` with a track and `mdat`, a video track (audio only is refused) and no H.265/HEVC sample entry (searched in the small `moov` box only; many browsers cannot play it). A webm must have the EBML header followed by the Segment. A refusal says what to use: "Use an H.264 mp4 or a VP9 webm". It cannot prove that every browser plays the file (the codec profile is not checked). The key is `task-images/<id>/<before|after>-<uuid>.<webp|mp4|webm>`; `KEY_RE` accepts the video extensions for before/after and for option-value pictures (`option-<uuid>.<webp|mp4|webm>`), and the content type is saved on the S3 object, so the signed link serves it right (and S3 answers byte ranges). The upload route (`receiveTaskImage(req, res, MAX_TASK_VIDEO_BYTES)`) allows 15 MB for before/after; images still stop at 8 MB; option pictures use the same route limits (15 MB for a video). Frontend limits are the same (`taskMediaProblem`).
  - Shape: task responses (public and admin) carry `beforeMediaKind` and `afterMediaKind` (`image`, `video` or null), told from the end of the stored key (an old link: from the end of its path). No new column.
  - Display (`../frontend`, component `lib-task-media`): an `<img>` or a muted, looping, `playsinline` `<video preload="metadata">` that starts at its first frame (`#t=0.001`). Used on the task card (cover and hover swap), the example on the order page (with the Before/After toggle) and the editor preview. A video plays only while it is on screen (IntersectionObserver), never for a user who asked for reduced motion (the first frame is shown), and the second picture of a card waits for the pointer or keyboard focus on a device that can hover (on a touch screen it plays while visible, like the old fade). A new source (the toggle) is played again once its metadata is there, because changing `src` pauses a video element. The editor accepts jpg, png, gif, webp, mp4 and webm and says what to use.
  - Verified: 21 backend tests (the mp4 and webm checks with hand built boxes: kept as is, moov after mdat, AV1/VP9, cut off, no moov or mdat, AVIF in the same container, a box bigger than the file, audio only, HEVC, HEVC bytes inside the media data, empty, over the limit; keys, kinds, `processTaskMedia`, the upload limit; shapes), frontend specs (component, card, order page, editor, file rules) and an app build. On a throwaway MySQL with an in-memory image store serving byte ranges and the real app in Chrome: real clips recorded with MediaRecorder were uploaded through the editor (an H.264 mp4 plays, 320x240), the stored types and the public shape were right, six refusals (cut off, too short, text with an mp4 name, 16 MB, webm without a segment, a 9 MB image) left the stored files unchanged, the cards play only while visible, the Before video of a card plays only while hovered, and the order page toggle plays both videos (this found the paused-after-`src`-change bug above).
  - Not verified: a webm was stored and served correctly, but the Chromium used here cannot play webm at all (it fails with a local blob too), so its playback is untested; mp4 (H.264) is the recommended format anyway. No real phone (iOS Low Power Mode blocks autoplay, so the first frame shows there), no real S3 bucket, and no reverse proxy in front: its body size limit must allow 15 MB (nginx `client_max_body_size`, default 1 MB).
  - Not built: a poster image (the first frame is used), a duration limit, re-encoding or metadata stripping (needs ffmpeg), and video for the pictures of option values.
- [x] Front page for visitors: the task list is the front page for everybody, and a login is asked for only when generating. Built and verified:
  - Backend: `GET /tasks` uses the new `optionalAuthentication` (`helper/authentication.js`): a valid token sets the user, and no token, an expired one or a forged one is a visitor, so a stale token in the browser never breaks the public page. Everything else is unchanged: `POST /tasks/:id/orders`, order outputs, `/me`, `/system`, the workflow schema and all admin routes still answer 401 or 403 without a valid login. A visitor sees the live tasks in the public shape (no presets, workflow key or graph) with signed picture links; test tasks need a valid admin token, hidden ones are never listed.
  - Frontend (`../frontend`): `/` redirects to `/app/tasks` for everybody (also `/app`), and the home page route still exists but is no longer the entry. `tasks` and `tasks/:id` no longer need `AuthGuard`: `MeGuard` loads the user when there is a token (the header shows the tokens), drops a login the server refuses (401, 403) and lets visitors through without a request. The two routes also no longer load `SystemResolver` (nothing on them reads it, and `/system` needs a login). A visitor can filter, open a task, add a picture and choose options. The Generate button is enabled once the inputs are complete (tokens do not hold a visitor back), with the note "You will be asked to log in when you generate."; pressing it asks "Log in to generate" and, when confirmed, goes to `/login?returnUrl=<the task page>`. A 401 or 403 when sending an order (the login ran out) asks the same, without an error message and without charging anything. The header shows Log in and Sign up for visitors (not on the login and register pages), carrying the current page as `returnUrl`.
  - Login and register go back to the `returnUrl` (only a path inside the app is accepted, see `return-url.ts`: no other site, no `//host`, no backslashes, at most 500 characters), else to `/`, which is the task list. Before, both went to the legacy `/edit`. The register page keeps the `returnUrl` when going to login and the other way round. The page layout no longer fails when there is no user.
  - Known limits: the sidebar is still hidden for visitors, and the picture and options a visitor chose are lost when they go to the login page, because they live in memory (a draft kept across the login would fix it). The legacy `/home` page and the legacy redirects in `app.routes.ts` are untouched (see "Remove the deprecated legacy frontend code").
  - Security: the catalogue is public on purpose. Nothing a visitor receives is secret, but it is now reachable without a login, so a scraper can read the live task names, descriptions, prices and pictures. Test tasks stay hidden from visitors.
  - Verified: 4 backend unit tests for `optionalAuthentication`; the real backend on a throwaway MySQL (dummy AWS keys): 21 HTTP checks (a visitor, a user, with and without `Bearer`, an admin with the test task, expired, garbage and forged tokens, ordering refused without or with a bad token, and the other routes still closed); frontend specs for the order page (visitor, 401 and 403, other errors), the guard, the header, the login page and the return URL check, and an app build. Not looked at in a browser.
- [x] Category filter in the user task list (frontend only; the public task shape already carried `category`). Built and verified:
  - The list (`/app/tasks`) shows a row of chips above the cards: "All" and one per category, each with how many of its tasks match the current search. The row only appears when there are at least two categories. Picking a chip shows that category only; picking the chosen chip again, or All, goes back to everything. It works together with the search box.
  - The choice lives in the address (`?category=people`, replacing the history entry), so going back from a task keeps the filter and a filtered list can be shared. A category that no task has (an old link) counts as All. A task without a category is listed under "Other".
  - Category names are the free text the admin types in the task editor, so "People" and "people" are two categories: keep the spelling consistent.
  - Verified with frontend specs (chips and counts, choosing, address in and out, unknown category, with the search, chip state) and an app build. Not looked at in a browser.
- [x] Estimated running time per task, so users know roughly how long it takes. Built and verified:
  - Backend: a nullable whole number `estimatedMinutes` on `tasks` (null means no estimate and nothing is shown). The migration `20261110100000-add-estimated-minutes-to-tasks` adds the column (`sync()` does not add columns to an existing table; the migration does nothing when the table is missing or the column exists, and `down()` removes it). It is accepted by `parseTaskInput` (a whole number from 1 up to one year, 525600; null or an empty text clears it) and returned in the public and admin task shapes. Verified with unit tests and the migration on a throwaway MySQL.
  - Task editor (`../frontend`): the field "Estimated time (minutes)" in the price section, optional, with the same validation as the backend and a live preview of what users will read.
  - User view: the result panel of the order page shows a fixed line, for example "It should take about 10 minutes", before the order starts and while it runs (next to the spinner and the percentage). It is only an idea of the duration: it never follows the real progress or the remaining time, and it disappears when the result is shown. Minutes are turned into hours and days with at most two units (`task-duration.ts`: 45 -> "45 minutes", 90 -> "1 hour 30 minutes", 1500 -> "1 day 1 hour", 2880 -> "2 days"). Without an estimate nothing is shown and the old hint ("it can take a few minutes") stays.
  - Decided: the task card in the list does not show it. It is the running time, not the waiting time in the queue, so the wording does not promise a finish time.

### Before release

- [ ] Back up the real database. Four migrations run automatically at the next backend start (`dist/migrations`, so compile first): `20261101190000-add-task-fields-to-orders`, `20261109200000-drop-thumbnail-from-tasks`, `20261110100000-add-estimated-minutes-to-tasks` and `20261110150000-replace-task-active-with-visibility`.
- [ ] Set a strong `APP_AUTH_SECRET_KEY` (at least 32 characters; a shorter value is ignored with a startup warning) in the `.env` of every environment, the same value everywhere. Create one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Without it, logins cannot be signed and the server warns at startup.
- [x] Removed the deprecated fallback JWT secret from `helper/authentication.js`; only `APP_AUTH_SECRET_KEY` is accepted.
- [ ] Give the S3 credentials `PutObject`, `GetObject` and `DeleteObject` on `task-images/*`.
- [x] Cleanup of the accidental test run is done (owner confirmed).

### After the MVP

- [ ] Remove the deprecated legacy frontend code (`../frontend`). The side bar no longer links to these pages (user view: only Tasks and History; admin view: no SD models, Options or Option groups), the code is only marked `@deprecated` and the routes still work. Delete it once the legacy flows are retired (this goes together with moving them onto workflows, below, and with the legacy backend routes), and check each item for new users before deleting:
  - Pages and their parts (`libs/vui-ai/src/lib/components`): `generate/` (image generator, with `generate-options`, `generate-results`, `option-catalogs.ts`), `client/faceswap-txt/` (with `faceswap-txt-result`), `faceswap-img/`, `client/edit/`, `client/video-edit/` (with `video-edit-generation-options.ts`), `admin/sd-model-management/` (with `create-edit-dialog`), `admin/options-management/`, `admin/option-group-management/`.
  - Shared code that only they use (`libs/shared/ui`): components `face-uploader`, `flat-radio-buttons`, `image-loader`, `slide-toggle`, `tutorial`, and the side bar's `customization` panel (it never opens: nothing sets `showCustomization`; remove its markup from `tool-side-bar` as well); services `device`, `faceswap`, `generate-order`, `image`, `sd-model`, `video-generation`; stores `generate-order`, `edit-order`, `customizations`; the `EditTask` enum. In `libs/vui-ai`: `TokenType` and `generation-options.model.ts`.
  - Also remove: their specs (some, like `flat-radio-buttons`, already fail), their routes in `vui-ai.routes.ts` and `vui-ai-admin.routes.ts`, the exports in `libs/vui-ai/src/index.ts`, the links on the admin management page (`management.component.html`: SD models, Option management, Option group management), the two buttons on the home page (`home.component.html`, to `/app/faceswap` and `/app/generate`), and `option.model.ts` where nothing uses it any more (`order.service.ts` still uses `OptionCatalog`).
  - Decide first, they still point at the removed pages: the redirect of `/app` to `generate` (`vui-ai.routes.ts`; Tasks would be the natural landing page) and the redirects to `app/edit` and `app/generate` in `apps/vui/src/app/app.routes.ts`.
- [ ] Deprecate `model_option`. It is a join table between the legacy `model` table and `options`; nothing reads it any more (the current models are `aimodel` and `options`), but `modules/model-option/model-option.model.js` is still registered in `db/model_registry.js`. That registration makes `sync()` create the table with a foreign key to `model`, which no Sequelize model defines, so a fresh database fails until a stub `model` table exists (see the scratch-DB note in section 6). Remove the model and its import/export/registration, then add a migration that drops `model_option` and the unused `model` table once the legacy routes are confirmed not to touch them. After that, a fresh `sync()` no longer needs the stub, and the note in section 6 can be shortened.
- [ ] Move the legacy flows (edit, faceswap, img2vid, ...) onto workflows.
- [ ] Refund legacy order types when they are declined.
- [ ] Fix FIFO ordering: `orders.createdAt` has second precision. Use millisecond precision or an id tiebreaker.
- [ ] Per-workflow `PermanentFailure` messages instead of generic ones.
- [ ] Clean ComfyUI's `input` folder (it keeps copies of uploaded files).
- [ ] Replace the stub `README.md` (UTF-16, title only).
- [ ] Review the remaining `TODO ENABLE BACK` in `main.js`.

### Payments (pricing in the database, then Stripe)

- [x] Refactor the payment system before adding a second provider. Done:
  - `price_bundles` (price in cents, currency, tokens, `isActive`, `sortOrder`), seeded with the old five bundles by `20261122090500-seed-price-bundles.ts`. Admin CRUD under `/admin/price-bundles` (`GET`, `POST`, `PUT /:id`, `DELETE /:id` deactivates, `PUT /order`).
  - `payments` ledger (`provider`, `providerOrderId`, `providerPaymentId`, `amountCents`, `tokens`, `status`, `metadata`) with a unique `(provider, providerOrderId)`. The migration backfills the old `purchase` rows (`legacyPurchaseId`).
  - `PaymentService.credit()` is the only code that adds purchased tokens: one transaction, both rows locked, `pending -> completed` only, so a retried capture is a no-op.
  - Checkout takes `bundleId` or `code`; `value` is still accepted for the old frontend, but only when it matches exactly one active bundle price.
  - `GET /system` computes its list from the database; `free_tokens_amount` and `signup_bonus` come from `app_settings` (`/admin/settings`).
  - The per-generation range on the pricing page comes from the tasks users can order, not from constants: `TaskService.tokenCostRange()` takes the cheapest and the most expensive `tokenCost` among live tasks whose active workflow fits their presets. Editing a task's token cost in the admin area changes the estimate on the next `/system` request. The old `IMG2IMG_COST` / `FACESWAP_IMG_PREMIUM_1024_COST` values are only a fallback when no task is orderable (a fresh database).
  - User history: `GET /payments/me`. Admin: `GET /admin/payments` with `provider`, `status`, `userId`, `limit`, `offset`.
  - `routes/paypal_routes.js` is now only a re-export of `src/modules/payments/paypal.routes.ts`.
- [ ] Configure PayPal credentials through `.env` as `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` and `PAYPAL_MODE` (`sandbox` or `live`); never commit them.
- [x] `GET /system` returns `freeTokensAmount` and `signupBonus` from `app_settings`, and `paypalEnabled` (false when `PAYPAL_CLIENT_ID`/`PAYPAL_SECRET` are missing), so the pricing page never hardcodes the daily amount and hides checkout instead of failing. The frontend's `paypalClientId` (`apps/vui/src/environments/*.ts`) must be the same PayPal app and mode as the backend's `PAYPAL_*` values.
- [ ] Drop the old `purchase` table once nothing reads it (`GET /purchase` is an admin alias for the payments ledger for one release).
- [ ] Add Stripe (after the refactor above): `stripe` package; `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_PUBLISHABLE_KEY` in `.env`; `POST /payments/stripe/checkout-session` using a Checkout Session (`mode: "payment"`, inline `price_data` from the database bundle, so an admin price change needs no Stripe product sync); `POST /payments/stripe/webhook` mounted with `express.raw` before the global JSON parser, with signature verification, `checkout.session.completed` (plus `async_payment_succeeded`, `payment_intent.payment_failed` and `charge.refunded`), event dedupe and the same `credit()`. Decide the refund policy (claw back tokens or only mark the payment refunded) and keep it behind a feature flag while it is new.

### JWT secret

Logins are signed with `APP_AUTH_SECRET_KEY` from `.env` (gitignored). It must have at least 32 characters; a shorter value is ignored, with a startup warning, rather than trusted. Every environment needs the same value, because a login signed on one machine is verified on the others. Create one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

`helper/authentication.js` exports `signToken` and `verifyToken` (`authenticateToken` uses the latter, the login route the former; both answer exactly as before: 401 "Login required", 403 "Invalid token"). Tokens are pinned to HS256 (no `none`, no other algorithm). The server warns at startup (`reportAuthSetup`) when the key is missing or too short. Nothing prints a secret.

Already logged-in users: tokens last 7 days (`168h`). Once a token is invalid or expired, the frontend `auth.guard.ts` clears it and sends the user to `/login`, and they log in again. No data is lost.

Optional frontend polish (`../frontend`): show "Session expired, please log in again" instead of the raw "Invalid token" error toast.
