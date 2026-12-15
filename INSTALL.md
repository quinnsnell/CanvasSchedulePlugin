# Installation Guide

There are two ways to use Canvas Schedule Planner:

1. **Use the hosted version** — no installation needed. Most instructors want this; the step-by-step guide is at **https://quinnsnell.github.io/canvas-schedule-planner/**
2. **Self-host your own instance** — clone the repo and deploy to your own GitHub Pages

## Option 1: Use the hosted version

**URL**: [https://quinnsnell.github.io/CanvasSchedulePlugin/](https://quinnsnell.github.io/CanvasSchedulePlugin/)

No installation required. Open the link, configure your course, and start planning. Your schedule data stays in your browser's local storage. Requests to Canvas pass through a small relay (see [About the CORS proxy](#about-the-cors-proxy)); nothing else leaves your browser.

### Setup steps

1. Make a Canvas access token: **Account → Settings → + New Access Token**, expiring at the end of the semester.
2. Open the planner, click **Course setup**, paste the address of any page in your course and the token, and click **Connect**. The planner opens the course and imports its assignments.
3. Choose the days you teach and click **Apply**.

The illustrated version is at https://quinnsnell.github.io/canvas-schedule-planner/. Your schedule auto-saves in your browser.

### Embedding in Canvas

Once you've built your schedule, you'll want to set up two Canvas Pages — one for you to edit the schedule, and one for students to view it.

#### 1. Create the editor page (for you)

This page embeds the planner so you can edit your schedule directly inside Canvas.

1. In your Canvas course, go to **Pages** → **+ Page**
2. Name it **Schedule-Editor** (or whatever you prefer)
3. Switch to the **HTML editor** (click `</>` in the toolbar)
4. Paste:
   ```html
   <p>Use the schedule planner below to manage your course schedule. Changes save automatically in your browser.</p>
   <iframe src="https://quinnsnell.github.io/CanvasSchedulePlugin/"
           scrolling="no"
           style="width: 100%; height: 5000px; border: 0; overflow: hidden"></iframe>
   ```
5. Click **Save**
6. **Do NOT publish this page** — it's for your use only, not for students

##### A note on iframe height

Canvas iframes don't auto-resize to fit their content — they use whatever
fixed `height` you set. `5000px` is a reasonable starting point for a
typical semester. Tune it for your course:

- If you see **a scrollbar inside the iframe** (two levels of scrolling),
  the planner is taller than the iframe — increase `height` until it fits.
  A 16-week MWF semester can reach 6000–7000px.
- If you see **a lot of blank space below the planner**, decrease `height`
  to taste. Some empty space at the bottom is fine; it lives below the
  schedule and doesn't affect the published student view.

Canvas doesn't auto-resize iframes to fit their content, and the obvious
workaround (a `<script>` next to the iframe that listens for size
messages) doesn't work because Canvas strips inline `<script>` from
Pages on save. Tuning a fixed height is the practical approach.

#### 2. Publish the student schedule

1. Open your Schedule-Editor page and use the planner to build your schedule
2. Click the **publish button** (↑) in the planner toolbar
3. This creates (or updates) a Canvas Page called **Schedule** with a clean, read-only view of your schedule
4. The Schedule page is automatically published and visible to students

#### 3. Add both pages to a module

To keep things organized, create a module for your schedule pages:

1. Go to **Modules** in your Canvas course
2. Click **+ Module** and name it **Content** (or any name you like)
3. Click the **+** button on the module to add items:
   - Add the **Schedule** page (published — students see this)
   - Add the **Schedule-Editor** page (unpublished — only you see this)
4. The Schedule-Editor page won't appear to students since it's unpublished, but it gives you quick access from the Modules page

#### 4. Keeping the schedule updated

Whenever you make changes in the planner:
1. Open your Schedule-Editor page (or the hosted URL directly)
2. Make your changes — they save automatically in your browser
3. Click **publish** (↑) again to update the student-facing Schedule page

Students always see the last-published version. You can edit freely without affecting what students see until you publish.

### About the CORS proxy

The hosted version uses a shared CORS proxy (`canvas-cors-proxy.qsnell.workers.dev`) to forward requests to Canvas, since Canvas blocks direct cross-origin browser requests. This proxy:

- Forwards your request to Canvas and adds CORS headers. It does not log or store your token.
- Stores one thing: the latest calendar (`.ics`) for each published course, so students can subscribe to a public calendar link. Uploads are accepted only from a token with teacher access to that course.
- Is open source (see `cors-proxy/worker.js` in this repo)

Your Canvas Personal Access Token is sent through the proxy in the request header. If you prefer not to route through a shared proxy, see Option 2 to deploy your own.

## Option 2: Self-host your own instance

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19 or later (CI uses 22)
- [pnpm](https://pnpm.io/installation)
- A GitHub account (for GitHub Pages hosting)
- A [Cloudflare account](https://dash.cloudflare.com/sign-up) (free tier, for the CORS proxy)

### Step 1: Fork or clone the repo

```bash
# Fork via GitHub UI, then clone your fork:
git clone https://github.com/YOUR-USERNAME/CanvasSchedulePlugin.git
cd CanvasSchedulePlugin
pnpm install
```

### Step 2: Deploy the CORS proxy

The CORS proxy is a small Cloudflare Worker (`cors-proxy/worker.js`) that forwards Canvas API requests with CORS headers and serves the public calendar feeds from Workers KV.

```bash
# Install Wrangler (Cloudflare's CLI) if you don't have it
pnpm add -g wrangler

# Authenticate with Cloudflare
wrangler login

# Create the calendar KV namespace and deploy the worker
cd cors-proxy
./setup.sh
```

Before deploying, set the two `[vars]` in `cors-proxy/wrangler.toml`:

- `PLANNER_ORIGINS`: your planner's address, such as `https://YOUR-USERNAME.github.io`. Browsers on other sites can't use the relay.
- `EXTRA_CANVAS_HOSTS`: your Canvas site if it doesn't end in `instructure.com`, such as `canvas.yourschool.edu`. The relay talks only to Canvas sites.

`wrangler.toml` in this repo names the maintainer's KV namespace. In your fork, delete the `[[kv_namespaces]]` block at the end of `cors-proxy/wrangler.toml` before running `setup.sh`, so it creates and binds your own.

Wrangler will output your proxy URL, something like:
```
https://canvas-cors-proxy.YOUR-SUBDOMAIN.workers.dev
```

Save this URL — you'll enter it in the app's setup panel under **Advanced: relay (CORS proxy)**.

### Step 3: Enable GitHub Pages

1. Go to your fork's **Settings → Pages**
2. Under **Source**, select **GitHub Actions**
3. The included `deploy.yml` workflow will automatically build and deploy on every push to `main`

Your app will be available at:
```
https://YOUR-USERNAME.github.io/CanvasSchedulePlugin/
```

### Step 4: Configure the app

1. Open your GitHub Pages URL
2. Click the **gear icon** (⚙) to open Course Setup
3. Enter your Canvas address and access token
4. Open **Advanced: relay (CORS proxy)** and enter your Cloudflare Worker URL from Step 2
5. Click **Connect**, select your course, and click **Refresh**

### Local development

To run the app locally with Canvas API proxying through Vite's dev server:

```bash
# Set your Canvas URL in dev.sh, then:
./dev.sh
```

Or manually:

```bash
CANVAS_URL=https://youruniversity.instructure.com pnpm dev
```

Open http://localhost:5173. In dev mode, Vite proxies Canvas API requests directly — no CORS proxy needed.

### Running tests

```bash
pnpm test
```

## Sharing the student schedule

After setting up your schedule, you can publish it as a Canvas Page:

1. Click the **publish button** (↑) in the toolbar
2. The schedule is uploaded to your Canvas course as a Page called "Schedule"
3. Copy the link and share it with students, or embed it in your Canvas course

The published schedule is a static HTML page that responds to the student's dark/light mode preference. Students don't need the planner app — they just view the Canvas Page.

## Troubleshooting

### "Could not connect" error
- Double-check your Canvas address. Pasting any page from your course works.
- If the message says the address isn't on the planner's list, add it to `EXTRA_CANVAS_HOSTS` in your Worker (or ask the maintainer of the relay you use)
- Make sure your Personal Access Token is valid and not expired
- If you see a CORS error in the browser console, the CORS proxy may be unreachable — try entering the proxy URL manually in the setup panel

### Assignments not appearing after refresh
- Make sure you selected the correct course from the dropdown
- Only published and unpublished assignments are imported — deleted assignments won't appear
- Check that your token has permission to access the course (you must be an instructor/TA)

### Data loss concerns
- Your schedule is saved in your browser's local storage, tied to the course ID
- Clearing browser data will remove your schedule — use **Publish** to back up to Canvas
- Use **Export template** in the setup panel to save a portable copy of your schedule

### Pop-up blocked when creating assignments
- The "+ Assignment" button opens Canvas in a new tab — allow pop-ups for the app's domain
- After saving the assignment in Canvas, return to the planner tab — it will auto-import the new assignment
