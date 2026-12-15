# Canvas Schedule Planner

A semester planner for [Canvas LMS](https://www.instructure.com/canvas). It lays your course out as one row per class meeting, lets you drag assignments and notes between days, keeps Canvas due dates in step as you go, and publishes a clean schedule page your students can read.

![Main schedule grid](docs/screenshots/MainScheduleGrid.png)

**Start here:** the illustrated guide at **https://quinnsnell.github.io/canvas-schedule-planner/** covers the same steps. This README is for an instructor using the planner for the first time. If you want to run your own copy or work on the code, see [For developers](#for-developers) at the end.

## What it does

- **One row per class day.** You give it the first and last day of the semester and the days you teach. It builds the grid, with week bands and room for holidays and unit (module) headers.
- **Drag to reschedule.** Drag an assignment or quiz to another day and its Canvas due date moves with it, keeping the same time of day. The planner also moves the assignment's "Assign To" override dates and its lock and unlock dates.
- **Notes on any day.** Add rich-text notes for readings, slides, or reminders, with links to Canvas files and pages.
- **Publish for students.** One click writes a read-only **Schedule** page into your course, with a semester calendar beside it and links students can use to subscribe in Google, Apple or Outlook calendars.
- **Undo and redo** that also undo the change in Canvas.

Everything you plan is stored in your own browser. Nothing changes in Canvas except due dates, titles, published status and module names you edit, plus the files the planner writes when you publish.

## Before you start

You need:

1. A Canvas course where you are the **teacher** (or TA or designer with edit rights).
2. A Canvas **personal access token** (steps below).
3. A current desktop browser: Chrome, Edge, Firefox or Safari.

The hosted planner is at **https://quinnsnell.github.io/CanvasSchedulePlugin/**.

### Get a Canvas access token

The token lets the planner act in Canvas as you, so treat it like a password.

1. In Canvas, click **Account** (your picture, top left), then **Settings**.
2. Scroll to **Approved Integrations** and click **+ New Access Token**.
3. For **Purpose**, type something you will recognize, such as `Schedule Planner`.
4. Set an **Expires** date, for example the end of the semester. A token with an end date limits the damage if it ever leaks.
5. Click **Generate Token** and copy it right away. Canvas shows it only once.

Some schools turn off self-service tokens. If you don't see **+ New Access Token**, ask your Canvas administrator.

**What the token can do.** A Canvas personal token has the same access you do, in every course you teach, not just this one. The planner keeps it in your browser's local storage on this computer and sends it only to your Canvas site. Canvas doesn't accept requests straight from web pages, so they pass through a small relay (a "CORS proxy") that the maintainer runs on Cloudflare; it only talks to Canvas sites (`*.instructure.com`, plus any custom Canvas domains added on request) and doesn't keep your token. Use the planner only on a computer you trust, and delete the token in Canvas (**Settings → Approved Integrations**) when you stop using it.

## Connect a course

1. Open the planner and click **Course setup** (the gear).
2. In **Canvas address**, paste the address of any page in your course (its home page is fine). Paste your token (the **Make a token in Canvas** link opens the right Canvas page) and click **Connect**.
3. The planner opens that course and imports its assignments, quizzes, groups and modules. Canvas fills in the title and semester dates. Choose the **days you teach** and click **Apply**.

If you typed only your school's Canvas address, pick the course from the list (grouped by term) and it imports the same way.

Assignments land on the day they are due. An assignment due on a day you don't teach gets its own amber row. Assignments with no due date wait in the **Unscheduled** list in the sidebar.

Each browser tab remembers its own course, so you can keep two courses open side by side.

## Plan the semester

- **Move an assignment:** drag its card to another day. Canvas is updated right away; a toast tells you if Canvas refused the change.
- **Unschedule something:** drag it to **Unscheduled** in the sidebar. The list opens on its own while you drag.
- **Add a note:** use the **Note** button on a day (**Note → Add recurring note** repeats it, say, every Friday). Double-click a note to edit it. The editor can link to your course's files and pages.
- **Add an assignment or quiz:** **Assignment** or **New Quiz** on a day opens Canvas's own assignment editor in a new tab. Save it there and come back; the planner picks it up and puts it on that day.
- **Holidays:** mark a day as no class and give it a label. It is shown striped.
- **Units:** add a module header above a day to start a new unit. Rename it in place (the Canvas module is renamed too) or drag it to another day.
- **Shift everything:** the shift tool moves the whole schedule forward or back by some number of class days, skipping holidays if you ask it to.
- **Calendar:** the sidebar's semester calendar colors each day by what is due (assignment, quiz or test). Click a day to jump to it.

### Keeping in step with Canvas

The circular-arrows **Refresh from Canvas** button in the toolbar pulls in changes made in Canvas itself: new or deleted assignments, renamed titles, new points or due dates, and module names. It keeps your notes, holidays and layout. Use it whenever you have edited the course in Canvas directly.

## Publish to students

Click **Publish** (↑) in the toolbar. The planner:

1. Creates or updates a Canvas Page called **Schedule**, published so students can see it.
2. Saves a copy of your plan (`schedule-planner.json`) and a calendar file (`.ics`) to the course's Files.
3. Updates the calendar subscription link shown at the top of the Schedule page.

Students see the plan as of your last Publish. You can keep editing without students seeing anything until you publish again. An orange badge reminds you when you have unpublished changes.

Add the **Schedule** page to a module or link it from your home page so students find it.

### Optional: plan inside Canvas

You can open the planner inside Canvas by putting it on an **unpublished** page only you can see. Create a page, switch to the HTML editor (`</>`), and paste:

```html
<iframe src="https://quinnsnell.github.io/CanvasSchedulePlugin/"
        style="width:100%; height:5000px; border:0"></iframe>
```

Canvas does not resize the frame for you. If you see a second scroll bar inside, raise the height; a 16-week Monday-Wednesday-Friday course needs about 6000 to 7000. Some schools block outside sites in frames; if the frame stays blank, use the planner in its own tab instead.

## Undo and redo

- **Undo:** the undo arrow, or **Ctrl+Z** (**Cmd+Z** on a Mac).
- **Redo:** the redo arrow, or **Ctrl+Shift+Z** (**Cmd+Shift+Z**).

The planner remembers your last 30 changes. Undo also reverses what that change did in Canvas: due dates and times, titles, published status and module names are put back.

Two things undo cannot reverse:

- **Deleting an assignment in Canvas.** When you delete an assignment card, the planner asks whether to delete it in Canvas too. If you say yes, it is gone from Canvas for good. Say no to only remove it from the plan (it comes back on the next Refresh).
- **Anything before you reloaded the page.** The undo history lives in the open tab and starts fresh when you reload.

## Your data and other computers

Your plan is saved automatically in this browser, for this course. It does not follow you to another computer or browser by itself.

- **Another computer:** publish on the first one. On the second, connect the same course and use **Refresh** in Course setup, which loads the last published plan.
- **Backup:** every Publish saves a copy to Canvas. Clearing your browser's site data erases unpublished work.
- **Next semester:** **Export template** in Course setup saves the plan by teaching day (week 3, second class), so it can be imported into a new semester's dates. **Copy content from another course** in Course setup brings over a previous course's content and plan.
- **Two instructors:** each person edits their own copy. If someone else published after you last loaded, Publish warns you and lets you load theirs or overwrite it. Changes are not merged.

## Known limits

- **Students can't collapse the calendar on desktop.** On the published page the semester calendar is always open beside the schedule on wide screens. On phones it sits above the schedule, collapsed, and students tap to open it. Canvas strips the code that would make it collapsible on desktop.
- **Desktop browsers only for planning.** Dragging works on a tablet, but the planner is designed for a laptop or desktop screen. The published page works on phones.
- **One course's plan per browser profile.** Plans are not synced between computers except through Publish (see above).
- **No live co-editing.** Two people editing at once will overwrite each other on Publish, with a warning.
- **The frame height in Canvas is fixed** (see "Plan inside Canvas").
- **Canvas rounds 11:59 PM to 11:59:59 PM.** That is Canvas's doing and is harmless.
- **Classic and New Quizzes** both show as quizzes, but only their due dates are managed here, not their content.
- **Token-based sign-in.** The planner uses your personal token instead of a school-approved Canvas app (LTI). Some schools don't allow personal tokens; ask your Canvas administrator if you are unsure.

## Troubleshooting

| What you see | What to try |
|---|---|
| "Canvas did not accept the token" | The token is mistyped, expired or deleted. Make a new one and paste it again. |
| "Could not reach Canvas" | Check the Canvas address and your internet connection. |
| "This Canvas address is not on the planner's list" | Your Canvas address doesn't end in `instructure.com`. Email snell@cs.byu.edu to have it added. |
| "Canvas refused the request" | Check that you are a teacher in the course. If Canvas says it is limiting requests, wait a minute. |
| "Your school's firewall turned the request away" | Email snell@cs.byu.edu with your Canvas address. |
| A drag didn't change Canvas | Look for a red message with Canvas's reason. The card stays where you put it; drag it back or use Undo. |
| An assignment is missing | Click **Refresh from Canvas**. Deleted assignments are removed; assignments without a due date are in **Unscheduled**. |
| **Assignment** does nothing | Your browser blocked the pop-up. Allow pop-ups for the planner's address. |
| "Published, but calendar feed …" | The Schedule page was published; only the calendar subscription link failed. Students still get a downloadable calendar. |

Found a bug or want a feature? Open an issue at [github.com/quinnsnell/CanvasSchedulePlugin/issues](https://github.com/quinnsnell/CanvasSchedulePlugin/issues).

## For developers

- **[INSTALL.md](./INSTALL.md):** run your own copy on GitHub Pages with your own Cloudflare Worker relay.
- **[CONTRIBUTING.md](./CONTRIBUTING.md):** setup, conventions and pull requests.
- **[CLAUDE.md](./CLAUDE.md):** architecture, data model and file map (kept current).

Quick start: `pnpm install`, then `./dev.sh` (set your Canvas address in it first), then open http://localhost:5173. Tests: `pnpm test`.

The app is a Vite and React single-page app with no backend. It calls the Canvas REST API from the browser with the user's token, through the Cloudflare Worker in `cors-proxy/`, which also serves the public calendar feeds.

## License

MIT. See [LICENSE](./LICENSE).
